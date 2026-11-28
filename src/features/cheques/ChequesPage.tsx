import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { searchTable, tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, formatDateTime, todayIso } from '@/lib/format'
import { signedUrl, storagePath, uploadFile } from '@/lib/storage'
import { Badge, Button, Card, Checkbox, Combobox, DataTable, DefinitionList, DocumentStatusPill, FileUpload, Input, Modal, PageHeader, Select, SkeletonRows, Textarea, type Column } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

/** Cheque register: Received → Deposited → Cleared or Bounced (also Replaced / Cancelled). Pending cheques never touch AR. */
export function ChequesPage() {
  const { branchId, can } = useSession()
  const [open, setOpen] = useState(false)
  const qc = useQueryClient()
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'cheques', select: '*, customers(display_name)', search: ['cheque_no', 'drawer_name', 'drawer_bank'], branchCol: 'branch_id', branchId, defaultSort: { key: 'clearing_due_on', dir: 'asc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'cheque_no', header: 'Cheque no.', mobile: 'title', sortable: true },
    { key: 'customer', header: 'Customer', cell: (r) => String((r.customers as Row | null)?.display_name ?? ''), mobile: 'subtitle' },
    { key: 'drawer_bank', header: 'Bank', sortable: true },
    { key: 'cheque_date', header: 'Cheque date', sortable: true, cell: (r) => formatDate(r.cheque_date as string) },
    { key: 'clearing_due_on', header: 'Due to clear', sortable: true, cell: (r) => <span className={(r.clearing_due_on as string) <= todayIso() && ['received', 'deposited'].includes(r.status as string) ? 'font-semibold text-red-700' : ''}>{formatDate(r.clearing_due_on as string)}</span> },
    { key: 'amount', header: 'Amount', align: 'right', sortable: true, cell: (r) => formatMoney(String(r.amount)), mobile: 'meta' },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
  ]
  return (
    <div>
      <PageHeader title="Cheque register" subtitle="A cheque reduces the invoice and appears on the statement only when it clears."
        actions={(can('cheques.record') || can('cheques.manage')) && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Record cheque</Button>} />
      <DataTable<Row> id="cheques" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Cheque register" rowLink={(r) => `/app/cheques/${r.id as string}`}
        filters={[{ key: 'status', label: 'Status', type: 'select', options: ['received', 'deposited', 'cleared', 'bounced', 'replaced', 'cancelled'].map((s) => ({ value: s, label: s })) },
          { key: 'clearing_due_on__to', label: 'Due by', type: 'date' }, { key: 'drawer_bank', label: 'Bank', type: 'text' }]} />
      {open && <RecordCheque onClose={() => { setOpen(false); void qc.invalidateQueries({ queryKey: ['dt', 'cheques'] }) }} />}
    </div>
  )
}

export function RecordCheque({ onClose, customerId: presetCustomer, replaceOf }: { onClose: () => void; customerId?: string; replaceOf?: Row }) {
  const working = useWorkingBranch()
  const { app } = useSession()
  const [customerId, setCustomerId] = useState<string | null>(presetCustomer ?? (replaceOf?.customer_id as string) ?? null)
  const [f, setF] = useState({ cheque_no: '', drawer_name: '', drawer_bank: (replaceOf?.drawer_bank as string) ?? '', drawer_bank_branch: '', cheque_date: todayIso(), amount: replaceOf ? String(replaceOf.amount) : '', receiving_account_id: '', notes: '' })
  const [alloc, setAlloc] = useState<Record<string, string>>({})
  const [scan, setScan] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: accounts = [] } = useQuery({ queryKey: ['bank-accounts-bank'], queryFn: async () => (await supabase.from('bank_accounts').select('id, name').eq('kind', 'bank').eq('is_active', true)).data ?? [] })
  const { data: invoices = [] } = useQuery({ queryKey: ['open-inv', customerId], enabled: !!customerId, queryFn: async () => (await supabase.from('v_invoice_balances').select('*').eq('customer_id', customerId!).gt('balance_due', 0).order('due_date')).data ?? [] })
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const submit = async () => {
    if (!customerId) return toast.error('Choose the customer')
    setBusy(true)
    try {
      const p = { ...f, branch_id: working, customer_id: customerId, receiving_account_id: f.receiving_account_id || accounts[0]?.id, scan_path: scan, allocations: Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([invoice_id, amount]) => ({ invoice_id, amount })) }
      if (replaceOf) await rpc('replace_cheque', { p_id: replaceOf.id as string, p_new: p as never })
      else await rpc('record_cheque', { p: p as never })
      toast.success('Cheque recorded – it will post when it clears')
      onClose()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} title={replaceOf ? `Replace cheque ${String(replaceOf.cheque_no)}` : 'Record cheque received'} size="lg" footer={<Button loading={busy} onClick={submit}>Save cheque</Button>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <Combobox label="Customer" value={customerId} disabled={!!replaceOf} queryKey="cheque-customers" onChange={(v) => { setCustomerId(v); setAlloc({}) }}
            search={async (q) => (await searchTable('customers', ['display_name', 'code', 'phone'], q, 'id, display_name, code', 20, (x) => x.eq('is_walk_in', false))).map((c) => ({ value: String(c.id), label: String(c.display_name), sublabel: String(c.code) }))} />
        </div>
        <Input label="Cheque number" value={f.cheque_no} onChange={(e) => set('cheque_no', e.target.value)} />
        <Input label="Drawer name" value={f.drawer_name} onChange={(e) => set('drawer_name', e.target.value)} placeholder="As written on the cheque" />
        <Input label="Drawer bank" value={f.drawer_bank} onChange={(e) => set('drawer_bank', e.target.value)} placeholder="e.g. GCB, Ecobank" />
        <Input label="Bank branch" value={f.drawer_bank_branch} onChange={(e) => set('drawer_bank_branch', e.target.value)} />
        <Input label="Cheque date (post-dated allowed)" type="date" value={f.cheque_date} onChange={(e) => set('cheque_date', e.target.value)} />
        <Input label="Amount (GH₵)" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} />
        <Select label="Receiving bank account" value={f.receiving_account_id} onChange={(e) => set('receiving_account_id', e.target.value)} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
        <div className="flex items-end gap-2">
          <FileUpload label={scan ? 'Scan attached ✓' : 'Scan / photo'} accept="image/*,application/pdf" capture="environment" onFiles={async ([file]) => {
            const path = storagePath(app!.org!.id, working, 'cheques', file.name)
            await uploadFile('cheque-scans', path, file)
            setScan(path)
          }} />
        </div>
        <Textarea label="Notes" className="sm:col-span-3" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
      </div>
      {invoices.length > 0 && (
        <div className="mt-4">
          <div className="label">Invoices this cheque is meant to settle (applied when it clears)</div>
          <table className="w-full text-sm"><tbody>{invoices.map((i) => <tr key={i.invoice_id} className="border-t border-border"><td className="py-1">{i.doc_no}</td><td>{formatDate(i.due_date)}</td><td className="num">{formatMoney(String(i.balance_due))}</td>
            <td className="w-32"><input aria-label="Planned allocation" className="input h-9 text-right" inputMode="decimal" value={alloc[i.invoice_id!] ?? ''} onChange={(e) => setAlloc((a) => ({ ...a, [i.invoice_id!]: e.target.value }))} /></td></tr>)}</tbody></table>
        </div>
      )}
    </Modal>
  )
}

export function ChequeDetail() {
  const { id } = useParams()
  const { can } = useSession()
  const qc = useQueryClient()
  const [action, setAction] = useState<'deposit' | 'clear' | 'bounce' | 'cancel' | 'replace' | null>(null)
  const [date, setDate] = useState(todayIso())
  const [ref, setRef] = useState('')
  const [reason, setReason] = useState('')
  const [charges, setCharges] = useState('')
  const [rebill, setRebill] = useState(false)
  const { data: ch, refetch } = useQuery({ queryKey: ['cheque', id], queryFn: async () => (await supabase.from('cheques').select('*, customers(display_name), cheque_events(*), receipts!cheques_receipt_id_fkey(doc_no)').eq('id', id!).single()).data })
  if (!ch) return <SkeletonRows />
  const done = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); toast.success(msg); setAction(null); await refetch(); await qc.invalidateQueries({ queryKey: ['dt', 'cheques'] }) } catch (e) { toast.error((e as Error).message) }
  }
  const live = ['received', 'deposited'].includes(ch.status)
  const events = ((ch.cheque_events as Row[]) ?? []).sort((a, b) => String(a.at).localeCompare(String(b.at)))
  return (
    <div className="space-y-4">
      <PageHeader title={`Cheque ${ch.cheque_no}`} crumbs={[{ label: 'Cheques', to: '/app/cheques' }, { label: ch.cheque_no }]} status={<DocumentStatusPill status={ch.status} />}
        actions={can('cheques.manage') && <>
          {ch.status === 'received' && <Button variant="outline" onClick={() => setAction('deposit')}>Mark deposited</Button>}
          {live && <Button onClick={() => { setDate(todayIso()); setAction('clear') }}>Mark cleared</Button>}
          {live && <Button variant="danger" onClick={() => setAction('bounce')}>Mark bounced</Button>}
          {(live || ch.status === 'bounced') && <Button variant="outline" onClick={() => setAction('replace')}>Replace</Button>}
          {live && <Button variant="ghost" onClick={() => setAction('cancel')}>Cancel</Button>}
          {ch.scan_path && <Button variant="outline" onClick={async () => window.open(await signedUrl('cheque-scans', ch.scan_path!), '_blank', 'noopener')}>View scan</Button>}
        </>} />
      <Card>
        <DefinitionList columns={4} items={[
          { label: 'Customer', value: <Link className="text-primary" to={`/app/customers/${ch.customer_id}`}>{String((ch.customers as Row | null)?.display_name ?? '')}</Link> },
          { label: 'Amount', value: formatMoney(String(ch.amount)) }, { label: 'Drawer', value: ch.drawer_name }, { label: 'Bank', value: `${ch.drawer_bank}${ch.drawer_bank_branch ? `, ${ch.drawer_bank_branch}` : ''}` },
          { label: 'Cheque date', value: formatDate(ch.cheque_date) }, { label: 'Due to clear', value: formatDate(ch.clearing_due_on) }, { label: 'Deposited', value: formatDate(ch.deposited_on) },
          { label: 'Cleared', value: ch.cleared_on ? `${formatDate(ch.cleared_on)} · ${ch.bank_ref ?? ''}` : null },
          { label: 'Receipt', value: ch.receipt_id ? <Link className="text-primary" to={`/app/payments/receipts/${ch.receipt_id}`}>{String((ch.receipts as Row | null)?.doc_no ?? 'Open')}</Link> : <Badge tone="amber">Not posted – memo only</Badge> },
          { label: 'Bounced', value: ch.bounced_on ? `${formatDate(ch.bounced_on)} – ${ch.bounce_reason ?? ''} (charges ${formatMoney(String(ch.bank_charges))})` : null },
        ]} />
      </Card>
      <Card title="Planned allocation">
        {((ch.planned_allocations as Row[]) ?? []).length === 0 ? <p className="text-sm text-fg-muted">Oldest invoices first when cleared.</p> : (
          <ul className="text-sm">{(ch.planned_allocations as Row[]).map((a, i) => <li key={i}><Link className="text-primary" to={`/app/sales/invoices/${String(a.invoice_id)}`}>Invoice</Link> · {formatMoney(String(a.amount))}</li>)}</ul>
        )}
      </Card>
      <Card title="History">
        <ol className="space-y-1 text-sm">{events.map((e) => <li key={String(e.id)}><Badge>{String(e.event)}</Badge> {formatDateTime(e.at as string)} {e.notes ? `– ${String(e.notes)}` : ''}</li>)}</ol>
      </Card>
      <Modal open={action === 'deposit'} onClose={() => setAction(null)} title="Mark deposited" size="sm" footer={<Button onClick={() => done(() => rpc('deposit_cheque', { p_id: ch.id, p_deposited_on: date }), 'Cheque deposited')}>Save</Button>}>
        <Input label="Deposit date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Modal>
      <Modal open={action === 'clear'} onClose={() => setAction(null)} title="Mark cleared" size="sm" footer={<Button onClick={() => done(() => rpc('clear_cheque', { p_id: ch.id, p_cleared_on: date, p_bank_ref: ref }), 'Cleared – receipt posted and SMS sent')}>Clear and post receipt</Button>}>
        <div className="space-y-3"><Input label="Bank confirmation date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><Input label="Bank reference" value={ref} onChange={(e) => setRef(e.target.value)} />
          <p className="text-xs text-fg-muted">Posts Dr Bank / Cr AR, applies the planned allocation and adds the payment to the customer statement.</p></div>
      </Modal>
      <Modal open={action === 'bounce'} onClose={() => setAction(null)} title="Mark bounced" size="sm" footer={<Button variant="danger" disabled={reason.trim().length < 3} onClick={() => done(() => rpc('bounce_cheque', { p_id: ch.id, p_reason: reason, p_bank_charges: Number(charges || 0), p_rebill: rebill }), 'Cheque marked bounced')}>Mark bounced</Button>}>
        <div className="space-y-3"><Textarea label="Reason (e.g. insufficient funds)" value={reason} onChange={(e) => setReason(e.target.value)} /><Input label="Bank charges (GH₵)" inputMode="decimal" value={charges} onChange={(e) => setCharges(e.target.value)} />
          <Checkbox label="Re-bill the charges to the customer" checked={rebill} onChange={setRebill} /><p className="text-xs text-fg-muted">No AR entry is made – the cheque never reduced the balance. The customer is SMSed and their bounced count goes up.</p></div>
      </Modal>
      <Modal open={action === 'cancel'} onClose={() => setAction(null)} title="Cancel cheque" size="sm" footer={<Button variant="danger" disabled={reason.trim().length < 3} onClick={() => done(() => rpc('cancel_cheque', { p_id: ch.id, p_reason: reason }), 'Cheque cancelled')}>Cancel cheque</Button>}>
        <Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
      {action === 'replace' && <RecordCheque replaceOf={ch as unknown as Row} onClose={() => { setAction(null); void refetch() }} />}
    </div>
  )
}
