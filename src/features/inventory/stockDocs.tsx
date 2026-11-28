import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { searchTable } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, formatDateTime, formatQty } from '@/lib/format'
import { Badge, Button, Card, Checkbox, Combobox, DocumentStatusPill, Textarea } from '@/components/ui'
import { DocEditor, DocList, costTotal, type DocConfig } from '@/features/_framework/DocEditor'
import { useOptions } from '@/features/_framework/lookup'
import type { Row } from '@/features/_framework/types'

const REASONS = [
  { value: 'opening_stock', label: 'Opening stock' }, { value: 'found', label: 'Found / count gain' }, { value: 'damaged', label: 'Damaged' }, { value: 'expired', label: 'Expired' },
  { value: 'theft', label: 'Theft / loss' }, { value: 'sample', label: 'Sample / promotion' }, { value: 'internal_use', label: 'Internal use' }, { value: 'correction', label: 'Correction' },
]

function useStockDocConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'stock-docs', title: 'Stock adjustments and bin transfers', singular: 'Stock document', basePath: '/app/inventory/documents', table: 'stock_documents', linesTable: 'stock_document_lines', fk: 'doc_id',
    listBase: (q) => q.in('doc_type', ['adjustment', 'bin_transfer']), search: ['doc_no', 'notes'], branchCol: 'branch_id', entityType: 'stock_document', viewPerm: 'inventory.view', editPerm: 'inventory.edit',
    listColumns: [
      { key: 'doc_no', header: 'Document', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' },
      { key: 'doc_type', header: 'Type', cell: (r) => <Badge tone={r.doc_type === 'adjustment' ? 'amber' : 'teal'}>{r.doc_type === 'adjustment' ? 'Adjustment' : 'Bin transfer'}</Badge>, mobile: 'subtitle' },
      { key: 'doc_date', header: 'Date', sortable: true, cell: (r) => formatDate(r.doc_date as string) },
      { key: 'reason_code', header: 'Reason' },
      { key: 'total_value', header: 'Value', align: 'right', cell: (r) => formatMoney(String(r.total_value ?? 0)), mobile: 'meta' },
      { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.reversed_by_id ? 'reversed' : (r.status as string)} /> },
    ],
    listFilters: [{ key: 'doc_type', label: 'Type', type: 'select', options: [{ value: 'adjustment', label: 'Adjustment' }, { value: 'bin_transfer', label: 'Bin transfer' }] }, { key: 'status', label: 'Status', type: 'select', options: ['draft', 'validated', 'posted', 'cancelled'].map((s) => ({ value: s, label: s })) }],
    headerFields: [
      { name: 'doc_type', label: 'Type', type: 'select', required: true, options: [{ value: 'adjustment', label: 'Stock adjustment' }, { value: 'bin_transfer', label: 'Bin-to-bin transfer' }], readOnly: (v) => Boolean(v.id) },
      { name: 'doc_date', label: 'Date', type: 'date', required: true },
      { name: 'reason_code', label: 'Reason', type: 'select', options: REASONS, showIf: (v) => v.doc_type === 'adjustment', required: true },
      { name: 'notes', label: 'Notes', type: 'textarea', span: 3 },
    ],
    lineFields: [
      { name: 'product_id', label: 'Product', type: 'product', required: true, width: 'min-w-[240px]' },
      { name: 'adj_sign', label: '+/−', type: 'sign', readOnlyWhen: (d) => d.doc_type !== 'adjustment' },
      { name: 'from_bin_id', label: 'From bin', type: 'bin' },
      { name: 'to_bin_id', label: 'To bin', type: 'bin' },
      { name: 'qty', label: 'Qty', type: 'qty', required: true },
      { name: 'unit_cost', label: 'Unit cost (additions)', type: 'cost' },
      { name: 'serials', label: 'Serials', type: 'serials' },
      { name: 'reason_code', label: 'Line reason', type: 'select', options: REASONS },
    ],
    newDefaults: () => ({ doc_type: 'adjustment', doc_date: new Date().toISOString().slice(0, 10), reason_code: 'correction' }),
    editable: (d) => d.status === 'draft',
    validateLines: (lines, doc) => {
      for (const [i, l] of lines.entries()) {
        if (!l.product_id) continue
        if (!(Number(l.qty) > 0)) return `Line ${i + 1}: quantity must be more than zero`
        if (doc.doc_type === 'bin_transfer' && (!l.from_bin_id || !l.to_bin_id)) return `Line ${i + 1}: choose both bins`
        if (doc.doc_type === 'adjustment' && Number(l.adj_sign ?? 1) === 1 && !l.to_bin_id) return `Line ${i + 1}: choose the bin to add to`
        if (doc.doc_type === 'adjustment' && Number(l.adj_sign ?? 1) === -1 && !l.from_bin_id) return `Line ${i + 1}: choose the bin to remove from`
      }
      return null
    },
    totals: (lines) => <div className="text-right text-sm">Estimated value of additions: <b>{formatMoney(costTotal(lines.filter((l) => Number(l.adj_sign ?? 1) === 1)))}</b></div>,
    actions: [
      { label: 'Validate', rpc: 'validate_stock_document', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft', variant: 'outline', success: 'Validated – stock and bins checked' },
      { label: 'Post', rpc: 'post_stock_document', args: (d) => ({ p_id: d.id }), when: (d) => ['draft', 'validated'].includes(d.status as string), perm: 'inventory.adjust.post', success: 'Posted to the stock ledger and GL' },
      { label: 'Cancel', rpc: 'cancel_document', args: (d) => ({ p_table: 'stock_documents', p_id: d.id }), reasonArg: 'p_reason', when: (d) => ['draft', 'validated'].includes(d.status as string), variant: 'danger', confirm: 'Cancel this document?' },
      { label: 'Reverse', rpc: 'reverse_document', args: (d) => ({ p_type: 'stock_document', p_id: d.id }), reasonArg: 'p_reason', when: (d) => d.status === 'posted' && !d.reversed_by_id, variant: 'danger', perm: 'inventory.adjust.post', confirm: 'Post a reversing document?' },
    ],
  }), [])
}

export function StockDocList() { return <DocList config={useStockDocConfig()} /> }
export function StockDocEditor() { return <DocEditor config={useStockDocConfig()} /> }

function useTransferConfig(): DocConfig {
  const branches = useOptions('branches', 'name', { order: 'code' })
  const { branchId } = useSession()
  return useMemo<DocConfig>(() => ({
    key: 'transfers', title: 'Inter-branch transfers', singular: 'Transfer', basePath: '/app/inventory/transfers', table: 'stock_documents', linesTable: 'stock_document_lines', fk: 'doc_id',
    listBase: (q) => (branchId ? q.eq('doc_type', 'branch_transfer').or(`branch_id.eq.${branchId},dest_branch_id.eq.${branchId}`) : q.eq('doc_type', 'branch_transfer')),
    branchCol: undefined, search: ['doc_no', 'waybill_no'], entityType: 'stock_document', viewPerm: 'inventory.view', editPerm: 'inventory.edit',
    listColumns: [
      { key: 'doc_no', header: 'Transfer', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' },
      { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) },
      { key: 'branch_id', header: 'From', cell: (r) => branches.data?.find((b) => b.value === r.branch_id)?.label ?? '', mobile: 'subtitle' },
      { key: 'dest_branch_id', header: 'To', cell: (r) => branches.data?.find((b) => b.value === r.dest_branch_id)?.label ?? '' },
      { key: 'waybill_no', header: 'Waybill' },
      { key: 'total_value', header: 'Value', align: 'right', cell: (r) => formatMoney(String(r.total_value ?? 0)) },
      { key: 'transfer_stage', header: 'Stage', cell: (r) => <DocumentStatusPill status={r.transfer_stage as string} />, mobile: 'meta' },
    ],
    listFilters: [{ key: 'transfer_stage', label: 'Stage', type: 'select', options: ['draft', 'validated', 'dispatched', 'partially_received', 'received', 'cancelled'].map((s) => ({ value: s, label: s.replace('_', ' ') })) }],
    headerFields: [
      { name: 'dest_branch_id', label: 'Destination branch', type: 'select', required: true, options: (branches.data ?? []).filter((b) => b.value !== branchId) },
      { name: 'doc_date', label: 'Date', type: 'date', required: true },
      { name: 'notes', label: 'Notes', type: 'textarea', span: 3 },
    ],
    lineFields: [
      { name: 'product_id', label: 'Product', type: 'product', required: true, width: 'min-w-[260px]' },
      { name: 'from_bin_id', label: 'From bin', type: 'bin' },
      { name: 'qty', label: 'Qty', type: 'qty', required: true },
      { name: 'serials', label: 'Serials', type: 'serials' },
    ],
    newDefaults: () => ({ doc_type: 'branch_transfer', transfer_stage: 'draft', doc_date: new Date().toISOString().slice(0, 10) }),
    editable: (d) => d.status === 'draft',
    statusOf: (d) => String(d.status === 'cancelled' ? 'cancelled' : d.transfer_stage ?? d.status ?? 'draft'),
    validateLines: (lines) => lines.some((l) => l.product_id && !l.from_bin_id) ? 'Choose the bin each item leaves from' : null,
    actions: [
      { label: 'Validate', rpc: 'validate_stock_document', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft', variant: 'outline', success: 'Validated – stock is reserved for this transfer' },
      { label: 'Cancel', rpc: 'cancel_document', args: (d) => ({ p_table: 'stock_documents', p_id: d.id }), reasonArg: 'p_reason', when: (d) => ['draft', 'validated'].includes(d.status as string), variant: 'danger', confirm: 'Cancel this transfer?' },
    ],
    extra: (doc, lines, reload) => <TransferPanel doc={doc} lines={lines} reload={reload} />,
  }), [branches.data, branchId])
}

export function TransferList() { return <DocList config={useTransferConfig()} /> }
export function TransferEditor() { return <DocEditor config={useTransferConfig()} /> }

/** Dispatch (with optional delivery job) and the destination branch's acceptance screen. */
function TransferPanel({ doc, lines, reload }: { doc: Row; lines: Row[]; reload: () => void }) {
  const { can, app } = useSession()
  const working = useWorkingBranch()
  const [createJob, setCreateJob] = useState(true)
  const [driver, setDriver] = useState<string | null>(null)
  const [vehicle, setVehicle] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [recv, setRecv] = useState<Record<string, { received: string; damaged: string; short: string; reason: string }>>({})
  const [notes, setNotes] = useState('')
  const { data: receipts = [] } = useQuery({ queryKey: ['transfer-receipts', doc.id], enabled: !!doc.id, queryFn: async () => (await supabase.from('transfer_receipts').select('*').eq('transfer_id', doc.id as string).order('received_at')).data ?? [] })
  const { data: discrepancies = [] } = useQuery({ queryKey: ['transfer-disc', doc.id], enabled: !!doc.id, queryFn: async () => (await supabase.from('transfer_discrepancies').select('*').eq('transfer_id', doc.id as string)).data ?? [] })
  const { data: job } = useQuery({ queryKey: ['transfer-job', doc.job_order_id], enabled: !!doc.job_order_id, queryFn: async () => (await supabase.from('job_orders').select('id, doc_no, status').eq('id', doc.job_order_id as string).single()).data })
  const pids = lines.map((l) => l.product_id as string).filter(Boolean)
  const { data: names = {} } = useQuery({ queryKey: ['line-product-names', pids.join(',')], enabled: pids.length > 0, queryFn: async () => Object.fromEntries(((await supabase.from('products').select('id, sku, name').in('id', pids)).data ?? []).map((p) => [p.id, `${p.sku} – ${p.name}`])) as Record<string, string> })
  if (!doc.id) return null
  const stage = doc.transfer_stage as string
  const isDest = app?.all_branches || doc.dest_branch_id === working || (app?.branches ?? []).some((b) => b.id === doc.dest_branch_id && b.id === working)
  const outstanding = lines.map((l): Row & { outstanding: number } => ({ ...l, outstanding: Number(l.qty) - Number(l.received_qty ?? 0) - Number(l.damaged_qty ?? 0) - Number(l.short_qty ?? 0) })).filter((l) => l.outstanding > 0)

  return (
    <div className="space-y-4">
      {stage === 'validated' && can('inventory.transfer.dispatch') && (
        <Card title="Dispatch">
          <div className="grid gap-3 sm:grid-cols-3">
            <Checkbox label="Create a delivery job order (waybill + driver)" checked={createJob} onChange={setCreateJob} />
            {createJob && <Combobox label="Driver (optional)" value={driver} onChange={setDriver} queryKey="drivers" search={async (q) => (await searchTable('drivers', ['full_name', 'phone'], q, 'id, full_name, phone', 20, (x) => x.eq('status', 'active'))).map((d) => ({ value: String(d.id), label: String(d.full_name), sublabel: String(d.phone ?? '') }))} />}
            {createJob && <Combobox label="Vehicle (optional)" value={vehicle} onChange={setVehicle} queryKey="vehicles" search={async (q) => (await searchTable('vehicles', ['registration_no', 'make', 'model'], q, 'id, registration_no, make, model', 20, (x) => x.eq('is_active', true).neq('status', 'off_road'))).map((v) => ({ value: String(v.id), label: String(v.registration_no), sublabel: `${String(v.make ?? '')} ${String(v.model ?? '')}` }))} />}
          </div>
          <p className="mt-2 text-xs text-fg-muted">Stock moves to the In-Transit bin now. The destination branch receives it with the acceptance screen.</p>
          <Button className="mt-3" loading={busy} onClick={async () => {
            setBusy(true)
            try { const r = (await rpc('dispatch_transfer', { p_id: doc.id as string, p_create_job: createJob, p_driver: driver as string, p_vehicle: vehicle as string })) as unknown as Row; toast.success(`Dispatched${r.waybill_no ? ` · waybill ${String(r.waybill_no)}` : ''}${r.job_order_id ? ' · delivery job created' : ''}`); reload() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
          }}>Dispatch transfer</Button>
        </Card>
      )}
      {['dispatched', 'partially_received'].includes(stage) && (
        <Card title="Receive at destination">
          {!isDest ? <p className="text-sm text-fg-muted">Switch to the destination branch to accept this transfer.</p> : !can('inventory.transfer.accept') ? <p className="text-sm text-fg-muted">You need the “receive transfers” permission.</p> : (
            <>
              <table className="w-full text-sm"><thead className="text-xs uppercase text-fg-muted"><tr><th className="text-left">Item</th><th className="text-right">Outstanding</th><th className="w-28 text-right">Received good</th><th className="w-24 text-right">Damaged</th><th className="w-24 text-right">Short</th><th className="text-left">Reason (if damaged/short)</th></tr></thead>
                <tbody>{outstanding.map((l) => {
                  const v = recv[l.id as string] ?? { received: String(l.outstanding), damaged: '', short: '', reason: '' }
                  const set = (k: string, val: string) => setRecv((s) => ({ ...s, [l.id as string]: { ...v, [k]: val } }))
                  return <tr key={l.id as string} className="border-t border-border"><td className="py-1">{names[l.product_id as string] ?? ''}</td><td className="num">{formatQty(l.outstanding)}</td>
                    <td><input aria-label="Received" className="input h-9 text-right" inputMode="decimal" value={v.received} onChange={(e) => set('received', e.target.value)} /></td>
                    <td><input aria-label="Damaged" className="input h-9 text-right" inputMode="decimal" value={v.damaged} onChange={(e) => set('damaged', e.target.value)} /></td>
                    <td><input aria-label="Short" className="input h-9 text-right" inputMode="decimal" value={v.short} onChange={(e) => set('short', e.target.value)} /></td>
                    <td><input aria-label="Reason" className="input h-9" value={v.reason} onChange={(e) => set('reason', e.target.value)} /></td></tr>
                })}</tbody></table>
              <Textarea label="Receiving notes" className="mt-3" value={notes} onChange={(e) => setNotes(e.target.value)} />
              <p className="mt-2 text-xs text-fg-muted">Quantities you leave out stay in transit for a later receipt (partially received). Shortages are written off with a discrepancy record; damaged goods go to the Damaged bin.</p>
              <div className="mt-3 flex gap-2">
                <Button loading={busy} onClick={async () => {
                  setBusy(true)
                  try {
                    const payload = outstanding.map((l) => { const v = recv[l.id as string] ?? { received: String(l.outstanding), damaged: '', short: '', reason: '' }; return { line_id: l.id, received_qty: Number(v.received || 0), damaged_qty: Number(v.damaged || 0), short_qty: Number(v.short || 0), reason: v.reason } })
                    const r = (await rpc('accept_transfer', { p_id: doc.id as string, p_lines: payload as never, p_notes: notes })) as unknown as Row
                    toast.success(`Accepted · ${String(r.status ?? 'received').replace('_', ' ')}`); reload()
                  } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
                }}>Accept and post</Button>
              </div>
            </>
          )}
        </Card>
      )}
      {(receipts.length > 0 || discrepancies.length > 0 || job) && (
        <Card title="Transfer history">
          <ul className="space-y-1 text-sm">
            {doc.dispatched_at ? <li>Dispatched {formatDateTime(doc.dispatched_at as string)} {doc.waybill_no ? `· waybill ${String(doc.waybill_no)}` : ''}</li> : null}
            {job && <li>Delivery job <a className="text-primary" href={`/app/fleet/jobs/${job.id}`}>{job.doc_no}</a> <DocumentStatusPill status={job.status} /></li>}
            {receipts.map((r) => <li key={r.id}>Received {formatDateTime(r.received_at)} {r.notes ? `– ${r.notes}` : ''}</li>)}
            {discrepancies.map((d) => <li key={d.id} className="text-red-700">Discrepancy: {d.kind} {formatQty(d.qty)} ({formatMoney(String(d.value))}) {d.reason ? `– ${d.reason}` : ''}</li>)}
          </ul>
        </Card>
      )}
    </div>
  )
}
