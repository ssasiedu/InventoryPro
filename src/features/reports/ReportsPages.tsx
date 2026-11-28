import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { FileDown, Play, Printer, Search } from 'lucide-react'
import { toast } from 'sonner'
import { supabase, db } from '@/lib/supabase'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatAmount, sum, toPesewas } from '@/lib/money'
import { formatDate, formatQty, startOfMonthIso, todayIso } from '@/lib/format'
import { exportRows, type ExportColumn } from '@/lib/export'
import { searchTable } from '@/lib/table'
import { Button, Card, Combobox, EmptyState, Input, PageHeader, Select, SkeletonRows } from '@/components/ui'
import { REPORTS, inferFormat, reportByKey, type ColFormat, type ReportDef, type ReportParam } from './registry'

const CATEGORY_ORDER: ReportDef['category'][] = ['Executive', 'Sales', 'Receivables', 'Purchasing & payables', 'Inventory', 'Finance', 'Tax', 'Fleet', 'HR & attendance', 'CRM & service']

export function ReportLibrary() {
  const { can } = useSession()
  const [q, setQ] = useState('')
  const visible = REPORTS.filter((r) => can(r.perm) || can('reports.director')).filter((r) => !q || `${r.title} ${r.description} ${r.category}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="space-y-4">
      <PageHeader title="Reports" subtitle="Every figure is calculated by the database from posted documents. Export to PDF, Excel or CSV from any report." />
      <div className="relative max-w-md"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-fg-muted" aria-hidden /><input className="input pl-9" placeholder="Find a report" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a report" /></div>
      {visible.length === 0 && <EmptyState title="No reports available" message="Ask an administrator for report permissions." />}
      {CATEGORY_ORDER.map((cat) => {
        const list = visible.filter((r) => r.category === cat)
        if (!list.length) return null
        return (
          <section key={cat}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-fg-muted">{cat}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((r) => (
              <Link key={r.key} to={`/app/reports/${r.key}`} className="card block p-4 transition hover:shadow-md"><div className="font-medium">{r.title}</div><p className="mt-1 text-sm text-fg-muted">{r.description}</p></Link>
            ))}</div>
          </section>
        )
      })}
    </div>
  )
}

function defaultFor(p: ReportParam, branch: string | null): string {
  if (p.default) return p.default
  switch (p.kind) {
    case 'branch': return branch ?? ''
    case 'from': return startOfMonthIso(todayIso())
    case 'to': case 'as_of': return todayIso()
    case 'year': return String(new Date().getFullYear())
    default: return ''
  }
}

function fmt(v: unknown, f: ColFormat): string {
  if (v === null || v === undefined || v === '') return ''
  switch (f) {
    case 'money': return formatAmount(toPesewas(String(v)))
    case 'qty': return formatQty(Number(v))
    case 'int': return String(v)
    case 'pct': return `${Number(v).toFixed(1)}%`
    case 'date': return formatDate(String(v))
    case 'month': return new Date(String(v)).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    case 'bool': return v ? 'Yes' : ''
    default: return typeof v === 'object' ? JSON.stringify(v) : String(v)
  }
}
const titleOf = (k: string) => k.replace(/_/g, ' ').replace(/\bpct\b/, '%').replace(/^d(\d)/, '$1').replace(/\bd(\d+) (\d+)\b/, '$1–$2 days').replace(/^./, (c) => c.toUpperCase())

export function ReportRunner() {
  const { key } = useParams()
  const navigate = useNavigate()
  const { can, app } = useSession()
  const working = useWorkingBranch()
  const def = reportByKey(key ?? '')
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries((def?.params ?? []).map((p) => [p.arg, defaultFor(p, working)])))
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [runKey, setRunKey] = useState(0)
  const [sort, setSort] = useState<{ col: string; dir: 1 | -1 } | null>(null)
  const branches = useQuery({ queryKey: ['branches-opts'], queryFn: async () => (await supabase.from('branches').select('id, code, name').order('code')).data ?? [] })
  const ready = !!def && def.params.every((p) => !p.required || values[p.arg])
  const { data: rows, isFetching, error } = useQuery({
    queryKey: ['report', key, runKey], enabled: !!def && runKey > 0 && ready,
    queryFn: async () => {
      if (def!.view) {
        let q = db.from(def!.view).select('*').limit(5000)
        if (values.p_branch) q = q.eq('branch_id', values.p_branch)
        const r = await q
        if (r.error) throw r.error
        return (r.data ?? []) as Record<string, unknown>[]
      }
      const args = Object.fromEntries(def!.params.map((p) => [p.arg, values[p.arg] === '' ? null : ['year', 'months', 'weeks', 'days', 'anomaly_pct', 'risk_days'].includes(p.kind) ? Number(values[p.arg]) : values[p.arg]]))
      const r = await db.rpc(def!.fn!, args)
      if (r.error) throw r.error
      return (r.data ?? []) as Record<string, unknown>[]
    },
  })
  const cols = useMemo(() => {
    if (!def) return []
    const sample = rows?.[0] ?? {}
    const keys = def.columns ? def.columns.map(([k]) => k) : Object.keys(sample)
    return keys.filter((k) => !(def.hidden ?? []).includes(k)).map((k) => {
      const c = def.columns?.find(([x]) => x === k)
      return { key: k, header: c?.[1] ?? titleOf(k), format: c?.[2] ?? inferFormat(k, sample[k]) }
    })
  }, [def, rows])
  const sorted = useMemo(() => {
    if (!rows || !sort) return rows ?? []
    return [...rows].sort((a, b) => { const x = a[sort.col], y = b[sort.col]; const n = typeof x === 'number' || (!isNaN(Number(x)) && x !== null && x !== '') ; return (n ? Number(x) - Number(y) : String(x ?? '').localeCompare(String(y ?? ''))) * sort.dir })
  }, [rows, sort])
  const totals = useMemo(() => Object.fromEntries((def?.total ?? []).map((k) => {
    const f = cols.find((c) => c.key === k)?.format ?? 'money'
    return [k, f === 'money' ? formatAmount(sum((rows ?? []).map((r) => toPesewas(String(r[k] ?? 0))))) : formatQty((rows ?? []).reduce((a, r) => a + Number(r[k] ?? 0), 0))]
  })), [def, rows, cols])

  if (!def) return <EmptyState title="Report not found" action={<Button onClick={() => navigate('/app/reports')}>All reports</Button>} />
  if (!can(def.perm) && !can('reports.director')) return <EmptyState title="You do not have access to this report" />
  const branchLabel = values.p_branch ? branches.data?.find((b) => b.id === values.p_branch)?.name : 'All branches'
  const subtitle = [branchLabel, values.p_from && `${formatDate(values.p_from)} – ${formatDate(values.p_to)}`, values.p_as_of && `as at ${formatDate(values.p_as_of)}`, ...Object.values(labels)].filter(Boolean).join(' · ')
  const exportCols: ExportColumn[] = cols.map((c) => ({ key: c.key, header: c.header, format: (v) => (c.format === 'money' && v !== null && v !== undefined ? String(v) : fmt(v, c.format)) }))
  const doExport = (f: 'csv' | 'xlsx' | 'pdf') => { if (!rows?.length) return toast.info('Run the report first'); exportRows(sorted, exportCols, f, def.title, `${app?.org?.trading_name ?? ''} · ${subtitle}`) }

  return (
    <div className="space-y-4">
      <PageHeader title={def.title} subtitle={def.description} crumbs={[{ label: 'Reports', to: '/app/reports' }, { label: def.title }]}
        actions={<><Button variant="outline" icon={<FileDown className="h-4 w-4" />} onClick={() => doExport('pdf')}>PDF</Button><Button variant="outline" onClick={() => doExport('xlsx')}>Excel</Button><Button variant="outline" onClick={() => doExport('csv')}>CSV</Button><Button variant="ghost" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Print</Button></>} />
      <Card className="no-print">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setRunKey((k) => k + 1) }}>
          {def.params.map((p) => <ParamInput key={p.arg} p={p} value={values[p.arg] ?? ''} onChange={(v, label) => { setValues((s) => ({ ...s, [p.arg]: v })); if (label) setLabels((s) => ({ ...s, [p.arg]: label })) }} branches={(branches.data ?? []).map((b) => ({ value: b.id, label: `${b.code} – ${b.name}` }))} />)}
          <Button type="submit" icon={<Play className="h-4 w-4" />} disabled={!ready} loading={isFetching}>Run</Button>
        </form>
      </Card>
      <div className="print-area space-y-4">
        <div className="hidden print:block"><h1 className="text-xl font-bold">{app?.org?.trading_name} – {def.title}</h1><p className="text-sm">{subtitle} · printed {new Date().toLocaleString()}</p></div>
        {error && <Card><p className="text-sm text-red-700">{(error as Error).message}</p></Card>}
        {runKey === 0 ? <EmptyState title="Choose the options and press Run" /> : isFetching && !rows ? <SkeletonRows /> : rows && rows.length === 0 ? <EmptyState title="No data for these options" /> : rows && (
          <>
            {def.chart && rows.length > 1 && (
              <Card><div className="h-72"><ResponsiveContainer width="100%" height="100%">
                {def.chart.type === 'line' ? (
                  <LineChart data={rows.map((r) => ({ ...r, ...Object.fromEntries(def.chart!.y.map((y) => [y, Number(r[y] ?? 0)])) }))}><CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" /><XAxis dataKey={def.chart.x} tickFormatter={(v) => fmt(v, inferFormat(def.chart!.x, v))} fontSize={12} /><YAxis fontSize={12} /><Tooltip /><Legend />
                    {def.chart.y.map((y, i) => <Line key={y} type="monotone" dataKey={y} name={titleOf(y)} stroke={i ? 'var(--color-accent)' : 'var(--color-primary)'} strokeWidth={2} dot={false} />)}</LineChart>
                ) : (
                  <BarChart data={rows.slice(0, 30).map((r) => ({ ...r, ...Object.fromEntries(def.chart!.y.map((y) => [y, Number(r[y] ?? 0)])) }))}><CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" /><XAxis dataKey={def.chart.x} tickFormatter={(v) => fmt(v, inferFormat(def.chart!.x, v)).slice(0, 14)} fontSize={11} /><YAxis fontSize={12} /><Tooltip /><Legend />
                    {def.chart.y.map((y, i) => <Bar key={y} dataKey={y} name={titleOf(y)} fill={i ? 'var(--color-accent)' : 'var(--color-primary)'} />)}</BarChart>
                )}
              </ResponsiveContainer></div></Card>
            )}
            <Card bodyClassName="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-xs uppercase text-fg-muted"><tr>{cols.map((c) => <th key={c.key} className={`cursor-pointer px-3 py-2 ${['money', 'qty', 'pct', 'int'].includes(c.format) ? 'text-right' : 'text-left'}`} onClick={() => setSort((s) => ({ col: c.key, dir: s?.col === c.key ? (s.dir === 1 ? -1 : 1) : 1 }))} aria-sort={sort?.col === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>{c.header}{sort?.col === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</th>)}</tr></thead>
                <tbody>{sorted.map((r, i) => <tr key={i} className="border-t border-border hover:bg-muted/50">{cols.map((c) => {
                  const text = fmt(r[c.key], c.format)
                  const to = def.link?.col === c.key ? def.link.to(r) : null
                  return <td key={c.key} className={`px-3 py-1.5 ${['money', 'qty', 'pct', 'int'].includes(c.format) ? 'num' : ''} ${c.format === 'money' && Number(r[c.key]) < 0 ? 'text-red-700' : ''}`}>{to ? <Link className="text-primary hover:underline" to={to}>{text}</Link> : text}</td>
                })}</tr>)}</tbody>
                {def.total && <tfoot><tr className="border-t-2 border-fg font-semibold">{cols.map((c, i) => <td key={c.key} className={`px-3 py-2 ${totals[c.key] !== undefined ? 'num' : ''}`}>{totals[c.key] ?? (i === 0 ? 'Total' : '')}</td>)}</tr></tfoot>}
              </table>
              <p className="no-print p-3 text-xs text-fg-muted">{rows.length} row(s). Totals are sums of the rows shown. Amounts in {String(app?.settings?.currency ?? 'GHS')}.</p>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}

function ParamInput({ p, value, onChange, branches }: { p: ReportParam; value: string; onChange: (v: string, label?: string) => void; branches: { value: string; label: string }[] }) {
  const label = p.label ?? ({ branch: 'Branch', from: 'From', to: 'To', as_of: 'As at', year: 'Year', months: 'Months', weeks: 'Weeks', days: 'Days without sale', dim: 'Group by', group: 'Group by', account: 'Account', customer: 'Customer', vendor: 'Vendor', product: 'Product', cmp_from: 'Compare from', cmp_to: 'Compare to', anomaly_pct: 'Anomaly %', risk_days: 'At-risk after (days)' } as const)[p.kind]
  switch (p.kind) {
    case 'branch': return <Select label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={p.required ? 'Choose branch' : 'All my branches'} options={branches} />
    case 'from': case 'to': case 'as_of': case 'cmp_from': case 'cmp_to': return <Input label={label} type="date" value={value} onChange={(e) => onChange(e.target.value)} />
    case 'dim': case 'group': return <Select label={label} value={value} onChange={(e) => onChange(e.target.value)} options={p.options ?? []} />
    case 'year': case 'months': case 'weeks': case 'days': case 'anomaly_pct': case 'risk_days': return <Input label={label} inputMode="numeric" className="w-28" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} />
    case 'account': return <div className="w-72"><Combobox label={label} value={value || null} queryKey="rpt-accounts" onChange={(v, it) => onChange(v ?? '', it?.label)} search={async (q) => (await searchTable('accounts', ['code', 'name'], q, 'id, code, name', 20)).map((a) => ({ value: String(a.id), label: `${String(a.code)} ${String(a.name)}` }))} /></div>
    case 'customer': return <div className="w-72"><Combobox label={label} value={value || null} queryKey="rpt-customers" onChange={(v, it) => onChange(v ?? '', it?.label)} search={async (q) => (await searchTable('customers', ['display_name', 'code', 'phone'], q, 'id, display_name, code', 20)).map((c) => ({ value: String(c.id), label: String(c.display_name), sublabel: String(c.code) }))} /></div>
    case 'vendor': return <div className="w-72"><Combobox label={label} value={value || null} queryKey="rpt-vendors" onChange={(v, it) => onChange(v ?? '', it?.label)} search={async (q) => (await searchTable('vendors', ['name', 'code'], q, 'id, name, code', 20)).map((c) => ({ value: String(c.id), label: String(c.name), sublabel: String(c.code) }))} /></div>
    case 'product': return <div className="w-72"><Combobox label={label} value={value || null} queryKey="rpt-products" onChange={(v, it) => onChange(v ?? '', it?.label)} search={async (q) => (await searchTable('products', ['name', 'sku'], q, 'id, name, sku', 20)).map((c) => ({ value: String(c.id), label: `${String(c.sku)} – ${String(c.name)}` }))} /></div>
  }
}
