import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { asPosting, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney, minP, sum, toDecimalString, toPesewas } from '@/lib/money'
import { formatDate, todayIso } from '@/lib/format'
import { printLabels } from '@/lib/labels'
import { Badge, Button, Card, DataTable, DocumentStatusPill, EmptyState, Input, Modal, PageHeader, Select, Textarea, type Column } from '@/components/ui'
import { DocEditor, DocList, costTotal, type DocConfig } from '@/features/_framework/DocEditor'
import type { FieldSpec, Row } from '@/features/_framework/types'

const money = (k: string) => (r: Row) => formatMoney(String(r[k] ?? 0))
const qp = (k: string) => new URLSearchParams(window.location.search).get(k)
const vendorField: FieldSpec = { name: 'vendor_id', label: 'Vendor', type: 'lookup', required: true, lookup: { table: 'vendors', label: 'name', sublabel: (r) => String(r.code), search: ['name', 'code'], base: (q) => q.eq('is_active', true) } }
const statusFilter = (vals: string[]) => ({ key: 'status', label: 'Status', type: 'select' as const, options: vals.map((s) => ({ value: s, label: s.replace('_', ' ') })) })
const vendorCol: Column<Row> = { key: 'vendor', header: 'Vendor', cell: (r) => String((r.vendors as Row | null)?.name ?? ''), mobile: 'subtitle' }
const TAX_CLASS = [{ value: 'standard', label: 'Standard' }, { value: 'zero_rated', label: 'Zero-rated' }, { value: 'exempt', label: 'Exempt' }]
const cancel = (table: string) => ({ label: 'Cancel', rpc: 'cancel_document' as const, args: (d: Row) => ({ p_table: table, p_id: d.id }), reasonArg: 'p_reason', when: (d: Row) => ['draft', 'validated', 'approved'].includes(d.status as string), variant: 'danger' as const, confirm: 'Cancel this document?' })

// ───────────────────────── Requisitions
function useReqConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'requisitions', title: 'Purchase requisitions', singular: 'Requisition', basePath: '/app/purchasing/requisitions', table: 'purchase_requisitions', linesTable: 'purchase_requisition_lines', fk: 'requisition_id', lineNo: false,
    search: ['doc_no', 'notes'], branchCol: 'branch_id', viewPerm: 'purchasing.view', editPerm: 'purchasing.edit',
    listColumns: [
      { key: 'doc_no', header: 'Requisition', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) },
      { key: 'needed_by', header: 'Needed by', cell: (r) => formatDate(r.needed_by as string) }, { key: 'notes', header: 'Notes', mobile: 'subtitle' },
      { key: 'po_id', header: 'PO', cell: (r) => (r.po_id ? <Badge tone="green">Ordered</Badge> : '') }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' },
    ],
    headerFields: [{ name: 'doc_date', label: 'Date', type: 'date', required: true }, { name: 'needed_by', label: 'Needed by', type: 'date' }, { name: 'notes', label: 'Notes', type: 'textarea', span: 3 }],
    lineFields: [{ name: 'product_id', label: 'Product', type: 'product', required: true, width: 'min-w-[260px]' }, { name: 'qty', label: 'Qty', type: 'qty', required: true }, { name: 'notes', label: 'Notes', type: 'text' }],
    newDefaults: () => ({ doc_date: todayIso() }),
    editable: (d) => d.status === 'draft',
    actions: [
      { label: 'Approve', rpc: 'approve_requisition', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft', perm: 'purchasing.approve', success: 'Requisition approved' },
      cancel('purchase_requisitions'),
    ],
    extra: (doc) => <ReqToPo doc={doc} />,
  }), [])
}
function ReqToPo({ doc }: { doc: Row }) {
  const navigate = useNavigate()
  const [vendor, setVendor] = useState('')
  const { data: vendors = [] } = useQuery({ queryKey: ['vendors-opts'], queryFn: async () => (await supabase.from('vendors').select('id, name').eq('is_active', true).order('name')).data ?? [] })
  if (doc.status !== 'validated' || doc.po_id) return null
  return (
    <Card title="Create purchase order">
      <div className="flex flex-wrap items-end gap-2"><Select label="Vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} options={vendors.map((v) => ({ value: v.id, label: v.name }))} />
        <Button disabled={!vendor} onClick={async () => { try { const id = (await rpc('requisition_to_po', { p_id: doc.id as string, p_vendor: vendor })) as unknown as string; toast.success('Draft PO created at last cost'); navigate(`/app/purchasing/orders/${id}`) } catch (e) { toast.error((e as Error).message) } }}>Create PO</Button></div>
    </Card>
  )
}
export function RequisitionList() {
  const navigate = useNavigate()
  const working = useWorkingBranch()
  const config = useReqConfig()
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button variant="outline" disabled={!working} onClick={async () => { try { const id = (await rpc('requisition_from_reorder', { p_branch: working! })) as unknown as string | null; if (id) navigate(`/app/purchasing/requisitions/${id}`); else toast.info('Nothing is below its reorder level') } catch (e) { toast.error((e as Error).message) } }}>Create from reorder levels</Button></div>
      <DocList config={config} />
    </div>
  )
}
export function RequisitionEditor() { return <DocEditor config={useReqConfig()} /> }

// ───────────────────────── Purchase orders
function usePoConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'pos', title: 'Purchase orders', singular: 'Purchase order', basePath: '/app/purchasing/orders', table: 'purchase_orders', linesTable: 'purchase_order_lines', fk: 'po_id',
    listSelect: '*, vendors(name)', search: ['doc_no', 'notes'], branchCol: 'branch_id', viewPerm: 'purchasing.view', editPerm: 'purchasing.edit', entityType: 'purchase_order',
    listColumns: [
      { key: 'doc_no', header: 'PO', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, vendorCol, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) },
      { key: 'expected_date', header: 'Expected', cell: (r) => formatDate(r.expected_date as string) }, { key: 'grand_total', header: 'Total', align: 'right', cell: money('grand_total'), mobile: 'meta' },
      { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
    ],
    listFilters: [statusFilter(['draft', 'approved', 'sent', 'partially_received', 'received', 'closed', 'cancelled'])],
    headerFields: [vendorField, { name: 'doc_date', label: 'Date', type: 'date', required: true }, { name: 'expected_date', label: 'Expected delivery', type: 'date' },
      { name: 'delivery_bin_id', label: 'Deliver to bin', type: 'lookup', lookup: { table: 'bins', label: 'code', sublabel: (r) => String(r.description ?? ''), search: ['code'], branchCol: 'branch_id' } },
      { name: 'terms', label: 'Terms', type: 'text', span: 2 }, { name: 'notes', label: 'Notes', type: 'textarea', span: 3 }],
    lineFields: [{ name: 'product_id', label: 'Product', type: 'product', required: true, width: 'min-w-[240px]' }, { name: 'description', label: 'Description', type: 'text' }, { name: 'qty', label: 'Qty', type: 'qty', required: true }, { name: 'unit_cost', label: 'Unit cost (ex tax)', type: 'cost', required: true }, { name: 'tax_class', label: 'Tax', type: 'select', options: TAX_CLASS }],
    newDefaults: () => ({ doc_date: todayIso(), vendor_id: qp('vendor') }),
    editable: (d) => d.status === 'draft',
    totals: (lines, doc) => <div className="text-right text-sm">Lines {formatMoney(costTotal(lines))}{doc.grand_total !== undefined && <> · Tax {formatMoney(String(doc.tax_total ?? 0))} · <b>Total {formatMoney(String(doc.grand_total ?? 0))}</b></>}</div>,
    actions: [
      { label: 'Approve', rpc: 'approve_po', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft', perm: 'purchasing.approve', success: 'PO approved' },
      { label: 'Mark sent', rpc: 'send_po', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'approved', variant: 'outline', success: 'PO marked as sent' },
      { label: 'Close', rpc: 'close_po', args: (d) => ({ p_id: d.id }), when: (d) => ['sent', 'partially_received', 'received'].includes(d.status as string), variant: 'outline', confirm: 'Close this PO? Outstanding quantities will no longer be expected.' },
      cancel('purchase_orders'),
    ],
    extra: (doc) => <PoProgress doc={doc} />,
    print: (doc, lines) => ({ title: 'Purchase Order', docNo: String(doc.doc_no ?? 'DRAFT'), date: String(doc.doc_date), party: { label: 'Vendor', name: '' }, lines: lines.map((l) => ({ description: String(l.description ?? ''), qty: String(l.qty), unitPrice: String(l.unit_cost), amount: String(l.line_total ?? Number(l.qty) * Number(l.unit_cost)) })), totals: { subtotal: String(doc.subtotal ?? 0), taxes: [{ code: 'TAX', name: 'Tax', rate: 0, amount: String(doc.tax_total ?? 0) }], grandTotal: String(doc.grand_total ?? 0) }, signatures: ['Prepared by', 'Approved by'] }),
    printDocType: 'purchase_order',
  }), [])
}
function PoProgress({ doc }: { doc: Row }) {
  const navigate = useNavigate()
  const { data: lines = [] } = useQuery({ queryKey: ['po-progress', doc.id], enabled: !!doc.id, queryFn: async () => (await supabase.from('purchase_order_lines').select('*, products(sku, name)').eq('po_id', doc.id as string).order('line_no')).data ?? [] })
  if (!doc.id || !['sent', 'approved', 'partially_received', 'received', 'closed'].includes(doc.status as string)) return null
  return (
    <Card title="Receiving and billing" actions={['approved', 'sent', 'partially_received'].includes(doc.status as string) && <Button size="sm" onClick={() => navigate(`/app/purchasing/grns/new?po=${String(doc.id)}`)}>Receive goods (GRN)</Button>} bodyClassName="p-0">
      <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-right">Ordered</th><th className="px-3 py-2 text-right">Received</th><th className="px-3 py-2 text-right">Billed</th></tr></thead>
        <tbody>{lines.map((l) => <tr key={l.id} className="border-t border-border"><td className="px-3 py-1.5">{(l.products as { sku: string; name: string } | null)?.name}</td><td className="num px-3">{String(l.qty)}</td><td className="num px-3">{String(l.received_qty)}</td><td className="num px-3">{String(l.billed_qty)}</td></tr>)}</tbody></table>
    </Card>
  )
}
export function PoList() { return <DocList config={usePoConfig()} /> }
export function PoEditor() { return <DocEditor config={usePoConfig()} /> }

// ───────────────────────── GRN
function useGrnConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'grns', title: 'Goods received notes', singular: 'GRN', basePath: '/app/purchasing/grns', table: 'grns', linesTable: 'grn_lines', fk: 'grn_id',
    listSelect: '*, vendors(name)', search: ['doc_no', 'vendor_delivery_ref'], branchCol: 'branch_id', viewPerm: 'purchasing.view', editPerm: 'purchasing.grn', entityType: 'grn',
    listColumns: [
      { key: 'doc_no', header: 'GRN', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, vendorCol, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) },
      { key: 'vendor_delivery_ref', header: 'Delivery ref' }, { key: 'total_value', header: 'Value', align: 'right', cell: money('total_value'), mobile: 'meta' },
      { key: 'billed_value', header: 'Billed', align: 'right', cell: money('billed_value') }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.reversed_by_id ? 'reversed' : (r.status as string)} /> },
    ],
    headerFields: [vendorField, { name: 'doc_date', label: 'Date', type: 'date', required: true },
      { name: 'po_id', label: 'Purchase order', type: 'lookup', lookup: { table: 'purchase_orders', label: (r) => String(r.doc_no ?? ''), search: ['doc_no'], base: (q) => q.in('status', ['approved', 'sent', 'partially_received']), branchCol: 'branch_id' } },
      { name: 'vendor_delivery_ref', label: 'Vendor delivery note / waybill no.', type: 'text' }, { name: 'notes', label: 'Notes', type: 'textarea', span: 3 }],
    lineFields: [{ name: 'product_id', label: 'Product', type: 'product', required: true, width: 'min-w-[240px]' }, { name: 'bin_id', label: 'Bin', type: 'bin', required: true }, { name: 'qty', label: 'Qty received', type: 'qty', required: true },
      { name: 'unit_cost', label: 'Unit cost', type: 'cost', required: true }, { name: 'serials', label: 'Serials', type: 'serials' }, { name: 'batch_no', label: 'Batch', type: 'text' }, { name: 'po_line_id', label: 'PO line', type: 'hidden' }, { name: 'tax_class', label: 'Tax', type: 'hidden' }],
    newDefaults: () => ({ doc_date: todayIso(), po_id: qp('po') }),
    editable: (d) => d.status === 'draft',
    validateLines: (lines) => (lines.some((l) => l.product_id && !l.bin_id) ? 'Choose the bin for every line' : null),
    totals: (lines) => <div className="text-right text-sm">Value received: <b>{formatMoney(costTotal(lines))}</b> (Dr Inventory / Cr Goods Received Not Invoiced)</div>,
    actions: [
      { label: 'Post', rpc: 'post_grn', args: (d) => ({ p_id: d.id }), when: (d) => ['draft', 'validated'].includes(d.status as string), perm: 'purchasing.grn', success: 'GRN posted – stock and average cost updated' },
      cancel('grns'),
      { label: 'Reverse', rpc: 'reverse_document', args: (d) => ({ p_type: 'grn', p_id: d.id }), reasonArg: 'p_reason', when: (d) => d.status === 'posted' && !d.reversed_by_id && Number(d.billed_value) === 0, variant: 'danger', confirm: 'Reverse this GRN? Stock will be removed again.' },
    ],
    extra: (doc, lines, reload) => <><GrnFromPo doc={doc} lines={lines} reload={reload} /><GrnLabels doc={doc} /></>,
  }), [])
}
function GrnFromPo({ doc, lines, reload }: { doc: Row; lines: Row[]; reload: () => void }) {
  const { app } = useSession()
  const navigate = useNavigate()
  if (!doc.id || doc.status !== 'draft' || !doc.po_id || lines.length > 0) return null
  return (
    <Card title="Receive against the PO">
      <p className="mb-2 text-sm">Fill the lines with everything still outstanding on the PO, then adjust quantities to what actually arrived.</p>
      <Button onClick={async () => {
        const { data: po } = await supabase.from('purchase_orders').select('delivery_bin_id').eq('id', doc.po_id as string).single()
        const { data: br } = await supabase.from('branches').select('default_sales_bin_id').eq('id', doc.branch_id as string).single()
        const { data: pls } = await supabase.from('purchase_order_lines').select('*').eq('po_id', doc.po_id as string).order('line_no')
        const rows = (pls ?? []).filter((l) => Number(l.qty) > Number(l.received_qty)).map((l, i) => ({ org_id: app!.org!.id, grn_id: doc.id as string, line_no: i + 1, po_line_id: l.id, product_id: l.product_id, bin_id: po?.delivery_bin_id ?? br?.default_sales_bin_id, qty: Number(l.qty) - Number(l.received_qty), unit_cost: l.unit_cost, tax_class: l.tax_class }))
        if (!rows.length) return toast.info('Nothing outstanding on this PO')
        const { error } = await supabase.from('grn_lines').insert(rows as never)
        if (error) return toast.error(error.message)
        reload(); navigate(`/app/purchasing/grns/${String(doc.id)}`, { replace: true })
      }}>Fill from PO</Button>
    </Card>
  )
}
function GrnLabels({ doc }: { doc: Row }) {
  const { app } = useSession()
  if (doc.status !== 'posted') return null
  return (
    <Card title="Labels"><p className="mb-2 text-sm">Print one barcode label per unit received (up to 100 per line).</p>
      <Button variant="outline" onClick={async () => {
        const { data } = await supabase.from('grn_lines').select('qty, products(sku, name, product_barcodes(barcode))').eq('grn_id', doc.id as string)
        printLabels((data ?? []).map((l) => { const p = l.products as unknown as { sku: string; name: string; product_barcodes: { barcode: string }[] } | null; return { code: p?.product_barcodes?.[0]?.barcode ?? p?.sku ?? '', name: p?.name ?? '', copies: Math.min(100, Math.ceil(Number(l.qty))) } }), 'roll', app?.org?.trading_name ?? '')
      }}>Print GRN labels</Button>
    </Card>
  )
}

export function GrnList() { return <DocList config={useGrnConfig()} /> }
export function GrnEditor() { return <DocEditor config={useGrnConfig()} /> }

// ───────────────────────── Landed costs
function useLandedConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'landed', title: 'Landed costs', singular: 'Landed cost', basePath: '/app/purchasing/landed-costs', table: 'landed_costs', search: ['doc_no', 'description'], branchCol: 'branch_id', viewPerm: 'purchasing.view', editPerm: 'purchasing.bill',
    listSelect: '*, grns(doc_no)',
    listColumns: [
      { key: 'doc_no', header: 'Document', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, { key: 'grn', header: 'GRN', cell: (r) => String((r.grns as Row | null)?.doc_no ?? ''), mobile: 'subtitle' },
      { key: 'cost_type', header: 'Type' }, { key: 'basis', header: 'Allocated by' }, { key: 'amount', header: 'Amount', align: 'right', cell: money('amount'), mobile: 'meta' }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
    ],
    headerFields: [
      { name: 'grn_id', label: 'GRN', type: 'lookup', required: true, lookup: { table: 'grns', label: (r) => String(r.doc_no ?? ''), search: ['doc_no'], base: (q) => q.eq('status', 'posted'), branchCol: 'branch_id' } },
      { name: 'doc_date', label: 'Date', type: 'date', required: true },
      { name: 'cost_type', label: 'Cost type', type: 'select', required: true, options: ['freight', 'duty', 'clearing', 'transport', 'insurance', 'other'].map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) })) },
      { name: 'amount', label: 'Amount (GH₵)', type: 'money', required: true }, { name: 'basis', label: 'Allocate by', type: 'select', required: true, options: [{ value: 'value', label: 'Line value' }, { value: 'quantity', label: 'Quantity' }] },
      { ...vendorField, required: false, label: 'Billed by vendor (optional – creates AP)' }, { name: 'description', label: 'Description', type: 'textarea', span: 3 },
    ],
    newDefaults: () => ({ doc_date: todayIso(), basis: 'value', cost_type: 'freight' }),
    editable: (d) => d.status === 'draft',
    actions: [{ label: 'Post', rpc: 'post_landed_cost', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft', perm: 'purchasing.bill', success: 'Allocated to the GRN lines; average cost updated for stock still on hand' }, cancel('landed_costs')],
    extra: (doc) => (Array.isArray(doc.allocation) && doc.allocation.length ? <Card title="Allocation"><ul className="text-sm">{(doc.allocation as Row[]).map((a, i) => <li key={i}>{String(a.sku ?? a.product_id)} · {formatMoney(String(a.amount))}</li>)}</ul></Card> : null),
  }), [])
}
export function LandedCostList() { return <DocList config={useLandedConfig()} /> }
export function LandedCostEditor() { return <DocEditor config={useLandedConfig()} /> }

// ───────────────────────── Vendor bills
function useBillConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'bills', title: 'Vendor bills', singular: 'Vendor bill', basePath: '/app/purchasing/bills', table: 'vendor_bills', linesTable: 'vendor_bill_lines', fk: 'bill_id',
    listSelect: '*, vendors(name)', search: ['doc_no', 'vendor_bill_no'], branchCol: 'branch_id', viewPerm: 'purchasing.view', editPerm: 'purchasing.bill', entityType: 'vendor_bill',
    listColumns: [
      { key: 'doc_no', header: 'Bill', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, vendorCol, { key: 'vendor_bill_no', header: 'Vendor invoice no.' },
      { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'due_date', header: 'Due', cell: (r) => formatDate(r.due_date as string) },
      { key: 'grand_total', header: 'Total', align: 'right', cell: money('grand_total'), mobile: 'meta' }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.reversed_by_id ? 'reversed' : (r.status as string)} /> },
    ],
    headerFields: [vendorField, { name: 'vendor_bill_no', label: 'Vendor invoice number', type: 'text', required: true }, { name: 'doc_date', label: 'Invoice date', type: 'date', required: true }, { name: 'due_date', label: 'Due date', type: 'date' },
      { name: 'po_id', label: 'Purchase order', type: 'lookup', lookup: { table: 'purchase_orders', label: (r) => String(r.doc_no ?? ''), search: ['doc_no'], branchCol: 'branch_id' } }, { name: 'notes', label: 'Notes', type: 'textarea', span: 3 }],
    lineFields: [{ name: 'product_id', label: 'Product (stock)', type: 'product', width: 'min-w-[220px]' }, { name: 'account_id', label: 'Or expense account', type: 'account' }, { name: 'description', label: 'Description', type: 'text', required: true },
      { name: 'qty', label: 'Qty', type: 'qty', required: true }, { name: 'unit_cost', label: 'Unit cost (ex tax)', type: 'cost', required: true }, { name: 'tax_class', label: 'Tax', type: 'select', options: TAX_CLASS }, { name: 'grn_line_id', label: 'GRN line', type: 'hidden' }],
    newDefaults: () => ({ doc_date: todayIso(), vendor_id: qp('vendor') }),
    editable: (d) => d.status === 'draft',
    totals: (lines, doc) => <div className="text-right text-sm">Lines {formatMoney(costTotal(lines))}{doc.grand_total !== undefined && <> · Input tax {formatMoney(String(doc.tax_total ?? 0))} · <b>Total {formatMoney(String(doc.grand_total ?? 0))}</b></>}</div>,
    actions: [
      { label: 'Post', rpc: 'post_vendor_bill', args: (d) => ({ p_id: d.id }), when: (d) => ['draft', 'validated'].includes(d.status as string), perm: 'purchasing.bill', success: 'Bill posted to Accounts Payable' },
      cancel('vendor_bills'),
      { label: 'Reverse', rpc: 'reverse_document', args: (d) => ({ p_type: 'vendor_bill', p_id: d.id }), reasonArg: 'p_reason', when: (d) => d.status === 'posted' && !d.reversed_by_id, variant: 'danger', confirm: 'Reverse this bill?' },
    ],
    extra: (doc, lines, reload) => <BillExtras doc={doc} lines={lines} reload={reload} />,
  }), [])
}
function BillExtras({ doc, lines, reload }: { doc: Row; lines: Row[]; reload: () => void }) {
  const { app } = useSession()
  const warnings = (doc.match_warnings as string[] | null) ?? []
  const { data: grnLines = [] } = useQuery({
    queryKey: ['unbilled-grn', doc.vendor_id], enabled: !!doc.id && doc.status === 'draft' && lines.length === 0,
    queryFn: async () => (await supabase.from('grn_lines').select('*, grns!inner(doc_no, vendor_id, status), products(name)').eq('grns.vendor_id', doc.vendor_id as string).eq('grns.status', 'posted')).data ?? [],
  })
  const open = grnLines.filter((l) => Number(l.qty) > Number(l.billed_qty))
  return (
    <>
      {warnings.length > 0 && <Card title="Three-way match warnings"><ul className="list-disc pl-5 text-sm text-amber-800">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></Card>}
      {open.length > 0 && (
        <Card title="Bill goods already received">
          <p className="mb-2 text-sm">{open.length} received line(s) from this vendor are not yet billed.</p>
          <Button onClick={async () => {
            const rows = open.map((l, i) => ({ org_id: app!.org!.id, bill_id: doc.id as string, line_no: i + 1, grn_line_id: l.id, product_id: l.product_id, description: `${(l.grns as { doc_no: string }).doc_no} ${(l.products as { name: string } | null)?.name ?? ''}`, qty: Number(l.qty) - Number(l.billed_qty), unit_cost: l.unit_cost, tax_class: l.tax_class }))
            const { error } = await supabase.from('vendor_bill_lines').insert(rows as never)
            if (error) toast.error(error.message); else reload()
          }}>Fill from GRNs</Button>
        </Card>
      )}
    </>
  )
}
export function BillList() { return <DocList config={useBillConfig()} /> }
export function BillEditor() { return <DocEditor config={useBillConfig()} /> }

// ───────────────────────── Vendor payments
function usePaymentConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'vendor-payments', title: 'Vendor payments', singular: 'Vendor payment', basePath: '/app/purchasing/payments', table: 'vendor_payments',
    listSelect: '*, vendors(name)', search: ['doc_no', 'reference', 'cheque_no'], branchCol: 'branch_id', viewPerm: 'purchasing.view', editPerm: 'purchasing.pay', entityType: 'vendor_payment',
    listColumns: [
      { key: 'doc_no', header: 'Payment', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, vendorCol, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'method', header: 'Method' },
      { key: 'gross_amount', header: 'Gross', align: 'right', cell: money('gross_amount') }, { key: 'wht_amount', header: 'WHT', align: 'right', cell: money('wht_amount') }, { key: 'net_amount', header: 'Net paid', align: 'right', cell: money('net_amount'), mobile: 'meta' },
      { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.reversed_by_id ? 'reversed' : (r.status as string)} /> },
    ],
    headerFields: [vendorField, { name: 'doc_date', label: 'Date', type: 'date', required: true },
      { name: 'method', label: 'Method', type: 'select', required: true, options: [{ value: 'bank_transfer', label: 'Bank transfer' }, { value: 'cheque', label: 'Cheque' }, { value: 'momo', label: 'MoMo' }, { value: 'cash', label: 'Cash' }] },
      { name: 'bank_account_id', label: 'Pay from', type: 'lookup', required: true, lookup: { table: 'bank_accounts', label: 'name', search: ['name'], base: (q) => q.eq('is_active', true) } },
      { name: 'gross_amount', label: 'Amount settled (gross, GH₵)', type: 'money', required: true }, { name: 'wht_rate', label: 'WHT rate (blank = vendor default)', type: 'rate' },
      { name: 'reference', label: 'Reference', type: 'text' }, { name: 'cheque_no', label: 'Cheque number', type: 'text', showIf: (v) => v.method === 'cheque' }, { name: 'notes', label: 'Notes', type: 'textarea', span: 3 }],
    newDefaults: () => ({ doc_date: todayIso(), method: 'bank_transfer', vendor_id: qp('vendor') }),
    editable: (d) => d.status === 'draft',
    actions: [cancel('vendor_payments'), { label: 'Reverse', rpc: 'reverse_document', args: (d) => ({ p_type: 'vendor_payment', p_id: d.id }), reasonArg: 'p_reason', when: (d) => d.status === 'posted' && !d.reversed_by_id, variant: 'danger', confirm: 'Reverse this payment?' }],
    extra: (doc, _l, reload) => <PaymentAllocation doc={doc} reload={reload} />,
  }), [])
}
function PaymentAllocation({ doc, reload }: { doc: Row; reload: () => void }) {
  const { can } = useSession()
  const [alloc, setAlloc] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const { data: bills = [] } = useQuery({ queryKey: ['open-bills', doc.vendor_id], enabled: !!doc.id && doc.status === 'draft', queryFn: async () => (await supabase.from('v_bill_balances').select('*').eq('vendor_id', doc.vendor_id as string).gt('balance_due', 0).order('due_date')).data ?? [] })
  const { data: allocs = [] } = useQuery({ queryKey: ['vp-allocs', doc.id], enabled: !!doc.id && doc.status === 'posted', queryFn: async () => (await supabase.from('vendor_payment_allocations').select('*, vendor_bills(doc_no, vendor_bill_no)').eq('payment_id', doc.id as string)).data ?? [] })
  if (!doc.id) return null
  if (doc.status === 'posted') return (
    <Card title="Bills settled"><ul className="text-sm">{allocs.map((a) => <li key={a.id}>{(a.vendor_bills as { doc_no: string } | null)?.doc_no} ({(a.vendor_bills as { vendor_bill_no: string } | null)?.vendor_bill_no}) · {formatMoney(String(a.amount))}{a.is_reversed ? ' (reversed)' : ''}</li>)}</ul></Card>
  )
  if (doc.status !== 'draft') return null
  const gross = toPesewas(String(doc.gross_amount ?? 0))
  const total = sum(Object.values(alloc).map((v) => toPesewas(v || '0')))
  const auto = () => { let left = gross; const n: Record<string, string> = {}; for (const b of bills) { if (left <= 0n) break; const a = minP(left, toPesewas(String(b.balance_due))); n[b.bill_id!] = toDecimalString(a); left -= a } setAlloc(n) }
  return (
    <Card title="Allocate to bills and post" actions={<Button size="sm" variant="outline" onClick={auto}>Oldest first</Button>}>
      {bills.length === 0 ? <EmptyState title="No open bills" message="Save the header first, or post as an advance to the vendor." /> : (
        <table className="w-full text-sm"><tbody>{bills.map((b) => <tr key={b.bill_id} className="border-t border-border"><td className="py-1">{b.doc_no} <span className="text-xs text-fg-muted">{b.vendor_bill_no}</span></td><td>{formatDate(b.due_date)}</td><td className="num">{formatMoney(String(b.balance_due))}</td>
          <td className="w-32"><input aria-label="Allocate" className="input h-9 text-right" inputMode="decimal" value={alloc[b.bill_id!] ?? ''} onChange={(e) => setAlloc((a) => ({ ...a, [b.bill_id!]: e.target.value }))} /></td></tr>)}</tbody></table>
      )}
      <div className="mt-3 flex items-center justify-between text-sm"><span>Allocated {formatMoney(toDecimalString(total))} of {formatMoney(toDecimalString(gross))}</span>
        {can('purchasing.pay') && <Button loading={busy} disabled={total > gross} onClick={async () => {
          setBusy(true)
          try {
            const r = asPosting(await rpc('post_vendor_payment', { p_id: doc.id as string, p_allocs: Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([bill_id, amount]) => ({ bill_id, amount })) as never }))
            if (r.status === 'approval_required') toast.warning('Payment sent for approval – post again once approved')
            else toast.success(`Posted ${r.doc_no}${Number(r.wht) > 0 ? ` · WHT ${formatMoney(String(r.wht))} withheld (certificate issued)` : ''}`)
            reload()
          } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
        }}>Post payment</Button>}
      </div>
    </Card>
  )
}
export function VendorPaymentList() { return <DocList config={usePaymentConfig()} /> }
export function VendorPaymentEditor() { return <DocEditor config={usePaymentConfig()} /> }

// ───────────────────────── Debit notes (returns to vendor)
function useDebitConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'debit-notes', title: 'Debit notes (returns to vendor)', singular: 'Debit note', basePath: '/app/purchasing/debit-notes', table: 'debit_notes', linesTable: 'debit_note_lines', fk: 'debit_note_id',
    listSelect: '*, vendors(name)', search: ['doc_no', 'reason'], branchCol: 'branch_id', viewPerm: 'purchasing.view', editPerm: 'purchasing.bill',
    listColumns: [{ key: 'doc_no', header: 'Debit note', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, vendorCol, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'reason', header: 'Reason' },
      { key: 'grand_total', header: 'Total', align: 'right', cell: money('grand_total'), mobile: 'meta' }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> }],
    headerFields: [vendorField, { name: 'doc_date', label: 'Date', type: 'date', required: true }, { name: 'bill_id', label: 'Against bill', type: 'lookup', lookup: { table: 'vendor_bills', label: (r) => `${String(r.doc_no ?? '')} ${String(r.vendor_bill_no ?? '')}`, search: ['doc_no', 'vendor_bill_no'], base: (q) => q.eq('status', 'posted') } },
      { name: 'reason', label: 'Reason', type: 'textarea', required: true, span: 3 }],
    lineFields: [{ name: 'product_id', label: 'Product', type: 'product', required: true, width: 'min-w-[240px]' }, { name: 'bin_id', label: 'From bin', type: 'bin', required: true }, { name: 'qty', label: 'Qty', type: 'qty', required: true }, { name: 'unit_cost', label: 'Unit cost', type: 'cost', required: true }, { name: 'tax_class', label: 'Tax', type: 'select', options: TAX_CLASS }],
    newDefaults: () => ({ doc_date: todayIso() }),
    editable: (d) => d.status === 'draft',
    actions: [{ label: 'Post', rpc: 'post_debit_note', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft', perm: 'purchasing.bill', success: 'Stock returned and AP reduced' }, cancel('debit_notes')],
  }), [])
}
export function DebitNoteList() { return <DocList config={useDebitConfig()} /> }
export function DebitNoteEditor() { return <DocEditor config={useDebitConfig()} /> }

// ───────────────────────── Issued cheques
export function IssuedChequesPage() {
  const { branchId, can } = useSession()
  const qc = useQueryClient()
  const [act, setAct] = useState<{ row: Row; status: 'presented' | 'cleared' | 'returned' | 'cancelled' } | null>(null)
  const [on, setOn] = useState(todayIso())
  const [reason, setReason] = useState('')
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'issued_cheques', select: '*, bank_accounts(name)', search: ['cheque_no', 'payee'], branchCol: 'branch_id', branchId, defaultSort: { key: 'cheque_date', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'cheque_no', header: 'Cheque', mobile: 'title' }, { key: 'payee', header: 'Payee', mobile: 'subtitle' }, { key: 'bank', header: 'Account', cell: (r) => String((r.bank_accounts as Row | null)?.name ?? '') },
    { key: 'cheque_date', header: 'Date', cell: (r) => formatDate(r.cheque_date as string) }, { key: 'amount', header: 'Amount', align: 'right', cell: money('amount'), mobile: 'meta' },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
    { key: 'actions', header: '', cell: (r) => can('purchasing.pay') && ['issued', 'presented'].includes(r.status as string) && <span className="flex gap-1">
      {r.status === 'issued' && <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setAct({ row: r, status: 'presented' }) }}>Presented</Button>}
      <Button size="sm" onClick={(e) => { e.stopPropagation(); setAct({ row: r, status: 'cleared' }) }}>Cleared</Button>
      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setAct({ row: r, status: 'returned' }) }}>Returned</Button></span> },
  ]
  return (
    <div>
      <PageHeader title="Issued cheques" subtitle="Cheques written to vendors from vendor payments." />
      <DataTable<Row> id="issued-cheques" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Issued cheques" filters={[statusFilter(['issued', 'presented', 'cleared', 'returned', 'cancelled'])]} />
      <Modal open={!!act} onClose={() => setAct(null)} title={`Mark cheque ${String(act?.row.cheque_no ?? '')} ${act?.status ?? ''}`} size="sm"
        footer={<Button onClick={async () => { try { await rpc('set_issued_cheque_status', { p_id: act!.row.id as string, p_status: act!.status, p_on: on, p_reason: reason }); toast.success('Updated'); setAct(null); await qc.invalidateQueries({ queryKey: ['dt', 'issued-cheques'] }) } catch (e) { toast.error((e as Error).message) } }}>Save</Button>}>
        <div className="space-y-3"><Input label="Date" type="date" value={on} onChange={(e) => setOn(e.target.value)} />{act?.status === 'returned' && <Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />}</div>
      </Modal>
    </div>
  )
}
