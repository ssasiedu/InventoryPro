import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FilePlus2, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { addDaysIso, formatDate, todayIso } from '@/lib/format'
import { displayGhPhone } from '@/lib/phone'
import { Badge, Button, Card, DataTable, DefinitionList, DocumentStatusPill, Drawer, EmptyState, Input, PageHeader, SkeletonRows, StatCard, Tabs, type Column } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import { AttachmentsPanel, AuditPanel } from '@/features/_framework/Panels'
import { useOptions } from '@/features/_framework/lookup'
import type { FieldSpec, Row } from '@/features/_framework/types'
import { ResourceForm } from '@/features/_framework/ResourceForm'
import { toast } from 'sonner'
import { friendlyError } from '@/lib/rpc'

function vendorFields(terms: { value: string; label: string }[]): FieldSpec[] {
  return [
        { name: 'code', label: 'Code', type: 'text', required: true }, { name: 'name', label: 'Name', type: 'text', required: true, span: 2 },
        { name: 'tin', label: 'TIN', type: 'text' }, { name: 'phone', label: 'Phone', type: 'phone' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'address', label: 'Address', type: 'text', span: 3 },
        { name: 'payment_terms_id', label: 'Payment terms', type: 'select', options: terms },
        { name: 'default_account_id', label: 'Default expense account', type: 'lookup', lookup: { table: 'accounts', label: (r) => `${String(r.code)} ${String(r.name)}`, search: ['code', 'name'], base: (q) => q.eq('is_postable', true) } },
        { name: 'bank_name', label: 'Bank', type: 'text', section: 'Payment details' }, { name: 'bank_account_name', label: 'Account name', type: 'text' }, { name: 'bank_account_no', label: 'Account number', type: 'text' },
        { name: 'momo_number', label: 'MoMo number', type: 'phone' }, { name: 'momo_network', label: 'MoMo network', type: 'select', options: [{ value: 'mtn-gh', label: 'MTN' }, { value: 'vodafone-gh', label: 'Telecel' }, { value: 'tigo-gh', label: 'AirtelTigo' }] },
        { name: 'wht_applicable', label: 'Deduct withholding tax', type: 'checkbox', section: 'Tax' }, { name: 'wht_rate', label: 'WHT rate (e.g. 0.03 = 3%)', type: 'rate', showIf: (v) => Boolean(v.wht_applicable) },
        { name: 'tags', label: 'Tags', type: 'tags' }, { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
      ]
}

export function VendorsPage() {
  const terms = useOptions('payment_terms', 'name', { order: 'days' })
  return (
    <ResourcePage config={{
      key: 'vendors', title: 'Vendors', singular: 'Vendor', from: 'vendors', search: ['name', 'code', 'phone'], branchCol: null, editPerm: 'vendors.edit', viewPerm: 'vendors.view', importEntity: 'vendors',
      rowLink: (r) => `/app/vendors/${r.id as string}`, defaultSort: { key: 'name', dir: 'asc' },
      columns: [
        { key: 'code', header: 'Code', sortable: true }, { key: 'name', header: 'Name', sortable: true, mobile: 'title' },
        { key: 'phone', header: 'Phone', cell: (r) => displayGhPhone(r.phone as string), mobile: 'subtitle' }, { key: 'tin', header: 'TIN' },
        { key: 'wht_applicable', header: 'WHT', cell: (r) => (r.wht_applicable ? `${(Number(r.wht_rate) * 100).toFixed(1)}%` : '—') },
        { key: 'is_active', header: 'Active', cell: (r) => (r.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>), mobile: 'meta' },
      ],
      fields: vendorFields(terms.data ?? []),
    }} />
  )
}

function Sub({ id, from, base, cols, link, select }: { id: string; from: string; select?: string; base: (q: unknown) => unknown; cols: Column<Row>[]; link?: (r: Row) => string }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fetcher = useMemo(() => tableFetcher<Row>({ from, select, base: base as (q: any) => any, defaultSort: { key: 'created_at', dir: 'desc' } }), [from, base, select])
  return <DataTable<Row> id={id} columns={cols} fetcher={fetcher} rowLink={link} exportName={id} pageSize={15} />
}

export function VendorCard() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { can } = useSession()
  const [tab, setTab] = useState('bills')
  const [editOpen, setEditOpen] = useState(false)
  const qc = useQueryClient()
  const terms = useOptions('payment_terms', 'name', { order: 'days' })
  const [from, setFrom] = useState(addDaysIso(todayIso(), -90))
  const [to, setTo] = useState(todayIso())
  const { data: v } = useQuery({ queryKey: ['vendor', id], queryFn: async () => (await supabase.from('vendors').select('*, payment_terms(name), vendor_contacts(*)').eq('id', id!).single()).data })
  const { data: aging = [] } = useQuery({ queryKey: ['vendor-aging', id], queryFn: async () => (await supabase.from('v_vendor_aging').select('*').eq('vendor_id', id!)).data ?? [] })
  const { data: stmt = [] } = useQuery({ queryKey: ['vendor-stmt', id, from, to], enabled: tab === 'statement', queryFn: async () => (await rpc('rpt_vendor_statement', { p_vendor: id!, p_from: from, p_to: to })) as unknown as Row[] })
  if (!v) return <SkeletonRows />
  const tot = (k: string) => aging.reduce((a, r) => a + Number((r as Row)[k] ?? 0), 0)
  return (
    <div className="space-y-4">
      <PageHeader title={v.name} subtitle={`${v.code} · ${displayGhPhone(v.phone)}`} crumbs={[{ label: 'Vendors', to: '/app/vendors' }, { label: v.name }]}
        actions={<>
          {can('vendors.edit') && <Button variant="ghost" onClick={() => setEditOpen(true)}>Edit</Button>}
          {can('purchasing.edit') && <Button variant="outline" icon={<FilePlus2 className="h-4 w-4" />} onClick={() => navigate(`/app/purchasing/orders/new?vendor=${v.id}`)}>New PO</Button>}
          {can('purchasing.pay') && <Button icon={<Wallet className="h-4 w-4" />} onClick={() => navigate(`/app/purchasing/payments/new?vendor=${v.id}`)}>Pay vendor</Button>}
        </>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Balance owed" value={formatMoney(tot('total').toFixed(2))} />
        <StatCard label="Current" value={formatMoney(tot('current').toFixed(2))} />
        <StatCard label="1–30 days" value={formatMoney(tot('d1_30').toFixed(2))} />
        <StatCard label="31–60 days" value={formatMoney(tot('d31_60').toFixed(2))} />
        <StatCard label="Over 60 days" value={formatMoney((tot('d61_90') + tot('d90_plus')).toFixed(2))} tone={tot('d61_90') + tot('d90_plus') > 0 ? 'danger' : 'default'} />
      </div>
      <Card><DefinitionList columns={4} items={[
        { label: 'TIN', value: v.tin }, { label: 'Terms', value: (v.payment_terms as Row | null)?.name as string }, { label: 'Email', value: v.email }, { label: 'Address', value: v.address },
        { label: 'Bank', value: [v.bank_name, v.bank_account_name, v.bank_account_no].filter(Boolean).join(' · ') }, { label: 'MoMo', value: v.momo_number ? `${displayGhPhone(v.momo_number)} (${v.momo_network ?? ''})` : null },
        { label: 'Withholding tax', value: v.wht_applicable ? `${(Number(v.wht_rate) * 100).toFixed(1)}%` : 'No' },
        { label: 'Contacts', value: ((v.vendor_contacts as Row[]) ?? []).map((c) => `${String(c.name)} ${displayGhPhone(c.phone as string)}`).join('; ') },
      ]} /></Card>
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'bills', label: 'Bills' }, { id: 'payments', label: 'Payments' }, { id: 'pos', label: 'Purchase orders' }, { id: 'grns', label: 'Goods received' }, { id: 'statement', label: 'Statement' }, { id: 'files', label: 'Attachments' }, { id: 'audit', label: 'Audit' }]} />
      {tab === 'bills' && <Sub id={`v-bills-${v.id}`} from="v_bill_balances" base={(q) => (q as { eq: (a: string, b: string) => unknown }).eq('vendor_id', v.id)} link={(r) => `/app/purchasing/bills/${r.bill_id as string}`} cols={[
        { key: 'doc_no', header: 'Bill', mobile: 'title' }, { key: 'vendor_bill_no', header: 'Vendor ref' }, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'due_date', header: 'Due', cell: (r) => formatDate(r.due_date as string) },
        { key: 'grand_total', header: 'Total', align: 'right', cell: (r) => formatMoney(String(r.grand_total)) }, { key: 'balance_due', header: 'Balance', align: 'right', cell: (r) => formatMoney(String(r.balance_due)), mobile: 'meta' }]} />}
      {tab === 'payments' && <Sub id={`v-pay-${v.id}`} from="vendor_payments" base={(q) => (q as { eq: (a: string, b: string) => unknown }).eq('vendor_id', v.id)} link={(r) => `/app/purchasing/payments/${r.id as string}`} cols={[
        { key: 'doc_no', header: 'Payment', mobile: 'title' }, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'method', header: 'Method' },
        { key: 'gross_amount', header: 'Gross', align: 'right', cell: (r) => formatMoney(String(r.gross_amount)) }, { key: 'wht_amount', header: 'WHT', align: 'right', cell: (r) => formatMoney(String(r.wht_amount ?? 0)) },
        { key: 'net_amount', header: 'Paid', align: 'right', cell: (r) => formatMoney(String(r.net_amount ?? 0)), mobile: 'meta' }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> }]} />}
      {tab === 'pos' && <Sub id={`v-po-${v.id}`} from="purchase_orders" base={(q) => (q as { eq: (a: string, b: string) => unknown }).eq('vendor_id', v.id)} link={(r) => `/app/purchasing/orders/${r.id as string}`} cols={[
        { key: 'doc_no', header: 'PO', mobile: 'title' }, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'grand_total', header: 'Total', align: 'right', cell: (r) => formatMoney(String(r.grand_total)), mobile: 'meta' },
        { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> }]} />}
      {tab === 'grns' && <Sub id={`v-grn-${v.id}`} from="grns" base={(q) => (q as { eq: (a: string, b: string) => unknown }).eq('vendor_id', v.id)} link={(r) => `/app/purchasing/grns/${r.id as string}`} cols={[
        { key: 'doc_no', header: 'GRN', mobile: 'title' }, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'vendor_delivery_ref', header: 'Delivery ref' },
        { key: 'total_value', header: 'Value', align: 'right', cell: (r) => formatMoney(String(r.total_value)), mobile: 'meta' }, { key: 'billed_value', header: 'Billed', align: 'right', cell: (r) => formatMoney(String(r.billed_value)) }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> }]} />}
      {tab === 'statement' && (
        <Card actions={<div className="flex gap-2"><Input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} /></div>} bodyClassName="p-0">
          {stmt.length === 0 ? <EmptyState title="No movements" /> : <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Document</th><th className="px-3 py-2 text-left">Details</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th><th className="px-3 py-2 text-right">Balance</th></tr></thead>
            <tbody>{stmt.map((r, i) => <tr key={i} className="border-t border-border"><td className="px-3 py-1.5">{formatDate(r.line_date as string)}</td><td className="px-3">{String(r.doc_no ?? '')}</td><td className="px-3">{String(r.description ?? '')}</td><td className="num px-3">{r.debit ? formatMoney(String(r.debit)) : ''}</td><td className="num px-3">{r.credit ? formatMoney(String(r.credit)) : ''}</td><td className="num px-3 font-medium">{formatMoney(String(r.balance))}</td></tr>)}</tbody></table>}
        </Card>
      )}
      {tab === 'files' && <AttachmentsPanel entityType="vendor" entityId={v.id} branchId={null} />}
      {tab === 'audit' && <AuditPanel table="vendors" recordId={v.id} />}
      <Drawer open={editOpen} onClose={() => setEditOpen(false)} title="Edit vendor" footer={<Button type="submit" form="vendor-edit">Save</Button>}>
        <ResourceForm formId="vendor-edit" fields={vendorFields(terms.data ?? [])} initial={v as unknown as Row} onSubmit={async (vals) => { const { error } = await supabase.from('vendors').update(vals as never).eq('id', v.id); if (error) return toast.error(friendlyError(error)); setEditOpen(false); toast.success('Saved'); await qc.invalidateQueries({ queryKey: ['vendor', id] }) }} />
      </Drawer>
    </div>
  )
}
