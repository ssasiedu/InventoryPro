import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { DOC_LINKS } from '@/lib/docLinks'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDateTime } from '@/lib/format'
import { Badge, Button, Card, DocumentStatusPill, EmptyState, PageHeader, Tabs, Textarea } from '@/components/ui'


/** Generic approval inbox: rule, threshold, approve/reject with comment, full log. */
export function ApprovalsPage() {
  const { id } = useParams()
  const { app } = useSession()
  const qc = useQueryClient()
  const [tab, setTab] = useState('pending')
  const [comment, setComment] = useState<Record<string, string>>({})
  const { data = [] } = useQuery({
    queryKey: ['approvals', tab],
    queryFn: async () => {
      let q = supabase.from('approvals').select('*').order('requested_at', { ascending: false }).limit(100)
      if (tab === 'pending') q = q.eq('status', 'pending')
      if (tab === 'mine') q = q.eq('requested_by', app?.profile?.id ?? '')
      return (await q).data ?? []
    },
  })
  const { data: people = [] } = useQuery({ queryKey: ['profiles-mini'], queryFn: async () => (await supabase.from('profiles').select('id, full_name')).data ?? [] })
  const nameOf = (uid: string | null) => people.find((p) => p.id === uid)?.full_name ?? '—'
  const decide = async (aid: string, approve: boolean) => {
    try {
      await rpc('decide_approval', { p_id: aid, p_approve: approve, p_comment: comment[aid] ?? '' })
      toast.success(approve ? 'Approved – the requester can now post' : 'Rejected')
      await qc.invalidateQueries({ queryKey: ['approvals'] })
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const rows = id ? data.filter((a) => a.id === id).concat(data.filter((a) => a.id !== id)) : data
  return (
    <div>
      <PageHeader title="Approvals" subtitle="Discounts above limit, credit overrides, large adjustments, manual journals, voids, driver payouts and vendor payments." />
      <Tabs tabs={[{ id: 'pending', label: 'Waiting' }, { id: 'mine', label: 'My requests' }, { id: 'all', label: 'All' }]} active={tab} onChange={setTab} />
      <div className="mt-4 space-y-3">
        {rows.length === 0 && <EmptyState title="Nothing waiting for approval" />}
        {rows.map((a) => (
          <Card key={a.id} className={a.id === id ? 'ring-2 ring-primary' : ''}
            title={<span className="flex flex-wrap items-center gap-2"><Badge tone="purple">{a.rule_code.replace(/_/g, ' ').toLowerCase()}</Badge>
              {DOC_LINKS[a.doc_type] ? <Link className="text-primary hover:underline" to={`${DOC_LINKS[a.doc_type]}${a.doc_id}`}>{a.doc_no ?? a.doc_type}</Link> : a.doc_no ?? a.doc_type}
              <DocumentStatusPill status={a.status} /></span>}
            actions={<span className="text-sm font-semibold tabular-nums">{a.amount !== null ? formatMoney(String(a.amount)) : ''}</span>}>
            <div className="text-sm">
              Requested by <b>{nameOf(a.requested_by)}</b> · {formatDateTime(a.requested_at)}
              {a.details && typeof a.details === 'object' && Object.keys(a.details).length > 0 && (
                <div className="mt-1 text-xs text-fg-muted">{Object.entries(a.details as Record<string, unknown>).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k.replace(/_/g, ' ')}: ${String(v)}`).join(' · ')}</div>
              )}
              {a.decided_at && <div className="mt-1">Decided by <b>{nameOf(a.decided_by)}</b> · {formatDateTime(a.decided_at)} {a.decision_comment && `– “${a.decision_comment}”`}</div>}
            </div>
            {a.status === 'pending' && a.requested_by !== app?.profile?.id && (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <Textarea label="Comment" className="min-w-[240px] flex-1" value={comment[a.id] ?? ''} onChange={(e) => setComment((c) => ({ ...c, [a.id]: e.target.value }))} />
                <Button variant="danger" onClick={() => decide(a.id, false)}>Reject</Button>
                <Button onClick={() => decide(a.id, true)}>Approve</Button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  )
}

export function NotificationsPage() {
  const qc = useQueryClient()
  const { data = [] } = useQuery({ queryKey: ['notifications', 'all'], queryFn: async () => (await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(200)).data ?? [] })
  return (
    <div>
      <PageHeader title="Notifications" actions={<Button variant="outline" onClick={async () => { await rpc('mark_notifications_read', {}); await qc.invalidateQueries({ queryKey: ['notifications'] }) }}>Mark all read</Button>} />
      <Card bodyClassName="p-0">
        {data.length === 0 ? <EmptyState title="No notifications" /> : (
          <ul className="divide-y divide-border">
            {data.map((n) => (
              <li key={n.id} className={`px-4 py-3 ${n.read_at ? '' : 'bg-primary/5'}`}>
                <Link to={n.link ?? '#'} className="block">
                  <div className="font-medium">{n.title}</div>
                  {n.body && <div className="text-sm text-fg-muted">{n.body}</div>}
                  <div className="text-xs text-fg-muted">{formatDateTime(n.created_at)}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
