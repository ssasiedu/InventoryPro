import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, Plus, Send } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { searchTable, tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { useRealtime } from '@/hooks/useRealtime'
import { formatDateTime } from '@/lib/format'
import { displayGhPhone } from '@/lib/phone'
import { Badge, Button, Card, Checkbox, Combobox, DataTable, DefinitionList, DocumentStatusPill, Input, Modal, PageHeader, Select, SkeletonRows, Textarea, type Column } from '@/components/ui'
import type { Row } from '@/features/_framework/types'
import { AttachmentsPanel } from '@/features/_framework/Panels'

const CATS = ['billing', 'delivery', 'product_issue', 'warranty', 'other'].map((c) => ({ value: c, label: c.replace('_', ' ') }))
const PRIOS = ['low', 'normal', 'high', 'urgent'].map((p) => ({ value: p, label: p }))
const STATUSES = ['open', 'in_progress', 'awaiting_customer', 'resolved', 'closed'].map((s) => ({ value: s, label: s.replace('_', ' ') }))
const slaBadge = (due: string | null, done: string | null) => {
  if (!due) return null
  if (done) return <Badge tone={done <= due ? 'green' : 'red'}>{done <= due ? 'Met' : 'Missed'}</Badge>
  const mins = (new Date(due).getTime() - Date.now()) / 60000
  return <Badge tone={mins < 0 ? 'red' : mins < 120 ? 'amber' : 'gray'}>{mins < 0 ? 'Overdue' : `${Math.floor(mins / 60)}h ${Math.round(mins % 60)}m left`}</Badge>
}

export function TicketsPage() {
  const { branchId, can } = useSession()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'tickets', select: '*, customers(display_name), profiles!tickets_assignee_id_fkey(full_name)', search: ['doc_no', 'subject', 'serial_no'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  useRealtime('tickets', undefined, () => void qc.invalidateQueries({ queryKey: ['dt', 'tickets'] }))
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Ticket', mobile: 'meta' }, { key: 'subject', header: 'Subject', mobile: 'title' }, { key: 'customer', header: 'Customer', cell: (r) => String((r.customers as Row | null)?.display_name ?? ''), mobile: 'subtitle' },
    { key: 'category', header: 'Category', cell: (r) => String(r.category).replace('_', ' ') }, { key: 'priority', header: 'Priority', cell: (r) => <Badge tone={r.priority === 'urgent' ? 'red' : r.priority === 'high' ? 'amber' : 'gray'}>{String(r.priority)}</Badge> },
    { key: 'assignee', header: 'Assigned', cell: (r) => String((r.profiles as Row | null)?.full_name ?? '—') }, { key: 'sla', header: 'SLA', cell: (r) => slaBadge(r.resolution_due as string, (r.resolved_at as string) ?? null) },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
  ]
  return (
    <div>
      <PageHeader title="Support tickets" actions={can('tickets.edit') && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>New ticket</Button>} />
      <DataTable<Row> id="tickets" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Tickets" rowLink={(r) => `/app/tickets/${r.id as string}`}
        filters={[{ key: 'status', label: 'Status', type: 'select', options: STATUSES }, { key: 'priority', label: 'Priority', type: 'select', options: PRIOS }, { key: 'category', label: 'Category', type: 'select', options: CATS }]} />
      {open && <NewTicket onClose={() => { setOpen(false); void qc.invalidateQueries({ queryKey: ['dt', 'tickets'] }) }} />}
    </div>
  )
}

function NewTicket({ onClose }: { onClose: () => void }) {
  const working = useWorkingBranch()
  const [customer, setCustomer] = useState<string | null>(null)
  const [f, setF] = useState({ category: 'product_issue', priority: 'normal', subject: '', description: '', serial_no: '' })
  return (
    <Modal open onClose={onClose} title="New ticket" footer={<Button disabled={!customer || !f.subject || !f.description} onClick={async () => { try { await rpc('create_ticket', { p: { ...f, customer_id: customer, branch_id: working, source: 'staff' } as never }); toast.success('Ticket created – the customer is SMSed the reference'); onClose() } catch (e) { toast.error((e as Error).message) } }}>Create</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Combobox label="Customer" value={customer} onChange={setCustomer} queryKey="ticket-customers" search={async (q) => (await searchTable('customers', ['display_name', 'phone', 'code'], q, 'id, display_name, phone', 20)).map((c) => ({ value: String(c.id), label: String(c.display_name), sublabel: displayGhPhone(c.phone as string) }))} /></div>
        <Select label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={CATS} /><Select label="Priority" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} options={PRIOS} />
        <Input label="Subject" className="sm:col-span-2" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /><Input label="Serial number (warranty)" value={f.serial_no} onChange={(e) => setF({ ...f, serial_no: e.target.value })} />
        <Textarea label="Description" className="sm:col-span-2" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </div>
    </Modal>
  )
}

export function TicketDetail() {
  const { id } = useParams()
  const { can } = useSession()
  const qc = useQueryClient()
  const [body, setBody] = useState('')
  const [internal, setInternal] = useState(false)
  const { data: t } = useQuery({ queryKey: ['ticket', id], queryFn: async () => (await supabase.from('tickets').select('*, customers(display_name, phone), sales_invoices(doc_no)').eq('id', id!).single()).data })
  const { data: msgs = [] } = useQuery({ queryKey: ['ticket-msgs', id], queryFn: async () => (await supabase.from('ticket_messages').select('*, profiles!ticket_messages_author_user_fkey(full_name)').eq('ticket_id', id!).order('created_at')).data ?? [] })
  const { data: staff = [] } = useQuery({ queryKey: ['staff-opts'], queryFn: async () => (await supabase.from('profiles').select('id, full_name').eq('is_active', true).order('full_name')).data ?? [] })
  useRealtime('ticket_messages', `ticket_id=eq.${id}`, () => void qc.invalidateQueries({ queryKey: ['ticket-msgs', id] }))
  if (!t) return <SkeletonRows />
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['ticket', id] }); void qc.invalidateQueries({ queryKey: ['ticket-msgs', id] }) }
  return (
    <div className="space-y-4">
      <PageHeader title={`${t.doc_no ?? ''} · ${t.subject}`} crumbs={[{ label: 'Tickets', to: '/app/tickets' }, { label: t.doc_no ?? '' }]} status={<><DocumentStatusPill status={t.status} /><Badge>{t.priority}</Badge></>}
        actions={can('tickets.respond') && <div className="flex flex-wrap gap-2">
          <Select aria-label="Assign to" value={t.assignee_id ?? ''} placeholder="Unassigned" options={staff.map((s) => ({ value: s.id, label: s.full_name }))} onChange={async (e) => { await supabase.from('tickets').update({ assignee_id: e.target.value || null }).eq('id', t.id); refresh() }} />
          <Select aria-label="Status" value={t.status} options={STATUSES} onChange={async (e) => { try { await rpc('set_ticket_status', { p_ticket: t.id, p_status: e.target.value as 'open' }); toast.success('Status updated'); refresh() } catch (err) { toast.error((err as Error).message) } }} />
        </div>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <Card><p className="whitespace-pre-wrap text-sm">{t.description}</p></Card>
          {msgs.map((m) => (
            <div key={m.id} className={`rounded-brand border p-3 text-sm ${m.is_internal ? 'border-amber-300 bg-amber-50 dark:bg-amber-950' : m.author_customer ? 'border-border bg-white dark:bg-slate-900' : 'border-primary/30 bg-primary/5'}`}>
              <div className="mb-1 flex justify-between text-xs text-fg-muted"><span>{m.author_customer ? String((t.customers as Row | null)?.display_name ?? 'Customer') : String((m.profiles as Row | null)?.full_name ?? 'Staff')}{m.is_internal && <><Lock className="ml-1 inline h-3 w-3" /> internal note</>}</span><span>{formatDateTime(m.created_at)}</span></div>
              <p className="whitespace-pre-wrap">{m.body}</p>
            </div>
          ))}
          {can('tickets.respond') && !['closed'].includes(t.status) && (
            <Card>
              <Textarea aria-label="Reply" placeholder="Write a reply…" value={body} onChange={(e) => setBody(e.target.value)} />
              <div className="mt-2 flex items-center justify-between"><Checkbox label="Internal note (customer will not see it)" checked={internal} onChange={setInternal} />
                <Button icon={<Send className="h-4 w-4" />} disabled={!body.trim()} onClick={async () => { try { await rpc('reply_ticket', { p_ticket: t.id, p_body: body, p_internal: internal }); setBody(''); refresh() } catch (e) { toast.error((e as Error).message) } }}>{internal ? 'Add note' : 'Send reply'}</Button></div>
            </Card>
          )}
        </div>
        <Card title="Details"><DefinitionList columns={1} items={[
          { label: 'Customer', value: <Link className="text-primary" to={`/app/customers/${t.customer_id}`}>{String((t.customers as Row | null)?.display_name ?? '')}</Link> },
          { label: 'Phone', value: displayGhPhone((t.customers as Row | null)?.phone as string) }, { label: 'Category', value: t.category.replace('_', ' ') }, { label: 'Source', value: t.source },
          { label: 'Invoice', value: t.invoice_id ? <Link className="text-primary" to={`/app/sales/invoices/${t.invoice_id}`}>{String((t.sales_invoices as Row | null)?.doc_no ?? '')}</Link> : null }, { label: 'Serial', value: t.serial_no },
          { label: 'First response', value: <>{formatDateTime(t.first_response_at ?? t.first_response_due)} {slaBadge(t.first_response_due, t.first_response_at)}</> },
          { label: 'Resolution', value: <>{formatDateTime(t.resolved_at ?? t.resolution_due)} {slaBadge(t.resolution_due, t.resolved_at)}</> },
          { label: 'Escalated', value: formatDateTime(t.escalated_at) }, { label: 'Customer rating', value: t.rating ? `${'★'.repeat(t.rating)}${'☆'.repeat(5 - t.rating)} ${t.rating_comment ?? ''}` : null },
        ]} /></Card>
      </div>
      <AttachmentsPanel entityType="ticket" entityId={t.id} branchId={t.branch_id} />
    </div>
  )
}
