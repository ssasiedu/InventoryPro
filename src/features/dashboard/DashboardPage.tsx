import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, ArrowRightLeft, Banknote, CalendarClock, CheckCircle2, ClipboardCheck, FileClock, Globe, LifeBuoy, PackageMinus, ShoppingBag, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, todayIso } from '@/lib/format'
import { Badge, Button, Card, EmptyState, Input, Modal, PageHeader, SkeletonRows, StatCard, Tabs } from '@/components/ui'

interface Bucket { count: number; amount: number }
interface Summary {
  upcoming?: { cheques: Record<'overdue' | 'today' | 'next_7' | 'next_14', Bucket>; invoices: Record<'overdue' | 'this_week' | 'next_30', Bucket> }
  today?: { sales: number; invoices: number; gross_profit: number; transactions: number; avg_basket: number }
  cash_by_method?: Record<string, number>
  sales_trend?: { date: string; sales: number }[]
  sales_by_branch?: { branch: string; sales: number }[]
  top_products?: { label: string; revenue: number; qty: number }[]
  top_customers?: { label: string; revenue: number }[]
  ar_aging?: Record<string, number>
  alerts: Record<string, number>
  league?: { branch: string; sales: number; gross_profit: number; gp_pct: number; collections: number; dso_days: number | null; stock_value: number }[]
}

const short = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}m` : Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toFixed(0))

export function DashboardPage() {
  const { branchId, branch, app, can } = useSession()
  const [tab, setTab] = useState<'cheques' | 'invoices'>('cheques')
  const { data, isLoading } = useQuery({ queryKey: ['dashboard', branchId], queryFn: async () => (await rpc('dashboard_summary', { p_branch: branchId as string })) as unknown as Summary, refetchInterval: 60_000 })
  if (isLoading || !data) return <SkeletonRows rows={10} />
  const a = data.alerts ?? {}
  return (
    <div className="space-y-5">
      {app?.org && !app.org.onboarding_completed && can('settings.edit') && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-brand border border-primary/40 bg-primary/5 p-3 text-sm" role="status">
          <span>Finish setting up your company: details, logo, branches, rules and users.</span>
          <Link to="/app/settings/onboarding" className="font-semibold text-primary hover:underline">Open the setup wizard →</Link>
        </div>
      )}
      <PageHeader title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${app?.profile?.full_name.split(' ')[0] ?? ''}`}
        subtitle={`${branch ? branch.name : 'All branches'} · ${formatDate(todayIso())}`} />

      {data.upcoming && (
        <Card title="Money coming in" actions={<Tabs tabs={[{ id: 'cheques', label: 'Cheques to clear' }, { id: 'invoices', label: 'Invoices due' }]} active={tab} onChange={(t) => setTab(t as 'cheques' | 'invoices')} />}>
          {tab === 'cheques' ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Overdue to clear" tone={data.upcoming.cheques.overdue.count ? 'danger' : 'default'} value={formatMoney(String(data.upcoming.cheques.overdue.amount))} hint={`${data.upcoming.cheques.overdue.count} cheques`} icon={<AlertTriangle className="h-5 w-5" />} />
                <StatCard label="Due today" tone={data.upcoming.cheques.today.count ? 'warn' : 'default'} value={formatMoney(String(data.upcoming.cheques.today.amount))} hint={`${data.upcoming.cheques.today.count} cheques`} icon={<CalendarClock className="h-5 w-5" />} />
                <StatCard label="Next 7 days" value={formatMoney(String(data.upcoming.cheques.next_7.amount))} hint={`${data.upcoming.cheques.next_7.count} cheques`} />
                <StatCard label="Next 14 days" value={formatMoney(String(data.upcoming.cheques.next_14.amount))} hint={`${data.upcoming.cheques.next_14.count} cheques`} />
              </div>
              <UpcomingList kind="cheque" />
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <StatCard label="Overdue invoices" tone={data.upcoming.invoices.overdue.count ? 'danger' : 'default'} value={formatMoney(String(data.upcoming.invoices.overdue.amount))} hint={`${data.upcoming.invoices.overdue.count} invoices`} icon={<FileClock className="h-5 w-5" />} />
                <StatCard label="Due this week" value={formatMoney(String(data.upcoming.invoices.this_week.amount))} hint={`${data.upcoming.invoices.this_week.count} invoices`} />
                <StatCard label="Due in 30 days" value={formatMoney(String(data.upcoming.invoices.next_30.amount))} hint={`${data.upcoming.invoices.next_30.count} invoices`} />
              </div>
              <UpcomingList kind="invoice" />
            </>
          )}
        </Card>
      )}

      {data.today && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="Sales today" value={formatMoney(String(data.today.sales))} icon={<ShoppingBag className="h-5 w-5" />} to="/app/sales/invoices" />
          <StatCard label="Invoices raised" value={data.today.invoices} />
          <StatCard label="Gross profit" value={formatMoney(String(data.today.gross_profit))} tone="good" />
          <StatCard label="POS transactions" value={data.today.transactions} />
          <StatCard label="Average basket" value={formatMoney(String(data.today.avg_basket))} />
        </div>
      )}
      {data.cash_by_method && Object.keys(data.cash_by_method).length > 0 && (
        <Card title="Cash collected today by method">
          <div className="flex flex-wrap gap-4 text-sm">
            {Object.entries(data.cash_by_method).map(([m, v]) => <div key={m}><div className="text-xs uppercase text-fg-muted">{m.replace('_', ' ')}</div><div className="font-semibold tabular-nums">{formatMoney(String(v))}</div></div>)}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Transfers to accept" value={a.pending_transfers ?? 0} tone={a.pending_transfers ? 'warn' : 'default'} icon={<ArrowRightLeft className="h-5 w-5" />} to="/app/inventory/transfers" />
        <StatCard label="New online orders" value={a.new_online_orders ?? 0} tone={a.new_online_orders ? 'warn' : 'default'} icon={<Globe className="h-5 w-5" />} to="/app/sales/online-orders" />
        <StatCard label="Low stock items" value={a.low_stock ?? 0} icon={<PackageMinus className="h-5 w-5" />} to="/app/reports/below_reorder" />
        <StatCard label="Tickets past SLA" value={a.tickets_past_sla ?? 0} tone={a.tickets_past_sla ? 'danger' : 'default'} icon={<LifeBuoy className="h-5 w-5" />} to="/app/tickets" />
        <StatCard label="Vehicles off road" value={a.vehicles_off_road ?? 0} tone={a.vehicles_off_road ? 'danger' : 'default'} icon={<Truck className="h-5 w-5" />} to="/app/fleet" />
        <StatCard label="Expiring documents" value={a.expiring_documents ?? 0} icon={<ClipboardCheck className="h-5 w-5" />} to="/app/fleet" />
        <StatCard label="Approvals waiting" value={a.approvals_waiting ?? 0} tone={a.approvals_waiting ? 'warn' : 'default'} icon={<CheckCircle2 className="h-5 w-5" />} to="/app/approvals" />
      </div>

      {data.sales_trend && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Sales – last 30 days">
            <div className="h-64">
              <ResponsiveContainer>
                <LineChart data={data.sales_trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border))" />
                  <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(8)} fontSize={11} />
                  <YAxis tickFormatter={short} fontSize={11} width={48} />
                  <Tooltip formatter={(v: number) => formatMoney(String(v))} labelFormatter={(d: string) => formatDate(d)} />
                  <Line type="monotone" dataKey="sales" stroke="rgb(var(--primary))" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Sales by branch – last 30 days">
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={data.sales_by_branch}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border))" />
                  <XAxis dataKey="branch" fontSize={11} />
                  <YAxis tickFormatter={short} fontSize={11} width={48} />
                  <Tooltip formatter={(v: number) => formatMoney(String(v))} />
                  <Bar dataKey="sales" fill="rgb(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <TopList title="Top 10 products (30 days)" rows={(data.top_products ?? []).map((p) => ({ label: p.label, value: p.revenue }))} />
          <TopList title="Top 10 customers (30 days)" rows={(data.top_customers ?? []).map((p) => ({ label: p.label, value: p.revenue }))} />
          {data.ar_aging && (
            <Card title="Receivables aging">
              <div className="h-56">
                <ResponsiveContainer>
                  <BarChart data={[
                    { b: 'Current', v: data.ar_aging.current }, { b: '1–30', v: data.ar_aging.d1_30 }, { b: '31–60', v: data.ar_aging.d31_60 },
                    { b: '61–90', v: data.ar_aging.d61_90 }, { b: '90+', v: data.ar_aging.d90_plus },
                  ]}>
                    <XAxis dataKey="b" fontSize={11} />
                    <YAxis tickFormatter={short} fontSize={11} width={48} />
                    <Tooltip formatter={(v: number) => formatMoney(String(v))} />
                    <Bar dataKey="v" fill="rgb(var(--accent))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </div>
      )}

      {can('reports.director') && data.league && (
        <Card title="Branch league table – last 30 days" actions={<Link className="text-sm text-primary" to="/app/reports/branch_league">Full report</Link>} bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Branch</th><th className="px-3 py-2 text-right">Sales</th><th className="px-3 py-2 text-right">GP%</th><th className="px-3 py-2 text-right">Collections</th><th className="px-3 py-2 text-right">DSO</th><th className="px-3 py-2 text-right">Stock value</th></tr></thead>
              <tbody>
                {data.league.map((l) => (
                  <tr key={l.branch} className="border-t border-border"><td className="px-3 py-2 font-medium">{l.branch}</td><td className="num px-3">{formatMoney(String(l.sales))}</td><td className="num px-3">{l.gp_pct ?? 0}%</td><td className="num px-3">{formatMoney(String(l.collections))}</td><td className="num px-3">{l.dso_days ?? '—'}</td><td className="num px-3">{formatMoney(String(l.stock_value))}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}

function TopList({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <Card title={title}>
      {rows.length === 0 ? <p className="text-sm text-fg-muted">No sales yet.</p> : (
        <ol className="space-y-2">
          {rows.map((r) => (
            <li key={r.label} className="text-sm">
              <div className="flex justify-between gap-2"><span className="truncate">{r.label}</span><span className="tabular-nums">{formatMoney(String(r.value))}</span></div>
              <div className="mt-1 h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${(r.value / max) * 100}%` }} /></div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function UpcomingList({ kind }: { kind: 'cheque' | 'invoice' }) {
  const { branchId, can } = useSession()
  const qc = useQueryClient()
  const [clearing, setClearing] = useState<{ id: string; ref: string } | null>(null)
  const [bankRef, setBankRef] = useState('')
  const { data = [] } = useQuery({
    queryKey: ['upcoming', kind, branchId],
    queryFn: async () => {
      let q = supabase.from('v_upcoming_payments').select('*').eq('kind', kind).neq('bucket', 'later').order('due_on').limit(12)
      if (branchId) q = q.eq('branch_id', branchId)
      return (await q).data ?? []
    },
  })
  if (data.length === 0) return <EmptyState title={kind === 'cheque' ? 'No cheques waiting to clear' : 'No invoices falling due'} />
  return (
    <>
      <ul className="mt-4 divide-y divide-border">
        {data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <Badge tone={r.bucket === 'overdue' ? 'red' : r.bucket === 'today' ? 'amber' : 'gray'}>{r.bucket?.replace('_', ' ')}</Badge>
            <Link to={kind === 'cheque' ? `/app/cheques/${r.id}` : `/app/sales/invoices/${r.id}`} className="font-medium text-primary hover:underline">{kind === 'cheque' ? `Chq ${r.ref}` : r.ref}</Link>
            <span className="min-w-0 flex-1 truncate">{r.display_name}</span>
            <span className="text-fg-muted">{formatDate(r.due_on)}</span>
            <span className="w-28 text-right font-semibold tabular-nums">{formatMoney(String(r.amount))}</span>
            {kind === 'cheque' && can('cheques.manage') && <Button size="sm" variant="outline" onClick={() => { setClearing({ id: r.id!, ref: r.ref! }); setBankRef('') }}>Mark cleared</Button>}
            {kind === 'invoice' && can('sms.send') && r.detail && (
              <Button size="sm" variant="outline" onClick={async () => {
                try {
                  await rpc('send_direct_sms', { p_phone: r.detail!, p_message: `Dear ${r.display_name}, invoice ${r.ref} of GHS ${Number(r.amount).toFixed(2)} is ${r.bucket === 'overdue' ? 'overdue' : `due on ${formatDate(r.due_on)}`}. Thank you.`, p_related_type: 'sales_invoice', p_related_id: r.id!, p_branch: r.branch_id! })
                  toast.success('Reminder SMS queued')
                } catch (e) { toast.error((e as Error).message) }
              }}>Send reminder SMS</Button>
            )}
          </li>
        ))}
      </ul>
      <Modal open={!!clearing} onClose={() => setClearing(null)} title={`Mark cheque ${clearing?.ref} cleared`} size="sm"
        footer={<Button icon={<Banknote className="h-4 w-4" />} onClick={async () => {
          try {
            await rpc('clear_cheque', { p_id: clearing!.id, p_cleared_on: todayIso(), p_bank_ref: bankRef })
            toast.success('Cheque cleared and receipt posted')
            setClearing(null)
            await qc.invalidateQueries()
          } catch (e) { toast.error((e as Error).message) }
        }}>Clear and post receipt</Button>}>
        <Input label="Bank reference" value={bankRef} onChange={(e) => setBankRef(e.target.value)} />
      </Modal>
    </>
  )
}

export function NotFound() {
  return <EmptyState title="Page not found" message="The page you opened does not exist." action={<Link className="text-primary" to="/app">Go to dashboard</Link>} />
}
