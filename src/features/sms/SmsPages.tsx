import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Rocket, Send } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, formatDateTime } from '@/lib/format'
import { displayGhPhone } from '@/lib/phone'
import { renderTemplate, smsSegments } from '@/lib/sms'
import { Badge, Button, Card, Checkbox, DataTable, DocumentStatusPill, Drawer, EmptyState, Input, Modal, PageHeader, Select, StatCard, Tabs, Textarea, type Column } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

function SegmentCounter({ text }: { text: string }) {
  const s = smsSegments(renderTemplate(text, { customer: 'Akosua Mensah', company: 'Adom Trading', amount: '1,250.00', doc_no: 'ACC-INV-2026-000123', link: 'https://example.com/p/abc123' }))
  return <div className={`text-xs ${s.segments > 2 ? 'text-amber-700' : 'text-fg-muted'}`}>{s.length} characters · {s.encoding} · {s.segments} SMS segment{s.segments === 1 ? '' : 's'} (sample values)</div>
}

export function SmsLogPage() {
  const { branchId } = useSession()
  const [tab, setTab] = useState('log')
  const logFetch = useMemo(() => tableFetcher<Row>({ from: 'sms_log', search: ['recipient', 'message', 'event'], branchCol: 'branch_id', branchId, defaultSort: { key: 'sent_at', dir: 'desc' } }), [branchId])
  const queueFetch = useMemo(() => tableFetcher<Row>({ from: 'sms_queue', search: ['to_phone', 'message', 'event'], branchCol: 'branch_id', branchId, base: (q) => q.in('status', ['queued', 'sending', 'failed']), defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const { data: stats } = useQuery({ queryKey: ['sms-stats', branchId], queryFn: async () => {
    const since = new Date(Date.now() - 30 * 86400000).toISOString()
    let q = supabase.from('sms_log').select('status, segments, cost').gte('sent_at', since)
    if (branchId) q = q.eq('branch_id', branchId)
    const rows = (await q).data ?? []
    return { sent: rows.length, segments: rows.reduce((a, r) => a + Number(r.segments), 0), cost: rows.reduce((a, r) => a + Number(r.cost ?? 0), 0), failed: rows.filter((r) => ['failed', 'dead'].includes(r.status)).length }
  } })
  const logCols: Column<Row>[] = [
    { key: 'sent_at', header: 'Sent', sortable: true, cell: (r) => formatDateTime(r.sent_at as string) }, { key: 'recipient', header: 'To', cell: (r) => displayGhPhone(r.recipient as string), mobile: 'subtitle' },
    { key: 'event', header: 'Event', cell: (r) => <Badge>{String(r.event).replace(/_/g, ' ')}</Badge> }, { key: 'message', header: 'Message', mobile: 'title', cell: (r) => <span className="line-clamp-2">{r.message as string}</span> },
    { key: 'segments', header: 'Seg.', align: 'right' }, { key: 'cost', header: 'Cost', align: 'right', cell: (r) => formatMoney(String(r.cost ?? 0)) }, { key: 'provider', header: 'Provider', hiddenByDefault: true },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' }, { key: 'error', header: 'Error', hiddenByDefault: true },
  ]
  const queueCols: Column<Row>[] = [
    { key: 'created_at', header: 'Queued', cell: (r) => formatDateTime(r.created_at as string) }, { key: 'to_phone', header: 'To', cell: (r) => displayGhPhone(r.to_phone as string), mobile: 'subtitle' },
    { key: 'event', header: 'Event' }, { key: 'message', header: 'Message', mobile: 'title', cell: (r) => <span className="line-clamp-2">{r.message as string}</span> }, { key: 'attempts', header: 'Attempts', align: 'right' },
    { key: 'next_attempt_at', header: 'Next try', cell: (r) => formatDateTime(r.next_attempt_at as string) }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' }, { key: 'error', header: 'Last error' },
  ]
  return (
    <div className="space-y-4">
      <PageHeader title="SMS" subtitle="Every SMS goes through the queue and is retried with back-off. Marketing messages respect opt-outs and quiet hours." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Sent (30 days)" value={String(stats?.sent ?? 0)} /><StatCard label="Segments" value={String(stats?.segments ?? 0)} /><StatCard label="Cost" value={formatMoney((stats?.cost ?? 0).toFixed(2))} /><StatCard label="Failed" value={String(stats?.failed ?? 0)} tone={stats?.failed ? 'warn' : 'default'} /></div>
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'log', label: 'Sent log' }, { id: 'queue', label: 'Queue' }]} />
      {tab === 'log' ? <DataTable<Row> id="sms-log" columns={logCols} fetcher={logFetch} queryKey={[branchId]} exportName="SMS log" filters={[{ key: 'status', label: 'Status', type: 'select', options: ['sent', 'delivered', 'failed', 'dead', 'skipped'].map((s) => ({ value: s, label: s })) }, { key: 'sent_at__from', label: 'From', type: 'date' }]} />
        : <DataTable<Row> id="sms-queue" columns={queueCols} fetcher={queueFetch} queryKey={[branchId]} exportName="SMS queue" />}
    </div>
  )
}

interface Segment { branch_ids: string[]; tier_codes: string[]; tags: string[]; balance_min?: string; balance_max?: string; birthday_month?: string; last_purchase_before?: string; last_purchase_after?: string }

export function CampaignsPage() {
  const { app, can, branchId } = useSession()
  const qc = useQueryClient()
  const [edit, setEdit] = useState<Row | null>(null)
  const [preview, setPreview] = useState<Row | null>(null)
  const { data: campaigns = [] } = useQuery({ queryKey: ['campaigns'], queryFn: async () => (await supabase.from('sms_campaigns').select('*').order('created_at', { ascending: false })).data ?? [] })
  const { data: branches = [] } = useQuery({ queryKey: ['branches-opts'], queryFn: async () => (await supabase.from('branches').select('id, code, name').order('code')).data ?? [] })
  const { data: tiers = [] } = useQuery({ queryKey: ['tiers'], queryFn: async () => (await supabase.from('price_tiers').select('*').order('sort_order')).data ?? [] })
  const seg = ((edit?.segment as Segment | undefined) ?? { branch_ids: [], tier_codes: [], tags: [] })
  const setSeg = (patch: Partial<Segment>) => setEdit((e) => (e ? { ...e, segment: { ...seg, ...patch } } : e))
  const clean = (s: Segment) => Object.fromEntries(Object.entries(s).filter(([, v]) => (Array.isArray(v) ? v.length : v !== '' && v !== undefined)))
  const save = async (): Promise<string | null> => {
    const row = { name: edit!.name, body: edit!.body, segment: clean(seg), scheduled_at: edit!.scheduled_at ? new Date(String(edit!.scheduled_at)).toISOString() : null, branch_id: branchId, org_id: app!.org!.id }
    const res = edit!.id ? await supabase.from('sms_campaigns').update(row as never).eq('id', edit!.id as string).select('id').single() : await supabase.from('sms_campaigns').insert(row as never).select('id').single()
    if (res.error) { toast.error(friendlyError(res.error)); return null }
    await qc.invalidateQueries({ queryKey: ['campaigns'] })
    return res.data.id
  }
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  return (
    <div className="space-y-4">
      <PageHeader title="SMS campaigns" subtitle="Only customers who accept SMS and have not opted out (reply STOP) are included."
        actions={can('sms.campaigns') && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ name: '', body: 'Dear {{customer}}, ', segment: { branch_ids: [], tier_codes: [], tags: [] } })}>New campaign</Button>} />
      <Card bodyClassName="p-0">
        {campaigns.length === 0 ? <EmptyState title="No campaigns yet" /> : (
          <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Campaign</th><th className="px-3 py-2 text-left">Scheduled</th><th className="px-3 py-2 text-right">Recipients</th><th className="px-3 py-2 text-right">Sent</th><th className="px-3 py-2 text-right">Delivered</th><th className="px-3 py-2 text-right">Failed</th><th className="px-3 py-2 text-right">Est. cost</th><th className="px-3 py-2 text-left">Status</th></tr></thead>
            <tbody>{campaigns.map((c) => <tr key={c.id} className="cursor-pointer border-t border-border hover:bg-muted" onClick={() => setEdit({ ...(c as unknown as Row), scheduled_at: c.scheduled_at ? c.scheduled_at.slice(0, 16) : '' })}>
              <td className="px-3 py-2 font-medium">{c.name}<div className="line-clamp-1 text-xs text-fg-muted">{c.body}</div></td><td className="px-3">{formatDateTime(c.scheduled_at)}</td><td className="num px-3">{c.recipients_count}</td><td className="num px-3">{c.sent_count}</td><td className="num px-3">{c.delivered_count}</td><td className="num px-3">{c.failed_count}</td><td className="num px-3">{formatMoney(String(c.estimated_cost ?? 0))}</td><td className="px-3"><DocumentStatusPill status={c.status} /></td></tr>)}</tbody></table>
        )}
      </Card>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? String(edit.name) : 'New campaign'} width="max-w-2xl"
        footer={can('sms.campaigns') && (!edit?.status || ['draft', 'scheduled'].includes(String(edit.status))) && <div className="flex gap-2">
          <Button variant="outline" onClick={async () => { const id = await save(); if (id) { const p = (await rpc('preview_campaign', { p_segment: clean(seg) as never, p_body: String(edit!.body) })) as unknown as Row; setPreview(p); setEdit((e) => (e ? { ...e, id } : e)) } }}>Save and preview</Button>
          <Button icon={<Rocket className="h-4 w-4" />} onClick={async () => { const id = await save(); if (!id) return; try { const r = (await rpc('launch_campaign', { p_id: id })) as unknown as Row; toast.success(r.status === 'scheduled' ? `Scheduled for ${formatDateTime(String(r.at))} · ${String(r.recipients)} recipients` : `Queued ${String(r.queued ?? r.recipients ?? '')} messages`); setEdit(null); await qc.invalidateQueries({ queryKey: ['campaigns'] }) } catch (e) { toast.error((e as Error).message) } }}>{edit?.scheduled_at ? 'Schedule' : 'Send now'}</Button>
        </div>}>
        {edit && <div className="space-y-4">
          <Input label="Campaign name" value={String(edit.name ?? '')} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <div><Textarea label="Message" rows={4} value={String(edit.body ?? '')} onChange={(e) => setEdit({ ...edit, body: e.target.value })} hint="Variables: {{customer}}, {{company}}. An opt-out line is added automatically." /><SegmentCounter text={String(edit.body ?? '')} /></div>
          <Input label="Send at (blank = now)" type="datetime-local" value={String(edit.scheduled_at ?? '')} onChange={(e) => setEdit({ ...edit, scheduled_at: e.target.value })} />
          <Card title="Who receives it">
            <div className="space-y-3 text-sm">
              <div><div className="label">Home branch</div><div className="flex flex-wrap gap-3">{branches.map((b) => <Checkbox key={b.id} label={b.name} checked={seg.branch_ids.includes(b.id)} onChange={() => setSeg({ branch_ids: toggle(seg.branch_ids, b.id) })} />)}</div></div>
              <div><div className="label">Price tier</div><div className="flex flex-wrap gap-3">{tiers.map((t) => <Checkbox key={t.id} label={t.name} checked={seg.tier_codes.includes(t.code)} onChange={() => setSeg({ tier_codes: toggle(seg.tier_codes, t.code) })} />)}</div></div>
              <Input label="Tags (comma-separated)" value={seg.tags.join(', ')} onChange={(e) => setSeg({ tags: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
              <div className="grid grid-cols-2 gap-3"><Input label="Balance at least" inputMode="decimal" value={seg.balance_min ?? ''} onChange={(e) => setSeg({ balance_min: e.target.value })} /><Input label="Balance at most" inputMode="decimal" value={seg.balance_max ?? ''} onChange={(e) => setSeg({ balance_max: e.target.value })} />
                <Input label="Last purchase before" type="date" value={seg.last_purchase_before ?? ''} onChange={(e) => setSeg({ last_purchase_before: e.target.value })} /><Input label="Last purchase on/after" type="date" value={seg.last_purchase_after ?? ''} onChange={(e) => setSeg({ last_purchase_after: e.target.value })} />
                <Select label="Birthday month" value={seg.birthday_month ?? ''} onChange={(e) => setSeg({ birthday_month: e.target.value })} placeholder="Any" options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: new Date(2000, i, 1).toLocaleString(undefined, { month: 'long' }) }))} /></div>
            </div>
          </Card>
          {preview && <Card title="Preview"><div className="grid grid-cols-3 gap-3"><StatCard label="Recipients" value={String(preview.recipients)} /><StatCard label="Segments" value={String(preview.total_segments)} /><StatCard label="Estimated cost" value={formatMoney(String(preview.estimated_cost))} /></div></Card>}
        </div>}
      </Drawer>
    </div>
  )
}

export function TemplatesPage() {
  const { can } = useSession()
  const qc = useQueryClient()
  const [edit, setEdit] = useState<Row | null>(null)
  const [testPhone, setTestPhone] = useState('')
  const { data = [] } = useQuery({ queryKey: ['sms-templates'], queryFn: async () => (await supabase.from('sms_templates').select('*').order('event')).data ?? [] })
  const vars = (body: string) => [...new Set([...body.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))]
  return (
    <div className="space-y-4">
      <PageHeader title="SMS templates" subtitle="One template per event. Branch-specific versions override the company template." />
      <Card bodyClassName="p-0">
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Event</th><th className="px-3 py-2 text-left">Message</th><th className="px-3 py-2 text-left">Type</th><th className="px-3 py-2 text-left">Active</th></tr></thead>
          <tbody>{data.map((t) => <tr key={t.id} className="cursor-pointer border-t border-border hover:bg-muted" onClick={() => setEdit(t as unknown as Row)}><td className="px-3 py-2 font-medium">{t.name}<div className="text-xs text-fg-muted">{t.event}{t.branch_id ? ' · branch override' : ''}</div></td><td className="px-3"><span className="line-clamp-2">{t.body}</span></td><td className="px-3">{t.is_marketing ? <Badge tone="purple">Marketing</Badge> : <Badge>Transactional</Badge>}</td><td className="px-3">{t.is_active ? 'Yes' : 'No'}</td></tr>)}</tbody></table>
      </Card>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={String(edit?.name ?? '')} footer={can('sms.templates') && <Button onClick={async () => { const { error } = await supabase.from('sms_templates').update({ body: edit!.body as string, is_active: Boolean(edit!.is_active), name: edit!.name as string }).eq('id', edit!.id as string); if (error) return toast.error(friendlyError(error)); toast.success('Template saved'); setEdit(null); await qc.invalidateQueries({ queryKey: ['sms-templates'] }) }}>Save</Button>}>
        {edit && <div className="space-y-3">
          <Input label="Name" value={String(edit.name)} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <Textarea label="Message" rows={6} value={String(edit.body)} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /><SegmentCounter text={String(edit.body)} />
          <p className="text-xs text-fg-muted">Variables used: {vars(String(edit.body)).map((v) => <code key={v} className="mr-1 rounded bg-muted px-1">{`{{${v}}}`}</code>)}</p>
          <Checkbox label="Active" checked={Boolean(edit.is_active)} onChange={(v) => setEdit({ ...edit, is_active: v })} />
          {can('sms.send') && <div className="flex items-end gap-2"><Input label="Send a test to" type="tel" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} /><Button variant="outline" icon={<Send className="h-4 w-4" />} disabled={!testPhone} onClick={async () => { try { await rpc('send_direct_sms', { p_phone: testPhone, p_message: renderTemplate(String(edit.body), { customer: 'Test Customer', company: 'Your company', amount: '100.00', doc_no: 'TEST-0001' }), p_related_type: 'sms_template', p_related_id: edit.id as string }); toast.success('Test queued') } catch (e) { toast.error((e as Error).message) } }}>Send test</Button></div>}
        </div>}
      </Drawer>
    </div>
  )
}

export function SurveysPage() {
  const { app, can } = useSession()
  const qc = useQueryClient()
  const [sel, setSel] = useState<string>('')
  const [sendOpen, setSendOpen] = useState(false)
  const [newQ, setNewQ] = useState({ question: '', kind: 'scale_5' })
  const [tagFilter, setTagFilter] = useState('')
  const { data: surveys = [] } = useQuery({ queryKey: ['surveys'], queryFn: async () => (await supabase.from('surveys').select('*, survey_questions(*)').order('created_at')).data ?? [] })
  const s = surveys.find((x) => x.id === sel) ?? surveys[0]
  const { data: responses = [] } = useQuery({ queryKey: ['survey-responses', s?.id], enabled: !!s, queryFn: async () => (await supabase.from('survey_responses').select('*, customers(display_name)').eq('survey_id', s!.id).order('created_at', { ascending: false }).limit(200)).data ?? [] })
  const qs = (((s?.survey_questions as Row[]) ?? []).sort((a, b) => Number(a.sort_order) - Number(b.sort_order)))
  const promoters = responses.filter((r) => r.nps >= 9).length, detractors = responses.filter((r) => r.nps <= 6).length
  const nps = responses.length ? Math.round(((promoters - detractors) / responses.length) * 100) : null
  return (
    <div className="space-y-4">
      <PageHeader title="Customer surveys" subtitle="NPS question plus up to five more. Customers answer from an SMS link – no login." actions={<div className="flex gap-2">{surveys.length > 1 && <Select aria-label="Survey" value={s?.id ?? ''} onChange={(e) => setSel(e.target.value)} options={surveys.map((x) => ({ value: x.id, label: x.name }))} />}{can('sms.campaigns') && s && <Button icon={<Send className="h-4 w-4" />} onClick={() => setSendOpen(true)}>Send survey</Button>}</div>} />
      {!s ? <EmptyState title="No surveys" /> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Responses" value={String(responses.length)} /><StatCard label="NPS" value={nps === null ? '—' : String(nps)} tone={nps !== null && nps < 0 ? 'danger' : 'default'} /><StatCard label="Promoters (9–10)" value={String(promoters)} /><StatCard label="Detractors (0–6)" value={String(detractors)} /></div>
        <Card title="Questions">
          <ol className="list-decimal space-y-1 pl-5 text-sm"><li>How likely are you to recommend us to a friend? (0–10)</li>{qs.map((q) => <li key={q.id as string}>{q.question as string} <Badge>{String(q.kind).replace('_', ' ')}</Badge>{can('sms.campaigns') && <Button size="sm" variant="ghost" onClick={async () => { await supabase.from('survey_questions').delete().eq('id', q.id as string); await qc.invalidateQueries({ queryKey: ['surveys'] }) }}>Remove</Button>}</li>)}</ol>
          {can('sms.campaigns') && qs.length < 5 && <div className="mt-3 flex flex-wrap items-end gap-2"><Input label="Add question" value={newQ.question} onChange={(e) => setNewQ({ ...newQ, question: e.target.value })} /><Select label="Answer type" value={newQ.kind} onChange={(e) => setNewQ({ ...newQ, kind: e.target.value })} options={[{ value: 'scale_5', label: '1–5 stars' }, { value: 'yes_no', label: 'Yes / No' }, { value: 'text', label: 'Text' }]} />
            <Button disabled={!newQ.question} onClick={async () => { const { error } = await supabase.from('survey_questions').insert({ org_id: app!.org!.id, survey_id: s.id, question: newQ.question, kind: newQ.kind, sort_order: qs.length + 1 }); if (error) return toast.error(friendlyError(error)); setNewQ({ question: '', kind: 'scale_5' }); await qc.invalidateQueries({ queryKey: ['surveys'] }) }}>Add</Button></div>}
        </Card>
        <Card title="Responses" bodyClassName="p-0">{responses.length === 0 ? <EmptyState title="No responses yet" /> : <table className="w-full text-sm"><tbody>{responses.map((r) => <tr key={r.id} className="border-t border-border"><td className="px-3 py-2">{formatDate(r.created_at)}</td><td className="px-3">{String((r.customers as Row | null)?.display_name ?? '')}</td><td className="px-3"><Badge tone={r.nps >= 9 ? 'green' : r.nps <= 6 ? 'red' : 'amber'}>{r.nps}</Badge></td><td className="px-3">{r.comment}</td></tr>)}</tbody></table>}</Card>
      </>}
      <Modal open={sendOpen} onClose={() => setSendOpen(false)} title="Send survey" size="sm" footer={<Button onClick={async () => {
        let q = supabase.from('customers').select('id').eq('is_active', true).eq('sms_opt_in', true).eq('is_walk_in', false).not('phone', 'is', null)
        if (tagFilter) q = q.contains('tags', [tagFilter])
        const ids = ((await q.limit(5000)).data ?? []).map((c) => c.id)
        try { const n = (await rpc('send_survey', { p_survey: s!.id, p_customers: ids })) as unknown as number; toast.success(`${n} invitation(s) sent`); setSendOpen(false) } catch (e) { toast.error((e as Error).message) }
      }}>Send</Button>}>
        <p className="mb-3 text-sm">Sends a one-time survey link by SMS to customers who accept SMS. Customers surveyed in the last 30 days are skipped.</p>
        <Input label="Only customers with tag (optional)" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} />
      </Modal>
    </div>
  )
}
