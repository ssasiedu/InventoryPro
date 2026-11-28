import { useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CreditCard, FileText, Home, LifeBuoy, LogOut, MessageSquare, Receipt, ScrollText, Smartphone, Star, User } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { callEdge, rpc } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { addDaysIso, formatDate, formatDateTime, todayIso } from '@/lib/format'
import { displayGhPhone } from '@/lib/phone'
import { documentPdf } from '@/lib/docPdf'
import { downloadBlob } from '@/lib/export'
import { Badge, Button, Card, DocumentStatusPill, EmptyState, Input, Modal, Select, SkeletonRows, StatCard, Textarea, type PrintDoc } from '@/components/ui'
import { OtpLogin } from '@/features/auth/OtpLogin'
import type { Row } from '@/features/_framework/types'

const NETWORKS = [{ value: 'mtn-gh', label: 'MTN MoMo' }, { value: 'vodafone-gh', label: 'Telecel Cash' }, { value: 'tigo-gh', label: 'AirtelTigo Money' }]

export function PortalLogin() {
  const navigate = useNavigate()
  return <div className="mx-auto max-w-sm px-4 pt-16"><OtpLogin kind="customer" title="Customer portal" onDone={() => navigate('/portal')} /><p className="mt-4 text-center text-xs text-fg-muted">Use the phone number registered with us. Don’t have access? Ask your sales contact.</p></div>
}

/** Pays one invoice by MoMo prompt or Hubtel checkout. Works with a logged-in customer or the public invoice token. */
function PayInvoice({ invoiceId, token, balance, onClose }: { invoiceId?: string; token?: string; balance: number; onClose: () => void }) {
  const [amount, setAmount] = useState(balance.toFixed(2))
  const [phone, setPhone] = useState('')
  const [network, setNetwork] = useState('mtn-gh')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState<string | null>(null)
  const anonymous = !invoiceId
  const { data: tx } = useQuery({ queryKey: ['pay-status', waiting], enabled: !!waiting, refetchInterval: 4000, queryFn: async () => callEdge<{ status: string }>('hubtel-status-check', { transaction_id: waiting, token }, { anonymous }) })
  if (tx?.status === 'success') return <Modal open onClose={onClose} title="Payment received" size="sm"><p className="text-sm">Thank you – your payment has been received and your receipt will arrive by SMS.</p></Modal>
  return (
    <Modal open onClose={onClose} title="Pay invoice" size="sm" footer={!waiting && <div className="flex gap-2">
      <Button variant="outline" loading={busy} onClick={async () => { setBusy(true); try { const r = await callEdge<{ checkout_url: string }>('hubtel-checkout', { invoice_id: invoiceId, token, amount: Number(amount) }, { anonymous }); window.location.href = r.checkout_url } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) } }} icon={<CreditCard className="h-4 w-4" />}>Card / other</Button>
      <Button loading={busy} disabled={!phone} onClick={async () => { setBusy(true); try { const r = await callEdge<{ transaction_id: string }>('hubtel-receive-money', { invoice_id: invoiceId, token, amount: Number(amount), phone, network }, { anonymous }); setWaiting(r.transaction_id) } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) } }} icon={<Smartphone className="h-4 w-4" />}>Send MoMo prompt</Button></div>}>
      {waiting ? <div className="space-y-2 text-center text-sm"><Smartphone className="mx-auto h-10 w-10 animate-pulse text-primary" /><p>Approve the payment prompt on <b>{phone}</b>. This page updates automatically.</p><p className="text-xs text-fg-muted">Status: {tx?.status ?? 'pending'}</p></div> : (
        <div className="space-y-3">
          <Input label="Amount (GH₵)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} hint={`Balance due ${formatMoney(balance.toFixed(2))}`} />
          <Select label="Network" value={network} onChange={(e) => setNetwork(e.target.value)} options={NETWORKS} />
          <Input label="MoMo number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="024 123 4567" />
        </div>
      )}
    </Modal>
  )
}

export function PublicPayPage() {
  const { token } = useParams()
  const [pay, setPay] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['public-invoice', token], queryFn: async () => (await supabase.rpc('public_invoice', { p_token: token! })).data as Row | null })
  if (isLoading) return <SkeletonRows />
  if (!data) return <div className="mx-auto max-w-md p-6"><EmptyState title="Invoice not found" message="The link may be wrong or the invoice is no longer payable." /></div>
  const lines = (data.lines as Row[]) ?? []
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4">
      <h1 className="text-xl font-bold">{String(data.company)}</h1>
      <Card title={`Invoice ${String(data.doc_no)}`}>
        <p className="text-sm">For <b>{String(data.customer)}</b> · {formatDate(data.doc_date as string)} · due {formatDate(data.due_date as string)}</p>
        <ul className="my-3 divide-y divide-border text-sm">{lines.map((l, i) => <li key={i} className="flex justify-between py-1"><span>{String(l.description)} × {String(l.qty)}</span></li>)}</ul>
        <div className="flex justify-between text-sm"><span>Invoice total</span><span>{formatMoney(String(data.grand_total))}</span></div>
        <div className="mt-1 flex justify-between text-lg font-bold"><span>Balance due</span><span>{formatMoney(String(data.balance_due))}</span></div>
        {Number(data.balance_due) > 0 ? <Button className="mt-4 w-full" size="lg" onClick={() => setPay(true)}>Pay now</Button> : <Badge tone="green" className="mt-4">Paid in full – thank you</Badge>}
      </Card>
      {pay && <PayInvoice token={token} balance={Number(data.balance_due)} onClose={() => setPay(false)} />}
    </div>
  )
}

export function PortalLayout() {
  const { signOut } = useSession()
  const { data: s } = useQuery({ queryKey: ['portal-summary'], queryFn: async () => (await rpc('portal_summary', {})) as unknown as Row })
  const { data: co } = useQuery({ queryKey: ['shop-company'], queryFn: async () => (await supabase.rpc('shop_company')).data as Row | null })
  const items = [['/portal', 'Home', Home], ['/portal/invoices', 'Invoices', FileText], ['/portal/payments', 'Payments', Receipt], ['/portal/statement', 'Statement', ScrollText], ['/portal/proformas', 'Quotes', MessageSquare], ['/portal/tickets', 'Support', LifeBuoy], ['/portal/surveys', 'Surveys', Star], ['/portal/profile', 'Profile', User]] as const
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="flex items-center justify-between border-b border-border bg-white px-4 py-3 dark:bg-slate-900"><div><div className="font-semibold">{String(co?.name ?? 'Customer portal')}</div><div className="text-xs text-fg-muted">{String((s?.customer as Row | undefined)?.name ?? '')}</div></div>
        <Button variant="ghost" icon={<LogOut className="h-4 w-4" />} onClick={() => void signOut()}>Sign out</Button></header>
      <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 lg:flex-row">
        <nav className="flex gap-1 overflow-x-auto lg:w-48 lg:flex-col" aria-label="Portal">{items.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/portal'} className={({ isActive }) => `flex items-center gap-2 whitespace-nowrap rounded-brand px-3 py-2 text-sm ${isActive ? 'bg-primary text-primary-fg' : 'hover:bg-muted'}`}><Icon className="h-4 w-4" />{label}</NavLink>)}</nav>
        <main className="min-w-0 flex-1"><Outlet /></main>
      </div>
    </div>
  )
}

export function PortalHome() {
  const { data: s } = useQuery({ queryKey: ['portal-summary'], queryFn: async () => (await rpc('portal_summary', {})) as unknown as Row })
  const { data: inv = [] } = useQuery({ queryKey: ['portal-invoices'], queryFn: async () => (await rpc('portal_invoices', {})) as unknown as Row[] })
  if (!s) return <SkeletonRows />
  const open = inv.filter((i) => Number(i.balance_due) > 0)
  const c = s.customer as Row
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Akwaaba, {String(c.name)}</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Balance" value={formatMoney(String(s.balance ?? 0))} /><StatCard label="Overdue" value={formatMoney(String(s.overdue ?? 0))} tone={Number(s.overdue) > 0 ? 'danger' : 'default'} />
        <StatCard label="Available credit" value={formatMoney(String(s.available_credit ?? 0))} hint={`Limit ${formatMoney(String(s.credit_limit ?? 0))}`} /><StatCard label="Credit on account" value={formatMoney(String(s.advance_balance ?? 0))} hint={Number(s.pending_cheques) ? `${formatMoney(String(s.pending_cheques))} in cheques clearing` : undefined} />
      </div>
      <Card title="Open invoices" bodyClassName="p-0">{open.length === 0 ? <EmptyState title="You’re all paid up" /> : <InvoiceTable rows={open} />}</Card>
      <p className="text-xs text-fg-muted">Tier: {String(c.tier)} · Loyalty points: {String(c.loyalty_points ?? 0)}. Cheques show on your statement once they clear.</p>
    </div>
  )
}

function InvoiceTable({ rows }: { rows: Row[] }) {
  return <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Invoice</th><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Due</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-right">Balance</th></tr></thead>
    <tbody>{rows.map((i) => <tr key={String(i.invoice_id)} className="border-t border-border"><td className="px-3 py-2"><Link className="text-primary" to={`/portal/invoices/${String(i.invoice_id)}`}>{String(i.doc_no)}</Link><div className="text-xs text-fg-muted">{String(i.branch ?? '')}</div></td><td className="px-3">{formatDate(i.doc_date as string)}</td>
      <td className={`px-3 ${Number(i.days_overdue) > 0 ? 'text-red-700' : ''}`}>{formatDate(i.due_date as string)}</td><td className="num px-3">{formatMoney(String(i.grand_total))}</td><td className="num px-3 font-semibold">{formatMoney(String(i.balance_due))}</td></tr>)}</tbody></table>
}

export function PortalInvoices() {
  const { data = [], isLoading } = useQuery({ queryKey: ['portal-invoices'], queryFn: async () => (await rpc('portal_invoices', {})) as unknown as Row[] })
  const [filter, setFilter] = useState<'all' | 'open'>('open')
  if (isLoading) return <SkeletonRows />
  const rows = filter === 'open' ? data.filter((i) => Number(i.balance_due) > 0) : data
  return <Card title="Invoices" actions={<Select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as 'open')} options={[{ value: 'open', label: 'Unpaid' }, { value: 'all', label: 'All' }]} />} bodyClassName="p-0">{rows.length === 0 ? <EmptyState title="No invoices" /> : <InvoiceTable rows={rows} />}</Card>
}

export function PortalInvoiceDetail() {
  const { id } = useParams()
  const [pay, setPay] = useState(false)
  const qc = useQueryClient()
  const { data: inv } = useQuery({ queryKey: ['portal-inv', id], queryFn: async () => (await supabase.from('sales_invoices').select('*, sales_invoice_lines(*), sales_invoice_taxes(*)').eq('id', id!).single()).data })
  const { data: bal = [] } = useQuery({ queryKey: ['portal-invoices'], queryFn: async () => (await rpc('portal_invoices', {})) as unknown as Row[] })
  const { data: co } = useQuery({ queryKey: ['shop-company'], queryFn: async () => (await supabase.rpc('shop_company')).data as Row | null })
  if (!inv) return <SkeletonRows />
  const balance = Number(bal.find((b) => b.invoice_id === inv.id)?.balance_due ?? 0)
  const lines = (inv.sales_invoice_lines as Row[]) ?? []
  const taxes = (inv.sales_invoice_taxes as Row[]) ?? []
  const doc: PrintDoc = { title: 'Tax Invoice', docNo: inv.doc_no ?? '', date: inv.doc_date, dueDate: inv.due_date, company: { name: String(co?.name ?? ''), phone: (co?.phone as string) ?? null },
    lines: lines.sort((a, b) => Number(a.line_no) - Number(b.line_no)).map((l) => ({ description: String(l.description), qty: String(l.qty), unitPrice: String(l.unit_price), amount: String(l.taxable ?? l.net_amount ?? 0) })),
    totals: { subtotal: String(inv.subtotal), discount: String(inv.invoice_discount), taxable: String(inv.taxable_total), taxes: taxes.map((t) => ({ code: String(t.code), name: String(t.name), rate: Number(t.rate), amount: String(t.amount) })), grandTotal: String(inv.grand_total), balance: balance.toFixed(2) } }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">Invoice {inv.doc_no}</h1><div className="flex gap-2"><Button variant="outline" onClick={async () => downloadBlob(await documentPdf(doc, true), `${inv.doc_no}.pdf`)}>Download PDF</Button>{balance > 0 && <Button onClick={() => setPay(true)}>Pay {formatMoney(balance.toFixed(2))}</Button>}</div></div>
      <Card bodyClassName="p-0"><table className="w-full text-sm"><tbody>{doc.lines!.map((l, i) => <tr key={i} className="border-t border-border"><td className="px-3 py-2">{l.description}</td><td className="num px-3">{String(l.qty)}</td><td className="num px-3">{formatMoney(String(l.unitPrice))}</td><td className="num px-3">{formatMoney(String(l.amount))}</td></tr>)}</tbody></table>
        <div className="space-y-1 border-t border-border p-3 text-right text-sm">{taxes.map((t) => <div key={String(t.code)}>{String(t.name)} {(Number(t.rate) * 100).toFixed(1)}%: {formatMoney(String(t.amount))}</div>)}<div className="text-lg font-bold">Total {formatMoney(String(inv.grand_total))}</div><div>Balance due {formatMoney(balance.toFixed(2))}</div></div></Card>
      {pay && <PayInvoice invoiceId={inv.id} balance={balance} onClose={() => { setPay(false); void qc.invalidateQueries({ queryKey: ['portal-invoices'] }) }} />}
    </div>
  )
}

export function PortalPayments() {
  const { data = [], isLoading } = useQuery({ queryKey: ['portal-receipts'], queryFn: async () => (await supabase.from('receipts').select('id, doc_no, doc_date, method, amount, reference, receipt_type').eq('status', 'posted').order('doc_date', { ascending: false })).data ?? [] })
  const { data: cheques = [] } = useQuery({ queryKey: ['portal-cheques'], queryFn: async () => (await supabase.from('cheques').select('id, cheque_no, drawer_bank, amount, status, clearing_due_on').in('status', ['received', 'deposited', 'bounced']).order('created_at', { ascending: false })).data ?? [] })
  if (isLoading) return <SkeletonRows />
  return (
    <div className="space-y-4">
      <Card title="Payments received" bodyClassName="p-0">{data.length === 0 ? <EmptyState title="No payments yet" /> : <table className="w-full text-sm"><tbody>{data.map((r) => <tr key={r.id} className="border-t border-border"><td className="px-3 py-2">{r.doc_no}</td><td className="px-3">{formatDate(r.doc_date)}</td><td className="px-3">{r.method.replace('_', ' ')}{r.receipt_type === 'advance' ? ' (advance)' : ''}</td><td className="num px-3 font-medium">{formatMoney(String(r.amount))}</td></tr>)}</tbody></table>}</Card>
      {cheques.length > 0 && <Card title="Cheques"><ul className="text-sm">{cheques.map((c) => <li key={c.id} className="flex justify-between py-1"><span>{c.cheque_no} · {c.drawer_bank} · {formatMoney(String(c.amount))}</span><span><DocumentStatusPill status={c.status} /> {c.status !== 'bounced' && `clears around ${formatDate(c.clearing_due_on)}`}</span></li>)}</ul></Card>}
    </div>
  )
}

export function PortalStatement() {
  const [from, setFrom] = useState(addDaysIso(todayIso(), -90))
  const [to, setTo] = useState(todayIso())
  const [detailed, setDetailed] = useState(false)
  const { data = [], isLoading } = useQuery({ queryKey: ['portal-stmt', from, to, detailed], queryFn: async () => (await rpc(detailed ? 'portal_statement_detailed' : 'portal_statement', { p_from: from, p_to: to })) as unknown as Row[] })
  const { data: co } = useQuery({ queryKey: ['shop-company'], queryFn: async () => (await supabase.rpc('shop_company')).data as Row | null })
  const pdf = async () => {
    const doc: PrintDoc = { title: detailed ? 'Detailed Statement' : 'Statement of Account', docNo: `${formatDate(from)} – ${formatDate(to)}`, date: todayIso(), company: { name: String(co?.name ?? '') },
      lines: detailed ? data.map((r) => ({ description: `${String(r.doc_no)} due ${formatDate(r.due_date as string)}`, amount: String(r.balance_due) })) : data.map((r) => ({ description: `${formatDate(r.line_date as string)} ${String(r.doc_no ?? '')} ${String(r.description ?? '')}`, qty: r.debit ? `Dr ${String(r.debit)}` : `Cr ${String(r.credit)}`, amount: String(r.balance) })),
      totals: { grandTotal: String(detailed ? data.reduce((a, r) => a + Number(r.balance_due), 0).toFixed(2) : data[data.length - 1]?.balance ?? 0) } }
    downloadBlob(await documentPdf(doc, false), 'statement.pdf')
  }
  return (
    <Card title="Statement" actions={<div className="flex flex-wrap gap-2"><Input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} /><Select aria-label="Type" value={detailed ? 'd' : 's'} onChange={(e) => setDetailed(e.target.value === 'd')} options={[{ value: 's', label: 'Running balance' }, { value: 'd', label: 'By invoice' }]} /><Button variant="outline" onClick={() => void pdf()}>PDF</Button></div>} bodyClassName="p-0">
      {isLoading ? <SkeletonRows /> : data.length === 0 ? <EmptyState title="Nothing in this period" /> : detailed ? (
        <table className="w-full text-sm"><tbody>{data.map((r) => <tr key={String(r.invoice_id)} className="border-t border-border align-top"><td className="px-3 py-2">{String(r.doc_no)}<div className="text-xs text-fg-muted">{formatDate(r.doc_date as string)} · due {formatDate(r.due_date as string)}</div></td><td className="px-3 text-xs">{((r.allocations as Row[]) ?? []).map((a, i) => <div key={i}>{formatDate(a.date as string)} {String(a.type)} {formatMoney(String(a.amount))}</div>)}</td><td className="num px-3">{formatMoney(String(r.grand_total))}</td><td className="num px-3 font-semibold">{formatMoney(String(r.balance_due))}</td></tr>)}</tbody></table>
      ) : (
        <table className="w-full text-sm"><tbody>{data.map((r, i) => <tr key={i} className="border-t border-border"><td className="px-3 py-2">{formatDate(r.line_date as string)}</td><td className="px-3">{String(r.doc_no ?? '')} {String(r.description ?? '')}</td><td className="num px-3">{r.debit ? formatMoney(String(r.debit)) : ''}</td><td className="num px-3">{r.credit ? formatMoney(String(r.credit)) : ''}</td><td className="num px-3 font-medium">{formatMoney(String(r.balance))}</td></tr>)}</tbody></table>
      )}
    </Card>
  )
}

export function PortalProformas() {
  const qc = useQueryClient()
  const { data = [], isLoading } = useQuery({ queryKey: ['portal-proformas'], queryFn: async () => (await supabase.from('proformas').select('id, doc_no, doc_date, valid_until, grand_total, status, response, converted_invoice_id').order('doc_date', { ascending: false })).data ?? [] })
  const respond = async (id: string, response: 'accepted' | 'declined') => { try { await rpc('set_proforma_response', { p_id: id, p_response: response }); toast.success(response === 'accepted' ? 'Thank you – we will prepare your invoice' : 'Quotation declined'); await qc.invalidateQueries({ queryKey: ['portal-proformas'] }) } catch (e) { toast.error((e as Error).message) } }
  if (isLoading) return <SkeletonRows />
  return <Card title="Quotations (proforma invoices)" bodyClassName="p-0">{data.length === 0 ? <EmptyState title="No quotations" /> : <table className="w-full text-sm"><tbody>{data.map((p) => {
    const open = !p.converted_invoice_id && (!p.response || p.response === 'pending') && p.valid_until >= todayIso() && p.status !== 'cancelled'
    return <tr key={p.id} className="border-t border-border"><td className="px-3 py-2">{p.doc_no}</td><td className="px-3">{formatDate(p.doc_date)}</td><td className="px-3">valid to {formatDate(p.valid_until)}</td><td className="num px-3">{formatMoney(String(p.grand_total))}</td>
      <td className="px-3">{open ? <span className="flex gap-1"><Button size="sm" onClick={() => void respond(p.id, 'accepted')}>Accept</Button><Button size="sm" variant="ghost" onClick={() => void respond(p.id, 'declined')}>Decline</Button></span> : <DocumentStatusPill status={p.converted_invoice_id ? 'converted' : (p.response ?? p.status)} />}</td></tr>
  })}</tbody></table>}</Card>
}

export function PortalTickets() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ category: 'product_issue', subject: '', description: '', serial_no: '' })
  const { data = [] } = useQuery({ queryKey: ['portal-tickets'], queryFn: async () => (await supabase.from('tickets').select('id, doc_no, subject, status, created_at').order('created_at', { ascending: false })).data ?? [] })
  return (
    <Card title="Support" actions={<Button onClick={() => setOpen(true)}>New request</Button>} bodyClassName="p-0">
      {data.length === 0 ? <EmptyState title="No requests" message="Raise a request about billing, a delivery, a product or a warranty." /> : <ul className="divide-y divide-border text-sm">{data.map((t) => <li key={t.id}><Link className="flex justify-between px-4 py-3 hover:bg-muted" to={`/portal/tickets/${t.id}`}><span>{t.doc_no} · {t.subject}</span><DocumentStatusPill status={t.status} /></Link></li>)}</ul>}
      <Modal open={open} onClose={() => setOpen(false)} title="New support request" footer={<Button disabled={!f.subject || !f.description} onClick={async () => { try { const t = (await rpc('create_ticket', { p: { ...f, source: 'portal' } as never })) as unknown as Row; setOpen(false); navigate(`/portal/tickets/${String(t.id)}`) } catch (e) { toast.error((e as Error).message) } }}>Submit</Button>}>
        <div className="space-y-3"><Select label="About" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={[['billing', 'Billing'], ['delivery', 'Delivery'], ['product_issue', 'Product problem'], ['warranty', 'Warranty'], ['other', 'Other']].map(([v, l]) => ({ value: v, label: l }))} />
          <Input label="Subject" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />{f.category === 'warranty' && <Input label="Serial number" value={f.serial_no} onChange={(e) => setF({ ...f, serial_no: e.target.value })} />}
          <Textarea label="Tell us what happened" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
      </Modal>
    </Card>
  )
}

export function PortalTicketDetail() {
  const { id } = useParams()
  const qc = useQueryClient()
  const [body, setBody] = useState('')
  const [rating, setRating] = useState(0)
  const { data: t } = useQuery({ queryKey: ['portal-ticket', id], queryFn: async () => (await supabase.from('tickets').select('*').eq('id', id!).single()).data })
  const { data: msgs = [] } = useQuery({ queryKey: ['portal-ticket-msgs', id], queryFn: async () => (await supabase.from('ticket_messages').select('id, body, created_at, author_customer').eq('ticket_id', id!).eq('is_internal', false).order('created_at')).data ?? [] })
  if (!t) return <SkeletonRows />
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">{t.doc_no} · {t.subject}</h1><DocumentStatusPill status={t.status} />
      <Card><p className="whitespace-pre-wrap text-sm">{t.description}</p></Card>
      {msgs.map((m) => <div key={m.id} className={`rounded-brand border p-3 text-sm ${m.author_customer ? 'ml-8 border-primary/30 bg-primary/5' : 'mr-8 border-border bg-white dark:bg-slate-900'}`}><div className="mb-1 text-xs text-fg-muted">{m.author_customer ? 'You' : 'Support'} · {formatDateTime(m.created_at)}</div><p className="whitespace-pre-wrap">{m.body}</p></div>)}
      {!['resolved', 'closed'].includes(t.status) ? <Card><Textarea aria-label="Reply" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a reply" /><Button className="mt-2" disabled={!body.trim()} onClick={async () => { try { await rpc('reply_ticket', { p_ticket: t.id, p_body: body }); setBody(''); await qc.invalidateQueries({ queryKey: ['portal-ticket-msgs', id] }) } catch (e) { toast.error((e as Error).message) } }}>Send</Button></Card>
        : !t.rating && <Card title="How did we do?"><div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} stars`} onClick={() => setRating(n)} className="text-2xl">{n <= rating ? '★' : '☆'}</button>)}</div>
          <Button className="mt-2" disabled={!rating} onClick={async () => { try { await rpc('rate_ticket', { p_ticket: t.id, p_rating: rating, p_comment: '' }); toast.success('Thank you for the feedback'); await qc.invalidateQueries({ queryKey: ['portal-ticket', id] }) } catch (e) { toast.error((e as Error).message) } }}>Submit rating</Button></Card>}
    </div>
  )
}

export function PortalSurveys() {
  const { data = [] } = useQuery({ queryKey: ['portal-surveys'], queryFn: async () => (await supabase.from('survey_invitations').select('id, token, sent_at, responded_at, expires_at').is('responded_at', null).order('sent_at', { ascending: false })).data ?? [] })
  return <Card title="Surveys">{data.length === 0 ? <EmptyState title="No surveys waiting" /> : <ul className="text-sm">{data.map((s) => <li key={s.id} className="flex justify-between py-2"><span>Survey sent {formatDate(s.sent_at)}</span><Link to={`/s/${s.token}`}><Button size="sm">Answer</Button></Link></li>)}</ul>}</Card>
}

export function PortalProfile() {
  const { data: c } = useQuery({ queryKey: ['portal-me'], queryFn: async () => (await supabase.from('customers').select('display_name, phone, phone2, email, address, digital_address, delivery_address, sms_opt_in').single()).data })
  const { data: pending = [] } = useQuery({ queryKey: ['portal-changes'], queryFn: async () => (await supabase.from('profile_change_requests').select('*').eq('status', 'pending')).data ?? [] })
  const [f, setF] = useState<Row>({})
  const qc = useQueryClient()
  if (!c) return <SkeletonRows />
  const val = (k: string) => String(f[k] ?? (c as Record<string, unknown>)[k] ?? '')
  return (
    <Card title="My details" actions={<Button disabled={!Object.keys(f).length} onClick={async () => { try { await rpc('request_profile_change', { p_changes: f as never }); setF({}); toast.success('Sent – we’ll confirm the change shortly'); await qc.invalidateQueries({ queryKey: ['portal-changes'] }) } catch (e) { toast.error((e as Error).message) } }}>Request change</Button>}>
      <p className="mb-3 text-sm text-fg-muted">Changes are checked by our team before they take effect. Credit limits and prices cannot be changed here.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Name" disabled value={c.display_name ?? ''} />
        {(['phone', 'phone2', 'email', 'address', 'digital_address', 'delivery_address'] as const).map((k) => <Input key={k} label={k.replace('_', ' ').replace(/^./, (x) => x.toUpperCase())} value={val(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}
      </div>
      {pending.length > 0 && <p className="mt-3 text-sm">You have {pending.length} change request(s) waiting for review.</p>}
      <p className="mt-3 text-xs text-fg-muted">To stop marketing SMS, reply STOP to any of our messages. Current number: {displayGhPhone(c.phone)}</p>
    </Card>
  )
}

export function PublicSurveyPage() {
  const { token } = useParams()
  const [nps, setNps] = useState<number | null>(null)
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const [comment, setComment] = useState('')
  const [done, setDone] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['survey', token], queryFn: async () => (await supabase.rpc('survey_by_token', { p_token: token! })).data as Row | null })
  const qs = useMemo(() => ((data?.questions as Row[]) ?? []), [data])
  if (isLoading) return <SkeletonRows />
  if (!data || data.responded) return <div className="mx-auto max-w-md p-6"><EmptyState title="This survey link is no longer active" /></div>
  if (done) return <div className="mx-auto max-w-md p-6"><EmptyState title="Thank you!" message="Your answers help us serve you better." /></div>
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4">
      <h1 className="text-xl font-bold">{String(data.company ?? '')}</h1><p className="text-sm">{String((data.survey as Row | undefined)?.intro ?? '')}</p>
      <Card title="How likely are you to recommend us to a friend or colleague?"><div className="grid grid-cols-11 gap-1">{Array.from({ length: 11 }, (_, n) => <button key={n} aria-label={String(n)} onClick={() => setNps(n)} className={`h-10 rounded border text-sm ${nps === n ? 'border-primary bg-primary text-primary-fg' : 'border-border'}`}>{n}</button>)}</div><div className="mt-1 flex justify-between text-xs text-fg-muted"><span>Not likely</span><span>Very likely</span></div></Card>
      {qs.map((q) => <Card key={String(q.id)} title={String(q.question)}>
        {q.kind === 'scale_5' && <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} stars`} className="text-2xl" onClick={() => setAnswers({ ...answers, [String(q.id)]: n })}>{n <= Number(answers[String(q.id)] ?? 0) ? '★' : '☆'}</button>)}</div>}
        {q.kind === 'yes_no' && <div className="flex gap-2">{['Yes', 'No'].map((v) => <Button key={v} variant={answers[String(q.id)] === v ? 'primary' : 'outline'} onClick={() => setAnswers({ ...answers, [String(q.id)]: v })}>{v}</Button>)}</div>}
        {q.kind === 'text' && <Textarea aria-label={String(q.question)} value={String(answers[String(q.id)] ?? '')} onChange={(e) => setAnswers({ ...answers, [String(q.id)]: e.target.value })} />}
        {q.kind === 'choice' && <Select aria-label={String(q.question)} value={String(answers[String(q.id)] ?? '')} onChange={(e) => setAnswers({ ...answers, [String(q.id)]: e.target.value })} options={((q.options as string[]) ?? []).map((o) => ({ value: o, label: o }))} />}
      </Card>)}
      <Textarea label="Anything else?" value={comment} onChange={(e) => setComment(e.target.value)} />
      <Button size="lg" className="w-full" disabled={nps === null} onClick={async () => { const { error } = await supabase.rpc('submit_survey', { p_token: token!, p_nps: nps!, p_answers: answers as never, p_comment: comment }); if (error) return toast.error(error.message); setDone(true) }}>Submit</Button>
    </div>
  )
}
