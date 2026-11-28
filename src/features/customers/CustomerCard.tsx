import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FilePlus2, FileText, Mail, Pencil, Printer, ReceiptText, Send, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { addDaysIso, formatDate, formatDateTime, todayIso } from '@/lib/format'
import { displayGhPhone } from '@/lib/phone'
import { Badge, Button, Card, DataTable, DefinitionList, DocumentStatusPill, EmptyState, Input, Modal, PageHeader, PrintDialog, SkeletonRows, StatCard, Tabs, type Column, type PrintDoc } from '@/components/ui'
import { DirectSmsButton } from '@/features/sms/DirectSms'
import { AttachmentsPanel, AuditPanel } from '@/features/_framework/Panels'
import type { Row } from '@/features/_framework/types'
import type { Tables } from '@/types/database'

/** Customer card: balance tiles, quick actions and tabs (invoices, payments, cheques, statement, tickets, SMS, surveys, CRM, files, audit). */
export function CustomerCard() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { can, app, branchId } = useSession()
  const qc = useQueryClient()
  const [tab, setTab] = useState('invoices')
  const [stmt, setStmt] = useState<{ from: string; to: string; detailed: boolean } | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const { data: c } = useQuery({ queryKey: ['customer', id], queryFn: async () => (await supabase.from('customers').select('*, price_tiers(name, code), payment_terms(name), customer_contacts(*)').eq('id', id!).single()).data })
  const { data: bal } = useQuery({ queryKey: ['customer-bal', id], queryFn: async () => (await supabase.from('v_customer_balances').select('*').eq('customer_id', id!).maybeSingle()).data })
  if (!c) return <SkeletonRows />
  const contacts = (c.customer_contacts as Row[]) ?? []
  return (
    <div className="space-y-4">
      <PageHeader title={c.display_name} crumbs={[{ label: 'Customers', to: '/app/customers' }, { label: c.display_name ?? '' }]}
        subtitle={`${c.code} · ${c.customer_type === 'business' ? 'Business' : 'Individual'} · ${displayGhPhone(c.phone)}`}
        status={<><Badge tone="teal">{(c.price_tiers as Row | null)?.name as string}</Badge>{c.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}{c.is_tax_exempt && <Badge tone="amber">Tax exempt</Badge>}{c.is_walk_in && <Badge>Walk-in</Badge>}</>}
        actions={<>
          {c.phone && <DirectSmsButton phone={c.phone} relatedType="customer" relatedId={c.id} branchId={branchId} defaultMessage={`Dear ${c.display_name}, `} />}
          {can('sales.edit') && <Button variant="outline" icon={<FilePlus2 className="h-4 w-4" />} onClick={() => navigate(`/app/sales/proformas/new?customer=${c.id}`)}>New proforma</Button>}
          {can('sales.edit') && <Button variant="outline" icon={<FileText className="h-4 w-4" />} onClick={() => navigate(`/app/sales/invoices/new?customer=${c.id}`)}>New invoice</Button>}
          {can('payments.edit') && <Button icon={<ReceiptText className="h-4 w-4" />} onClick={() => navigate(`/app/payments/receipts/new?customer=${c.id}`)}>Receive payment</Button>}
          <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => setStmt({ from: addDaysIso(todayIso(), -90), to: todayIso(), detailed: false })}>Statement</Button>
          <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => setStmt({ from: addDaysIso(todayIso(), -90), to: todayIso(), detailed: true })}>Detailed statement</Button>
          {can('customers.edit') && <Button variant="outline" icon={<UserPlus className="h-4 w-4" />} onClick={() => setInviteOpen(true)}>Invite to portal</Button>}
          {can('customers.edit') && <Button variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => navigate(`/app/customers/${c.id}/edit`)}>Edit</Button>}
        </>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Current balance" value={formatMoney(String(bal?.balance ?? 0))} />
        <StatCard label="Overdue" value={formatMoney(String(bal?.overdue ?? 0))} tone={Number(bal?.overdue) > 0 ? 'danger' : 'default'} />
        <StatCard label="Available credit" value={formatMoney(String(bal?.available_credit ?? 0))} hint={`Limit ${formatMoney(String(c.credit_limit))}`} />
        <StatCard label="Advance / credit on account" value={formatMoney(String(Number(bal?.advance_balance ?? 0) + Number(bal?.unallocated_credit ?? 0)))} />
        <StatCard label="Pending cheques" value={formatMoney(String(bal?.pending_cheques ?? 0))} tone={Number(bal?.pending_cheques) > 0 ? 'warn' : 'default'} hint={c.bounced_cheque_count ? `${c.bounced_cheque_count} bounced` : undefined} />
      </div>

      <Card>
        <DefinitionList columns={4} items={[
          { label: 'Payment terms', value: (c.payment_terms as Row | null)?.name as string },
          { label: 'Credit control', value: c.credit_mode === 'block' ? 'Block over limit' : 'Warn and approve' },
          { label: 'TIN', value: c.tin },
          { label: 'Email', value: c.email ? <a className="text-primary" href={`mailto:${c.email}`}><Mail className="mr-1 inline h-3 w-3" />{c.email}</a> : null },
          { label: 'Address', value: [c.address, c.digital_address].filter(Boolean).join(' · ') },
          { label: 'Exemption', value: c.is_tax_exempt ? `${c.exemption_cert_no} (expires ${formatDate(c.exemption_expiry)})` : 'Taxable' },
          { label: 'Tags', value: c.tags.length ? c.tags.map((t) => <Badge key={t} className="mr-1">{t}</Badge>) : null },
          { label: 'Loyalty points', value: String(c.loyalty_points) },
        ]} />
        {contacts.length > 0 && (
          <div className="mt-4">
            <div className="label">Contacts</div>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {contacts.map((p) => <li key={p.id as string} className="rounded-brand border border-border p-2 text-sm"><b>{p.name as string}</b> {p.role ? `· ${String(p.role)}` : ''}<div className="text-fg-muted">{displayGhPhone(p.phone as string)} {p.portal_enabled ? <Badge tone="green">portal</Badge> : null}</div></li>)}
            </ul>
          </div>
        )}
      </Card>

      <Tabs active={tab} onChange={setTab} tabs={[
        { id: 'invoices', label: 'Invoices' }, { id: 'payments', label: 'Payments' }, { id: 'cheques', label: 'Cheques' }, { id: 'statement', label: 'Statement' },
        { id: 'tickets', label: 'Tickets' }, { id: 'sms', label: 'SMS history' }, { id: 'surveys', label: 'Survey responses' }, { id: 'crm', label: 'CRM activity' },
        { id: 'files', label: 'Attachments' }, { id: 'audit', label: 'Audit log' },
      ]} />
      {tab === 'invoices' && <SubList id={`cust-inv-${c.id}`} from="v_invoice_register" base={(q) => q.eq('customer_id', c.id)} link={(r) => `/app/sales/invoices/${r.id as string}`} cols={[
        { key: 'doc_no', header: 'Invoice', mobile: 'title' }, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'due_date', header: 'Due', cell: (r) => formatDate(r.due_date as string) },
        { key: 'grand_total', header: 'Total', align: 'right', cell: (r) => formatMoney(String(r.grand_total)) }, { key: 'balance_due', header: 'Balance', align: 'right', cell: (r) => formatMoney(String(r.balance_due)), mobile: 'meta' },
        { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> }]} />}
      {tab === 'payments' && <SubList id={`cust-rct-${c.id}`} from="receipts" base={(q) => q.eq('customer_id', c.id).eq('status', 'posted')} link={(r) => `/app/payments/receipts/${r.id as string}`} cols={[
        { key: 'doc_no', header: 'Receipt', mobile: 'title' }, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) }, { key: 'receipt_type', header: 'Type' }, { key: 'method', header: 'Method' },
        { key: 'reference', header: 'Reference' }, { key: 'amount', header: 'Amount', align: 'right', cell: (r) => formatMoney(String(r.amount)), mobile: 'meta' }]} />}
      {tab === 'cheques' && <SubList id={`cust-chq-${c.id}`} from="cheques" base={(q) => q.eq('customer_id', c.id)} link={(r) => `/app/cheques/${r.id as string}`} cols={[
        { key: 'cheque_no', header: 'Cheque', mobile: 'title' }, { key: 'drawer_bank', header: 'Bank' }, { key: 'cheque_date', header: 'Cheque date', cell: (r) => formatDate(r.cheque_date as string) },
        { key: 'amount', header: 'Amount', align: 'right', cell: (r) => formatMoney(String(r.amount)), mobile: 'meta' }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> }]} />}
      {tab === 'statement' && <StatementTab customerId={c.id} />}
      {tab === 'tickets' && <SubList id={`cust-tkt-${c.id}`} from="tickets" base={(q) => q.eq('customer_id', c.id)} link={(r) => `/app/tickets/${r.id as string}`} cols={[
        { key: 'doc_no', header: 'Ticket', mobile: 'title' }, { key: 'subject', header: 'Subject' }, { key: 'category', header: 'Category' }, { key: 'priority', header: 'Priority' },
        { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' }]} />}
      {tab === 'sms' && <SubList id={`cust-sms-${c.id}`} from="sms_log" base={(q) => q.eq('customer_id', c.id)} cols={[
        { key: 'sent_at', header: 'Sent', cell: (r) => formatDateTime(r.sent_at as string) }, { key: 'event', header: 'Event' }, { key: 'message', header: 'Message', mobile: 'title' },
        { key: 'segments', header: 'Seg.', align: 'right' }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' }]} />}
      {tab === 'surveys' && <SubList id={`cust-srv-${c.id}`} from="survey_responses" base={(q) => q.eq('customer_id', c.id)} cols={[
        { key: 'created_at', header: 'Date', cell: (r) => formatDate(r.created_at as string) }, { key: 'nps', header: 'NPS', align: 'right', mobile: 'meta' }, { key: 'comment', header: 'Comment', mobile: 'title' }]} />}
      {tab === 'crm' && <SubList id={`cust-crm-${c.id}`} from="crm_activities" base={(q) => q.eq('customer_id', c.id)} cols={[
        { key: 'created_at', header: 'Date', cell: (r) => formatDateTime(r.created_at as string) }, { key: 'kind', header: 'Type' }, { key: 'subject', header: 'Subject', mobile: 'title' }, { key: 'body', header: 'Notes' }]} />}
      {tab === 'files' && <AttachmentsPanel entityType="customer" entityId={c.id} branchId={null} />}
      {tab === 'audit' && <AuditPanel table="customers" recordId={c.id} />}

      {stmt && <StatementPrint customerId={c.id} customerName={c.display_name ?? ''} range={stmt} onClose={() => setStmt(null)} org={app?.org ?? null} />}
      <PortalInvite open={inviteOpen} onClose={() => setInviteOpen(false)} customerId={c.id} contacts={contacts} phone={c.phone} onDone={() => void qc.invalidateQueries({ queryKey: ['customer', id] })} />
    </div>
  )
}

function SubList({ id, from, base, cols, link }: { id: string; from: string; base: (q: ReturnType<typeof supabase.from>) => unknown; cols: Column<Row>[]; link?: (r: Row) => string }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fetcher = useMemo(() => tableFetcher<Row>({ from, base: base as (q: any) => any, defaultSort: { key: 'created_at', dir: 'desc' } }), [from, base])
  return <DataTable<Row> id={id} columns={cols} fetcher={fetcher} rowLink={link} exportName={id} pageSize={15} />
}

function StatementTab({ customerId }: { customerId: string }) {
  const [from, setFrom] = useState(addDaysIso(todayIso(), -90))
  const [to, setTo] = useState(todayIso())
  const { data = [] } = useQuery({ queryKey: ['stmt', customerId, from, to], queryFn: async () => (await rpc('rpt_customer_statement', { p_customer: customerId, p_from: from, p_to: to })) as unknown as Row[] })
  return (
    <Card actions={<div className="flex gap-2"><Input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} /></div>} bodyClassName="p-0">
      {data.length === 0 ? <EmptyState title="No movements" /> : <StatementTable rows={data} />}
    </Card>
  )
}

function StatementTable({ rows }: { rows: Row[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Document</th><th className="px-3 py-2 text-left">Details</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th><th className="px-3 py-2 text-right">Balance</th></tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={i} className="border-t border-border"><td className="px-3 py-1.5">{formatDate(r.line_date as string)}</td><td className="px-3">{(r.doc_no as string) ?? ''}</td><td className="px-3">{r.description as string}</td>
          <td className="num px-3">{r.debit ? formatMoney(String(r.debit)) : ''}</td><td className="num px-3">{r.credit ? formatMoney(String(r.credit)) : ''}</td><td className="num px-3 font-medium">{formatMoney(String(r.balance))}</td></tr>
      ))}</tbody>
    </table>
  )
}

function StatementPrint({ customerId, customerName, range, onClose, org }: { customerId: string; customerName: string; range: { from: string; to: string; detailed: boolean }; onClose: () => void; org: Tables<'organizations'> | null }) {
  const { data: rows } = useQuery({
    queryKey: ['stmt-print', customerId, range],
    queryFn: async () => (await rpc(range.detailed ? 'rpt_customer_statement_detailed' : 'rpt_customer_statement', { p_customer: customerId, p_from: range.from, p_to: range.to })) as unknown as Row[],
  })
  if (!rows) return null
  const doc: PrintDoc = {
    title: range.detailed ? 'Detailed Statement' : 'Statement of Account', docNo: `${formatDate(range.from)} – ${formatDate(range.to)}`, date: todayIso(),
    company: { name: org?.trading_name ?? org?.legal_name ?? '', tin: org?.tin, logo: org?.logo_light_path, phone: org?.phone, bank: org?.bank_details, momo: org?.momo_details },
    party: { label: 'Customer', name: customerName },
    lines: range.detailed
      ? rows.map((r) => ({ description: `${String(r.doc_no)} · ${formatDate(r.doc_date as string)} · due ${formatDate(r.due_date as string)}`, qty: null, amount: String(r.balance_due),
          note: ((r.allocations as Row[]) ?? []).map((a) => `${formatDate(a.date as string)} ${String(a.type)} ${String(a.doc_no ?? '')} ${formatMoney(String(a.amount))}`).join(' · ') + ` | invoiced ${formatMoney(String(r.grand_total))}` }))
      : rows.map((r) => ({ description: `${formatDate(r.line_date as string)} ${String(r.doc_no ?? '')} ${String(r.description)}`, qty: r.debit ? `Dr ${String(r.debit)}` : r.credit ? `Cr ${String(r.credit)}` : '', amount: String(r.balance) })),
    totals: { grandTotal: String(range.detailed ? rows.reduce((a, r) => a + Number(r.balance_due), 0).toFixed(2) : rows[rows.length - 1]?.balance ?? 0) },
    footer: 'TOTAL = balance due. Pending cheques are not included until they clear.',
  }
  return <PrintDialog open onClose={onClose} doc={doc} docType="statement" branchId={null} />
}

function PortalInvite({ open, onClose, customerId, contacts, phone, onDone }: { open: boolean; onClose: () => void; customerId: string; contacts: Row[]; phone: string | null; onDone: () => void }) {
  const { app } = useSession()
  const [newPhone, setNewPhone] = useState('')
  const [newName, setNewName] = useState('')
  const enable = async (contactId: string) => {
    await supabase.from('customer_contacts').update({ portal_enabled: true }).eq('id', contactId)
    onDone()
  }
  return (
    <Modal open={open} onClose={onClose} title="Invite to the customer portal" size="sm">
      <p className="mb-3 text-sm">Each phone signs in with a one-time SMS code at <b>{window.location.origin}/portal</b>. The customer’s main number{phone ? ` (${displayGhPhone(phone)})` : ''} already has access.</p>
      <ul className="mb-4 space-y-2 text-sm">
        {contacts.map((p) => (
          <li key={p.id as string} className="flex items-center justify-between gap-2"><span>{p.name as string} · {displayGhPhone(p.phone as string)}</span>
            {p.portal_enabled ? <Badge tone="green">enabled</Badge> : <Button size="sm" onClick={() => void enable(p.id as string)}>Enable</Button>}</li>
        ))}
      </ul>
      <div className="grid gap-2">
        <Input label="Add a contact" placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <Input aria-label="Contact phone" placeholder="Phone" type="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
        <Button icon={<Send className="h-4 w-4" />} onClick={async () => {
          const { error } = await supabase.from('customer_contacts').insert({ org_id: app!.org!.id, customer_id: customerId, name: newName, phone: newPhone, portal_enabled: true })
          if (error) return toast.error(error.message)
          await rpc('send_direct_sms', { p_phone: newPhone, p_message: `You can now view your invoices and pay online at ${window.location.origin}/portal – sign in with this number.`, p_related_type: 'customer', p_related_id: customerId })
          toast.success('Contact added and invited by SMS')
          setNewName(''); setNewPhone(''); onDone()
        }}>Add and send invite</Button>
      </div>
      <Link to="/portal" className="mt-3 block text-center text-xs text-primary">Open the portal</Link>
    </Modal>
  )
}
