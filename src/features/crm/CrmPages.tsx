import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DndContext, PointerSensor, TouchSensor, closestCorners, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CalendarClock, Phone, Plus, UserCheck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError, rpc } from '@/lib/rpc'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, formatDateTime, todayIso } from '@/lib/format'
import { displayGhPhone } from '@/lib/phone'
import { Badge, Button, Card, Drawer, EmptyState, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import { ResourceForm } from '@/features/_framework/ResourceForm'
import type { FieldSpec, Row } from '@/features/_framework/types'

const SOURCES = ['walk_in', 'referral', 'social_media', 'website', 'call', 'event', 'other'].map((s) => ({ value: s, label: s.replace('_', ' ') }))
const leadFields = (stages: { value: string; label: string }[]): FieldSpec[] => [
  { name: 'name', label: 'Contact name', type: 'text', required: true }, { name: 'company', label: 'Company', type: 'text' }, { name: 'phone', label: 'Phone', type: 'phone' }, { name: 'email', label: 'Email', type: 'email' },
  { name: 'source', label: 'Source', type: 'select', options: SOURCES }, { name: 'interest', label: 'Interested in', type: 'text', span: 2 }, { name: 'estimated_value', label: 'Estimated value', type: 'money' },
  { name: 'expected_close_date', label: 'Expected close', type: 'date' }, { name: 'next_follow_up', label: 'Next follow-up', type: 'date' }, { name: 'stage_id', label: 'Stage', type: 'select', required: true, options: stages },
  { name: 'owner_id', label: 'Owner', type: 'lookup', lookup: { table: 'profiles', label: 'full_name', search: ['full_name'] } }, { name: 'tags', label: 'Tags', type: 'tags' },
]

interface Lead { id: string; name: string; company: string | null; phone: string | null; estimated_value: number | null; next_follow_up: string | null; stage_id: string; sort_order: number; tags: string[]; customer_id: string | null; profiles?: { full_name: string } | null }

/** Kanban pipeline: drag a card between stages (server records history; won/lost need a reason for lost). */
export function PipelineBoard() {
  const { app, can } = useSession()
  const working = useWorkingBranch()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState<Row | null>(null)
  const [lostFor, setLostFor] = useState<{ lead: string; stage: string } | null>(null)
  const [reason, setReason] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }))
  const { data: stages = [] } = useQuery({ queryKey: ['crm-stages'], queryFn: async () => (await supabase.from('crm_stages').select('*').order('sort_order')).data ?? [] })
  const { data: leads = [] } = useQuery({ queryKey: ['crm-leads', working], queryFn: async () => { let q = supabase.from('crm_leads').select('id, name, company, phone, estimated_value, next_follow_up, stage_id, sort_order, tags, customer_id, profiles!crm_leads_owner_id_fkey(full_name)').order('sort_order'); if (working) q = q.eq('branch_id', working); return ((await q).data ?? []) as unknown as Lead[] } })
  const byStage = useMemo(() => Object.fromEntries(stages.map((s) => [s.id, leads.filter((l) => l.stage_id === s.id)])), [stages, leads])
  const move = async (lead: string, stage: string, sort: number, why?: string) => {
    qc.setQueryData<Lead[]>(['crm-leads', working], (ls) => (ls ?? []).map((l) => (l.id === lead ? { ...l, stage_id: stage, sort_order: sort } : l)))
    try { await rpc('move_lead', { p_lead: lead, p_stage: stage, p_sort: sort, p_reason: (why ?? null) as string }) } catch (e) { toast.error((e as Error).message) }
    await qc.invalidateQueries({ queryKey: ['crm-leads'] })
  }
  const onDragEnd = (ev: DragEndEvent) => {
    if (!ev.over || !can('crm.edit')) return
    const lead = String(ev.active.id)
    const overId = String(ev.over.id)
    const stage = stages.find((s) => s.id === overId)?.id ?? leads.find((l) => l.id === overId)?.stage_id
    if (!stage) return
    const list = byStage[stage] ?? []
    const idx = Math.max(0, list.findIndex((l) => l.id === overId))
    if (stages.find((s) => s.id === stage)?.is_lost) { setReason(''); setLostFor({ lead, stage }); return }
    void move(lead, stage, idx)
  }
  const total = (sid: string) => (byStage[sid] ?? []).reduce((a, l) => a + Number(l.estimated_value ?? 0), 0)
  return (
    <div className="space-y-3">
      <PageHeader title="Sales pipeline" actions={<><Button variant="outline" onClick={() => navigate('/app/crm/leads')}>List view</Button>{can('crm.edit') && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen({ stage_id: stages[0]?.id, source: 'walk_in', next_follow_up: todayIso() })}>New lead</Button>}</>} />
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-4">
          {stages.map((s) => (
            <Column key={s.id} id={s.id} title={s.name} color={s.color} count={(byStage[s.id] ?? []).length} total={total(s.id)}>
              <SortableContext items={(byStage[s.id] ?? []).map((l) => l.id)} strategy={verticalListSortingStrategy}>
                {(byStage[s.id] ?? []).map((l) => <LeadCard key={l.id} lead={l} onOpen={async () => { const { data } = await supabase.from('crm_leads').select('*').eq('id', l.id).single(); setOpen(data as unknown as Row) }} />)}
              </SortableContext>
            </Column>
          ))}
        </div>
      </DndContext>
      {open && <LeadDrawer lead={open} stages={stages.map((s) => ({ value: s.id, label: s.name }))} onClose={() => { setOpen(null); void qc.invalidateQueries({ queryKey: ['crm-leads'] }) }} orgId={app!.org!.id} branchId={working} />}
      <Modal open={!!lostFor} onClose={() => setLostFor(null)} title="Why was this lead lost?" size="sm" footer={<Button disabled={reason.trim().length < 3} onClick={() => { void move(lostFor!.lead, lostFor!.stage, 0, reason); setLostFor(null) }}>Mark lost</Button>}>
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Choose or type below" options={['Price too high', 'Bought from competitor', 'No budget', 'Out of stock', 'No response', 'Other'].map((r) => ({ value: r, label: r }))} />
        <Textarea label="Details" className="mt-3" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </div>
  )
}

function Column({ id, title, color, count, total, children }: { id: string; title: string; color: string | null; count: number; total: number; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <section ref={setNodeRef} className={`flex w-72 shrink-0 flex-col rounded-brand border border-border bg-muted/50 ${isOver ? 'ring-2 ring-primary' : ''}`} aria-label={title}>
      <header className="border-b border-border p-3" style={{ borderTop: `3px solid ${color ?? 'var(--color-primary)'}` }}>
        <div className="flex items-center justify-between font-semibold"><span>{title}</span><Badge>{count}</Badge></div>
        <div className="text-xs text-fg-muted">{formatMoney(total.toFixed(2))}</div>
      </header>
      <div className="flex min-h-[120px] flex-1 flex-col gap-2 p-2">{children}</div>
    </section>
  )
}

function LeadCard({ lead, onOpen }: { lead: Lead; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: lead.id })
  const overdue = lead.next_follow_up && lead.next_follow_up < todayIso()
  return (
    <article ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }} {...attributes} {...listeners}
      className="cursor-grab rounded-brand border border-border bg-white p-3 text-sm shadow-sm dark:bg-slate-900" onDoubleClick={onOpen} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <button className="block w-full text-left font-medium hover:underline" onClick={onOpen}>{lead.name}</button>
      {lead.company && <div className="text-xs text-fg-muted">{lead.company}</div>}
      <div className="mt-2 flex items-center justify-between text-xs"><span className="font-semibold">{lead.estimated_value ? formatMoney(String(lead.estimated_value)) : ''}</span>
        {lead.next_follow_up && <span className={overdue ? 'text-red-700' : 'text-fg-muted'}><CalendarClock className="mr-1 inline h-3 w-3" />{formatDate(lead.next_follow_up)}</span>}</div>
      <div className="mt-1 flex flex-wrap gap-1">{lead.customer_id && <Badge tone="green">Customer</Badge>}{lead.tags?.map((t) => <Badge key={t}>{t}</Badge>)}{lead.profiles?.full_name && <span className="ml-auto text-[10px] text-fg-muted">{lead.profiles.full_name}</span>}</div>
    </article>
  )
}

function LeadDrawer({ lead, stages, onClose, orgId, branchId }: { lead: Row; stages: { value: string; label: string }[]; onClose: () => void; orgId: string; branchId: string | null }) {
  const { can } = useSession()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [act, setAct] = useState({ kind: 'call', subject: '', body: '', due_at: '' })
  const { data: activities = [] } = useQuery({ queryKey: ['lead-acts', lead.id], enabled: !!lead.id, queryFn: async () => (await supabase.from('crm_activities').select('*').eq('lead_id', lead.id as string).order('created_at', { ascending: false })).data ?? [] })
  const save = async (v: Row) => {
    const { error } = lead.id ? await supabase.from('crm_leads').update(v as never).eq('id', lead.id as string) : await supabase.from('crm_leads').insert({ ...v, org_id: orgId, branch_id: branchId } as never)
    if (error) return toast.error(friendlyError(error))
    toast.success('Lead saved'); onClose()
  }
  return (
    <Drawer open onClose={onClose} title={lead.id ? String(lead.name) : 'New lead'} footer={can('crm.edit') && <Button type="submit" form="lead-form">Save</Button>}>
      <ResourceForm formId="lead-form" fields={leadFields(stages)} initial={lead} onSubmit={save} disabled={!can('crm.edit')} />
      {!!lead.id && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {lead.phone && <a href={`tel:${String(lead.phone)}`}><Button size="sm" variant="outline" icon={<Phone className="h-4 w-4" />}>{displayGhPhone(lead.phone as string)}</Button></a>}
            {!lead.customer_id && can('customers.edit') && <Button size="sm" icon={<UserCheck className="h-4 w-4" />} onClick={async () => { try { const id = (await rpc('convert_lead', { p_lead: lead.id as string })) as unknown as string; toast.success('Converted to a customer'); navigate(`/app/customers/${id}`) } catch (e) { toast.error((e as Error).message) } }}>Convert to customer</Button>}
            {!!lead.customer_id && <Button size="sm" variant="outline" onClick={() => navigate(`/app/sales/proformas/new?customer=${String(lead.customer_id)}`)}>New proforma</Button>}
          </div>
          <Card title="Log activity">
            <div className="grid gap-2 sm:grid-cols-2">
              <Select label="Type" value={act.kind} onChange={(e) => setAct({ ...act, kind: e.target.value })} options={['call', 'meeting', 'note', 'sms', 'task', 'email'].map((k) => ({ value: k, label: k }))} />
              <Input label="Reminder / due" type="datetime-local" value={act.due_at} onChange={(e) => setAct({ ...act, due_at: e.target.value })} />
              <Input label="Subject" className="sm:col-span-2" value={act.subject} onChange={(e) => setAct({ ...act, subject: e.target.value })} />
              <Textarea label="Notes" className="sm:col-span-2" value={act.body} onChange={(e) => setAct({ ...act, body: e.target.value })} />
            </div>
            <Button className="mt-2" size="sm" disabled={!act.subject} onClick={async () => {
              const { error } = await supabase.from('crm_activities').insert({ org_id: orgId, branch_id: branchId, lead_id: lead.id as string, kind: act.kind, subject: act.subject, body: act.body, due_at: act.due_at ? new Date(act.due_at).toISOString() : null, reminder_at: act.due_at ? new Date(act.due_at).toISOString() : null })
              if (error) return toast.error(friendlyError(error))
              setAct({ kind: 'call', subject: '', body: '', due_at: '' }); await qc.invalidateQueries({ queryKey: ['lead-acts', lead.id] })
            }}>Add</Button>
          </Card>
          <ol className="space-y-2 text-sm">{activities.map((a) => <li key={a.id} className="rounded-brand border border-border p-2"><div className="flex justify-between"><span><Badge>{a.kind.replace('_', ' ')}</Badge> <b>{a.subject}</b></span><span className="text-xs text-fg-muted">{formatDateTime(a.created_at)}</span></div>{a.body && <p className="mt-1 whitespace-pre-wrap">{a.body}</p>}{a.due_at && !a.done_at && <div className="mt-1 text-xs">Due {formatDateTime(a.due_at)} <Button size="sm" variant="ghost" onClick={async () => { await supabase.from('crm_activities').update({ done_at: new Date().toISOString() }).eq('id', a.id); await qc.invalidateQueries({ queryKey: ['lead-acts', lead.id] }) }}>Mark done</Button></div>}</li>)}
            {activities.length === 0 && <EmptyState title="No activity yet" />}</ol>
        </div>
      )}
    </Drawer>
  )
}

export function LeadsPage() {
  const stages = useQuery({ queryKey: ['crm-stages'], queryFn: async () => (await supabase.from('crm_stages').select('*').order('sort_order')).data ?? [] })
  const opts = (stages.data ?? []).map((s) => ({ value: s.id, label: s.name }))
  return (
    <ResourcePage config={{
      key: 'leads', title: 'Leads', singular: 'Lead', from: 'crm_leads', select: '*, crm_stages(name)', search: ['name', 'company', 'phone', 'interest'], branchCol: 'branch_id', branchField: 'branch_id', editPerm: 'crm.edit', viewPerm: 'crm.view', defaultSort: { key: 'next_follow_up', dir: 'asc' },
      filters: [{ key: 'stage_id', label: 'Stage', type: 'select', options: opts }, { key: 'source', label: 'Source', type: 'select', options: SOURCES }, { key: 'next_follow_up__to', label: 'Follow up by', type: 'date' }],
      columns: [
        { key: 'name', header: 'Name', mobile: 'title', sortable: true }, { key: 'company', header: 'Company', mobile: 'subtitle' }, { key: 'phone', header: 'Phone', cell: (r) => displayGhPhone(r.phone as string) },
        { key: 'stage', header: 'Stage', cell: (r) => <Badge>{String((r.crm_stages as Row | null)?.name ?? '')}</Badge> }, { key: 'source', header: 'Source', cell: (r) => String(r.source ?? '').replace('_', ' ') },
        { key: 'estimated_value', header: 'Value', align: 'right', sortable: true, cell: (r) => (r.estimated_value ? formatMoney(String(r.estimated_value)) : ''), mobile: 'meta' },
        { key: 'next_follow_up', header: 'Follow up', sortable: true, cell: (r) => <span className={(r.next_follow_up as string) < todayIso() ? 'text-red-700' : ''}>{formatDate(r.next_follow_up as string)}</span> },
      ],
      fields: leadFields(opts),
    }} />
  )
}
