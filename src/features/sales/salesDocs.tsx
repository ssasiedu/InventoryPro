import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { asPosting, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate } from '@/lib/format'
import { Badge, Button, Card, Checkbox, DataTable, DocumentStatusPill, EmptyState, Input, PageHeader, PrintDialog, Select, SkeletonRows, Textarea, type Column } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import type { Row } from '@/features/_framework/types'

const money = (k: string) => (r: Row) => formatMoney(String(r[k] ?? 0))

export function InvoiceList() {
  const { branchId } = useSession()
  const navigate = useNavigate()
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'v_invoice_register', search: ['doc_no', 'customer_name'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Invoice', sortable: true, mobile: 'title', cell: (r) => (r.doc_no as string) ?? <span className="text-fg-muted">Draft</span> },
    { key: 'doc_date', header: 'Date', sortable: true, cell: (r) => formatDate(r.doc_date as string), mobile: 'subtitle' },
    { key: 'customer_name', header: 'Customer', sortable: true, mobile: 'subtitle' },
    { key: 'branch_code', header: 'Branch' },
    { key: 'tier_name', header: 'Tier', hiddenByDefault: true },
    { key: 'due_date', header: 'Due', cell: (r) => formatDate(r.due_date as string) },
    { key: 'grand_total', header: 'Total', align: 'right', sortable: true, cell: money('grand_total'), mobile: 'meta', exportValue: (r) => String(r.grand_total) },
    { key: 'balance_due', header: 'Balance', align: 'right', cell: money('balance_due'), exportValue: (r) => String(r.balance_due) },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.voided_at ? 'voided' : (r.status as string)} /> },
    { key: 'sales_rep', header: 'Sales rep', hiddenByDefault: true },
  ]
  return (
    <div>
      <PageHeader title="Sales invoices" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/sales/invoices/new')}>New invoice</Button>} />
      <DataTable<Row> id="invoices" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Invoice register" rowLink={(r) => `/app/sales/invoices/${r.id as string}`}
        filters={[
          { key: 'status', label: 'Status', type: 'select', options: ['draft', 'validated', 'posted', 'cancelled'].map((s) => ({ value: s, label: s })) },
          { key: 'doc_date__from', label: 'From', type: 'date' }, { key: 'doc_date__to', label: 'To', type: 'date' },
        ]} />
    </div>
  )
}

export function ProformaList() {
  const { branchId } = useSession()
  const navigate = useNavigate()
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'proformas', select: '*, customers(display_name)', search: ['doc_no'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Proforma', sortable: true, mobile: 'title' },
    { key: 'doc_date', header: 'Date', sortable: true, cell: (r) => formatDate(r.doc_date as string) },
    { key: 'customers.display_name', header: 'Customer', cell: (r) => (r.customers as { display_name: string } | null)?.display_name ?? '', mobile: 'subtitle' },
    { key: 'valid_until', header: 'Valid until', cell: (r) => formatDate(r.valid_until as string) },
    { key: 'grand_total', header: 'Total', align: 'right', cell: money('grand_total'), mobile: 'meta' },
    { key: 'response', header: 'Response', cell: (r) => <Badge tone={r.response === 'accepted' ? 'green' : r.response === 'declined' ? 'red' : 'gray'}>{String(r.response)}</Badge> },
    { key: 'converted_invoice_id', header: 'Converted', cell: (r) => (r.converted_invoice_id ? <Badge tone="green">Invoiced</Badge> : '') },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
  ]
  return (
    <div>
      <PageHeader title="Proformas" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/sales/proformas/new')}>New proforma</Button>} />
      <DataTable<Row> id="proformas" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Proforma register" rowLink={(r) => `/app/sales/proformas/${r.id as string}`}
        filters={[{ key: 'response', label: 'Response', type: 'select', options: ['pending', 'accepted', 'declined', 'expired'].map((s) => ({ value: s, label: s })) }]} />
    </div>
  )
}

export function CreditNoteList() {
  const { branchId } = useSession()
  const navigate = useNavigate()
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'credit_notes', select: '*, customers(display_name), sales_invoices(doc_no)', search: ['doc_no', 'reason'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Credit note', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' },
    { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) },
    { key: 'customer', header: 'Customer', cell: (r) => (r.customers as { display_name: string } | null)?.display_name ?? '', mobile: 'subtitle' },
    { key: 'invoice', header: 'Invoice', cell: (r) => (r.sales_invoices as { doc_no: string } | null)?.doc_no ?? '' },
    { key: 'reason', header: 'Reason' },
    { key: 'is_void', header: 'Type', cell: (r) => (r.is_void ? <Badge tone="red">Void</Badge> : <Badge>Return</Badge>) },
    { key: 'grand_total', header: 'Total', align: 'right', cell: money('grand_total'), mobile: 'meta' },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
  ]
  return (
    <div>
      <PageHeader title="Credit notes and returns" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/sales/credit-notes/new')}>New credit note</Button>} />
      <DataTable<Row> id="credit-notes" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Credit notes" rowLink={(r) => `/app/sales/credit-notes/${r.id as string}`} />
    </div>
  )
}

/** Sales return / credit note from a posted invoice: restock to a bin, refund or credit the account. */
export function CreditNoteEditor() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'new'
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { app } = useSession()
  const working = useWorkingBranch()
  const [invoiceNo, setInvoiceNo] = useState('')
  const [invoiceId, setInvoiceId] = useState<string | null>(params.get('invoice'))
  const [reason, setReason] = useState('')
  const [restock, setRestock] = useState(true)
  const [refund, setRefund] = useState('')
  const [qtys, setQtys] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)

  const { data: cn, refetch } = useQuery({
    queryKey: ['credit-note', id], enabled: !isNew,
    queryFn: async () => (await supabase.from('credit_notes').select('*, credit_note_lines(*), customers(*), sales_invoices(doc_no)').eq('id', id!).single()).data,
  })
  const { data: inv } = useQuery({
    queryKey: ['cn-invoice', invoiceId], enabled: isNew && !!invoiceId,
    queryFn: async () => (await supabase.from('sales_invoices').select('*, customers(display_name), sales_invoice_lines(*, sales_invoice_line_serials(serial_no))').eq('id', invoiceId!).single()).data,
  })
  const { data: branch } = useQuery({ queryKey: ['branch', cn?.branch_id ?? working], queryFn: async () => (await supabase.from('branches').select('*').eq('id', (cn?.branch_id ?? working)!).single()).data })

  if (!isNew) {
    if (!cn) return <SkeletonRows />
    const lines = (cn.credit_note_lines as Row[]) ?? []
    return (
      <div className="space-y-4">
        <PageHeader title={`Credit note ${cn.doc_no ?? 'Draft'}`} crumbs={[{ label: 'Credit notes', to: '/app/sales/credit-notes' }, { label: cn.doc_no ?? 'Draft' }]} status={<DocumentStatusPill status={cn.status} />}
          actions={<>
            {cn.status === 'draft' && <Button loading={busy} onClick={async () => { setBusy(true); try { const r = asPosting(await rpc('post_credit_note', { p_id: cn.id })); toast.success(`Posted ${r.doc_no}`); await refetch() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) } }}>Post</Button>}
            {cn.status === 'posted' && <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => setPrintOpen(true)}>Print</Button>}
          </>} />
        <Card>
          <div className="grid gap-3 text-sm sm:grid-cols-4">
            <div><div className="label">Customer</div>{(cn.customers as Row | null)?.display_name as string}</div>
            <div><div className="label">Invoice</div>{(cn.sales_invoices as Row | null)?.doc_no as string}</div>
            <div><div className="label">Reason</div>{cn.reason}</div>
            <div><div className="label">Restock / refund</div>{cn.restock ? 'Restocked' : 'Not restocked'} · {cn.refund_method ? `Refund by ${cn.refund_method}` : 'Credited to account'}</div>
          </div>
        </Card>
        <Card title="Lines" bodyClassName="p-0">
          <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Unit (net)</th><th className="px-3 py-2 text-right">Taxable</th></tr></thead>
            <tbody>{lines.map((l) => <tr key={l.id as string} className="border-t border-border"><td className="px-3 py-2">{l.description as string}</td><td className="num px-3">{String(l.qty)}</td><td className="num px-3">{formatMoney(String(l.unit_price))}</td><td className="num px-3">{formatMoney(String(l.taxable))}</td></tr>)}</tbody></table>
          <div className="border-t border-border p-3 text-right text-sm">Tax {formatMoney(String(cn.tax_total))} · <b>Total {formatMoney(String(cn.grand_total))}</b></div>
        </Card>
        <PrintDialog open={printOpen} onClose={() => setPrintOpen(false)} docType="credit_note" branchId={cn.branch_id} doc={{
          title: 'Credit Note', docNo: cn.doc_no ?? 'DRAFT', date: cn.doc_date, extraMeta: [{ label: 'Against invoice', value: String((cn.sales_invoices as Row | null)?.doc_no ?? '') }, { label: 'Reason', value: cn.reason }],
          company: { name: app?.org?.trading_name ?? app?.org?.legal_name ?? '', tin: app?.org?.tin, logo: app?.org?.logo_light_path, phone: app?.org?.phone },
          branch: branch ? { name: branch.name, address: branch.address, phone: branch.phone } : null,
          party: { label: 'Customer', name: String((cn.customers as Row | null)?.display_name ?? ''), tin: (cn.customers as Row | null)?.tin as string },
          lines: lines.map((l) => ({ description: l.description as string, qty: String(l.qty), unitPrice: String(l.unit_price), amount: String(l.taxable) })),
          totals: { taxable: String(cn.taxable_total), taxes: ((cn.taxes as Row[]) ?? []).map((t) => ({ code: String(t.code), name: String(t.name), rate: Number(t.rate), amount: String(t.amount) })), grandTotal: String(cn.grand_total) },
          signatures: ['Authorised by', 'Customer'],
        }} />
      </div>
    )
  }

  const invLines = ((inv?.sales_invoice_lines as Row[]) ?? []).sort((a, b) => Number(a.line_no) - Number(b.line_no))
  const findInvoice = async () => {
    const { data } = await supabase.from('sales_invoices').select('id').eq('doc_no', invoiceNo.trim()).eq('status', 'posted').maybeSingle()
    if (!data) return toast.error('No posted invoice with that number')
    setInvoiceId(data.id)
  }
  const save = async () => {
    if (!inv) return
    const lines = invLines.filter((l) => Number(qtys[l.id as string] ?? 0) > 0).map((l) => ({
      invoice_line_id: l.id, qty: qtys[l.id as string],
      serials: ((l.sales_invoice_line_serials as { serial_no: string }[]) ?? []).slice(0, Number(qtys[l.id as string])).map((s) => s.serial_no),
    }))
    if (lines.length === 0) return toast.error('Enter the quantity returned on at least one line')
    if (reason.trim().length < 3) return toast.error('Give a reason for the return')
    setBusy(true)
    try {
      const saved = (await rpc('save_credit_note', { p: { branch_id: inv.branch_id, customer_id: inv.customer_id, invoice_id: inv.id, reason, restock, refund_method: refund || null, lines } as never })) as unknown as { id: string }
      await qc.invalidateQueries({ queryKey: ['dt', 'credit-notes'] })
      navigate(`/app/sales/credit-notes/${saved.id}`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-4">
      <PageHeader title="New credit note" crumbs={[{ label: 'Credit notes', to: '/app/sales/credit-notes' }, { label: 'New' }]} />
      {!inv ? (
        <Card title="Find the invoice">
          <div className="flex max-w-md items-end gap-2">
            <Input label="Invoice number" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="ACC-INV-2026-000123" />
            <Button onClick={findInvoice}>Find</Button>
          </div>
        </Card>
      ) : (
        <>
          <Card title={`Invoice ${inv.doc_no} · ${(inv.customers as Row | null)?.display_name as string}`} bodyClassName="p-0">
            <table className="w-full text-sm">
              <thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-right">Invoiced</th><th className="px-3 py-2 text-right">Net unit</th><th className="w-32 px-3 py-2 text-right">Qty returned</th></tr></thead>
              <tbody>
                {invLines.map((l) => (
                  <tr key={l.id as string} className="border-t border-border">
                    <td className="px-3 py-2">{l.description as string}</td>
                    <td className="num px-3">{String(l.qty)}</td>
                    <td className="num px-3">{formatMoney(String(Number(l.taxable) / Number(l.qty)))}</td>
                    <td className="px-3 py-1"><input aria-label="Quantity returned" className="input text-right" inputMode="decimal" value={qtys[l.id as string] ?? ''} onChange={(e) => setQtys((q) => ({ ...q, [l.id as string]: e.target.value }))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card>
            <div className="grid gap-4 sm:grid-cols-3">
              <Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="space-y-2"><Checkbox label="Restock the items into their original bins" checked={restock} onChange={setRestock} /></div>
              <Select label="Refund" value={refund} onChange={(e) => setRefund(e.target.value)} placeholder="No refund – credit the account" options={[{ value: 'cash', label: 'Refund in cash' }, { value: 'momo', label: 'Refund by MoMo' }, { value: 'bank_transfer', label: 'Refund by bank transfer' }]} />
            </div>
            <div className="mt-4 flex justify-end"><Button loading={busy} onClick={save}>Save credit note</Button></div>
          </Card>
        </>
      )}
    </div>
  )
}

export function DeliveryNotesPage() {
  return (
    <ResourcePage config={{
      key: 'delivery-notes', title: 'Delivery notes', singular: 'Delivery note', from: 'delivery_notes', select: '*, sales_invoices(doc_no, customers(display_name))',
      branchCol: 'branch_id', branchField: 'branch_id', search: ['doc_no', 'recipient_name'], defaultSort: { key: 'created_at', dir: 'desc' },
      columns: [
        { key: 'doc_no', header: 'No.', mobile: 'title' },
        { key: 'invoice', header: 'Invoice', cell: (r) => ((r.sales_invoices as Row | null)?.doc_no as string) ?? '' },
        { key: 'customer', header: 'Customer', cell: (r) => (((r.sales_invoices as Row | null)?.customers as Row | null)?.display_name as string) ?? '' },
        { key: 'delivery_address', header: 'Address' },
        { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' },
        { key: 'delivered_at', header: 'Delivered', cell: (r) => formatDate(r.delivered_at as string) },
      ],
      fields: [
        { name: 'invoice_id', label: 'Invoice', type: 'lookup', required: true, lookup: { table: 'sales_invoices', label: 'doc_no', search: ['doc_no'], base: (q) => q.eq('status', 'posted') } },
        { name: 'doc_no', label: 'Delivery note no.', type: 'text', hint: 'Leave blank to number automatically', placeholder: 'Auto' },
        { name: 'recipient_name', label: 'Recipient', type: 'text' },
        { name: 'recipient_phone', label: 'Recipient phone', type: 'phone' },
        { name: 'delivery_address', label: 'Delivery address', type: 'textarea' },
        { name: 'status', label: 'Status', type: 'select', options: ['pending', 'dispatched', 'delivered', 'cancelled'].map((s) => ({ value: s, label: s })), defaultValue: 'pending' },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      transform: (v) => ({ ...v, doc_no: v.doc_no || `DN-${Date.now().toString().slice(-8)}` }),
      editPerm: 'sales.edit', viewPerm: 'sales.view',
    }} />
  )
}

export function EmptyOrders() {
  return <EmptyState title="No orders" />
}
