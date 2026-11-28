import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { callEdge, friendlyError, rpc } from '@/lib/rpc'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, todayIso } from '@/lib/format'
import { Badge, Button, Card, Checkbox, DocumentStatusPill, Drawer, EmptyState, Input, Modal, PageHeader, Select, StatCard, Tabs } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import { DocList } from '@/features/_framework/DocEditor'
import { useExpenseConfig } from './financeDocs'
import type { Row } from '@/features/_framework/types'

const TYPES = ['asset', 'liability', 'equity', 'income', 'cost_of_sales', 'expense'].map((t) => ({ value: t, label: t.replace('_', ' ').replace(/^./, (c) => c.toUpperCase()) }))

/** Chart of accounts (Ghana SME template seeded). Control accounts can only be posted by their sub-ledgers. */
export function AccountsPage() {
  const { data: parents = [] } = useQuery({ queryKey: ['acc-parents'], queryFn: async () => (await supabase.from('accounts').select('id, code, name').eq('is_postable', false).order('code')).data ?? [] })
  return (
    <ResourcePage config={{
      key: 'accounts', title: 'Chart of accounts', singular: 'Account', from: 'accounts', search: ['code', 'name'], branchCol: null, editPerm: 'finance.edit', viewPerm: 'finance.view', defaultSort: { key: 'code', dir: 'asc' },
      filters: [{ key: 'account_type', label: 'Type', type: 'select', options: TYPES }],
      columns: [
        { key: 'code', header: 'Code', sortable: true, mobile: 'meta' }, { key: 'name', header: 'Name', sortable: true, mobile: 'title', cell: (r) => <span className={r.is_postable ? '' : 'font-semibold'}>{r.name as string}</span> },
        { key: 'account_type', header: 'Type', cell: (r) => String(r.account_type).replace('_', ' '), mobile: 'subtitle' }, { key: 'sub_type', header: 'Sub-type' },
        { key: 'flags', header: '', cell: (r) => <span className="flex gap-1">{r.control_type ? <Badge tone="purple">{String(r.control_type)} control</Badge> : null}{r.is_cash_bank ? <Badge tone="teal">Cash/bank</Badge> : null}{!r.is_postable ? <Badge>Header</Badge> : null}{r.is_memo ? <Badge tone="amber">Memo</Badge> : null}{!r.is_active ? <Badge tone="red">Inactive</Badge> : null}</span> },
      ],
      fields: [
        { name: 'code', label: 'Code', type: 'text', required: true }, { name: 'name', label: 'Name', type: 'text', required: true, span: 2 },
        { name: 'account_type', label: 'Type', type: 'select', required: true, options: TYPES }, { name: 'sub_type', label: 'Sub-type', type: 'text' },
        { name: 'parent_id', label: 'Parent (header)', type: 'select', options: parents.map((p) => ({ value: p.id, label: `${p.code} ${p.name}` })) },
        { name: 'is_postable', label: 'Postable', type: 'checkbox', defaultValue: true }, { name: 'is_cash_bank', label: 'Cash / bank account', type: 'checkbox' }, { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
      ],
    }} />
  )
}

export function BankAccountsPage() {
  const branches = useQuery({ queryKey: ['branches-opts'], queryFn: async () => (await supabase.from('branches').select('id, code, name').order('code')).data ?? [] })
  return (
    <ResourcePage config={{
      key: 'bank-accounts', title: 'Bank, cash and MoMo accounts', singular: 'Account', from: 'bank_accounts', select: '*, accounts(code, name), branches(code)', search: ['name', 'bank_name', 'account_no'], branchCol: null, editPerm: 'finance.edit', viewPerm: 'finance.view', defaultSort: { key: 'name', dir: 'asc' },
      columns: [
        { key: 'name', header: 'Name', mobile: 'title', sortable: true }, { key: 'kind', header: 'Kind', cell: (r) => <Badge>{String(r.kind)}</Badge>, mobile: 'subtitle' }, { key: 'branch', header: 'Branch', cell: (r) => String((r.branches as Row | null)?.code ?? 'All') },
        { key: 'bank_name', header: 'Bank' }, { key: 'account_no', header: 'Account no.' }, { key: 'gl', header: 'GL account', cell: (r) => { const a = r.accounts as Row | null; return a ? `${String(a.code)} ${String(a.name)}` : '' } },
        { key: 'is_default_for', header: 'Default for', cell: (r) => ((r.is_default_for as string[]) ?? []).join(', ') }, { key: 'is_active', header: 'Active', cell: (r) => (r.is_active ? 'Yes' : 'No'), mobile: 'meta' },
      ],
      fields: [
        { name: 'name', label: 'Name', type: 'text', required: true, span: 2 }, { name: 'kind', label: 'Kind', type: 'select', required: true, options: ['bank', 'cash', 'petty_cash', 'momo', 'card_clearing'].map((k) => ({ value: k, label: k.replace('_', ' ') })) },
        { name: 'branch_id', label: 'Branch', type: 'select', options: (branches.data ?? []).map((b) => ({ value: b.id, label: `${b.code} – ${b.name}` })) },
        { name: 'bank_name', label: 'Bank', type: 'text' }, { name: 'account_no', label: 'Account number', type: 'text' },
        { name: 'gl_account_id', label: 'GL account', type: 'lookup', required: true, lookup: { table: 'accounts', label: (r) => `${String(r.code)} ${String(r.name)}`, search: ['code', 'name'], base: (q) => q.eq('is_cash_bank', true) } },
        { name: 'is_default_for', label: 'Default deposit account for methods (cash, momo, card, bank_transfer, cheque)', type: 'tags' }, { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
      ],
    }} />
  )
}

/** Petty cash: balance per petty-cash account and the voucher list. */
export function PettyCashPage() {
  const navigate = useNavigate()
  const working = useWorkingBranch()
  const { data: pos = [] } = useQuery({ queryKey: ['cash-position', working], queryFn: async () => (await rpc('rpt_cash_position', { p_branch: working as string })) as unknown as Row[] })
  const petty = pos.filter((p) => p.kind === 'petty_cash')
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{petty.map((p) => <StatCard key={p.bank_account_id as string} label={String(p.name)} value={formatMoney(String(p.balance))} hint={String(p.branch_code ?? '')} />)}</div>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => navigate('/app/finance/account-transfers/new')}>Top up float</Button><Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/finance/expenses/new?petty=1')}>New voucher</Button></div>
      <DocList config={useExpenseConfig(true)} />
    </div>
  )
}

/** Recurring journals: template lines, frequency and next run date (run by the nightly job). */
export function RecurringJournalsPage() {
  const { app, can } = useSession()
  const working = useWorkingBranch()
  const qc = useQueryClient()
  const [edit, setEdit] = useState<Row | null>(null)
  const { data = [] } = useQuery({ queryKey: ['recurring'], queryFn: async () => (await supabase.from('recurring_journals').select('*').order('next_run_on')).data ?? [] })
  const { data: accounts = [] } = useQuery({ queryKey: ['acc-postable'], queryFn: async () => (await supabase.from('accounts').select('id, code, name').eq('is_postable', true).is('control_type', null).order('code')).data ?? [] })
  const lines = ((edit?.lines as Row[]) ?? [])
  const setLines = (ls: Row[]) => setEdit((e) => (e ? { ...e, lines: ls } : e))
  const dr = lines.reduce((a, l) => a + Number(l.debit || 0), 0), cr = lines.reduce((a, l) => a + Number(l.credit || 0), 0)
  return (
    <div className="space-y-4">
      <PageHeader title="Recurring journals" subtitle="Rent, depreciation, accruals – posted automatically on schedule."
        actions={can('finance.edit') && <><Button variant="outline" onClick={async () => { const n = await callEdge<number>('scheduled-jobs', { job: 'recurring_journals' }); toast.success(`${Number(n) || 0} journal(s) posted`); await qc.invalidateQueries({ queryKey: ['recurring'] }) }}>Run due now</Button>
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ name: '', frequency: 'monthly', next_run_on: todayIso(), lines: [{ account_id: '', debit: '', credit: '' }, { account_id: '', debit: '', credit: '' }], is_active: true, auto_reverse: false })}>New</Button></>} />
      <Card bodyClassName="p-0">
        {data.length === 0 ? <EmptyState title="No recurring journals" /> : (
          <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Name</th><th className="px-3 py-2 text-left">Frequency</th><th className="px-3 py-2 text-left">Next run</th><th className="px-3 py-2 text-left">Last run</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2" /></tr></thead>
            <tbody>{data.map((r) => <tr key={r.id} className="cursor-pointer border-t border-border hover:bg-muted" onClick={() => setEdit(r as unknown as Row)}><td className="px-3 py-2">{r.name} {!r.is_active && <Badge tone="red">Paused</Badge>}</td><td className="px-3">{r.frequency}</td><td className="px-3">{formatDate(r.next_run_on)}</td><td className="px-3">{formatDate(r.last_run_on)}</td>
              <td className="num px-3">{formatMoney(String(((r.lines as Row[]) ?? []).reduce((a, l) => a + Number(l.debit || 0), 0)))}</td><td /></tr>)}</tbody></table>
        )}
      </Card>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit recurring journal' : 'New recurring journal'}
        footer={can('finance.edit') && <Button disabled={dr !== cr || dr === 0} onClick={async () => {
          const row = { ...edit, org_id: app!.org!.id, branch_id: edit!.branch_id ?? working, lines: lines.filter((l) => l.account_id).map((l) => ({ account_id: l.account_id, debit: Number(l.debit || 0), credit: Number(l.credit || 0), memo: l.memo ?? null })) }
          const { error } = edit!.id ? await supabase.from('recurring_journals').update(row as never).eq('id', edit!.id as string) : await supabase.from('recurring_journals').insert(row as never)
          if (error) return toast.error(friendlyError(error))
          toast.success('Saved'); setEdit(null); await qc.invalidateQueries({ queryKey: ['recurring'] })
        }}>Save</Button>}>
        {edit && <div className="space-y-3">
          <Input label="Name" value={String(edit.name ?? '')} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3"><Select label="Frequency" value={String(edit.frequency)} onChange={(e) => setEdit({ ...edit, frequency: e.target.value })} options={['weekly', 'monthly', 'quarterly', 'yearly'].map((f) => ({ value: f, label: f }))} />
            <Input label="Next run on" type="date" value={String(edit.next_run_on ?? '')} onChange={(e) => setEdit({ ...edit, next_run_on: e.target.value })} />
            <Input label="End on (optional)" type="date" value={String(edit.end_on ?? '')} onChange={(e) => setEdit({ ...edit, end_on: e.target.value || null })} />
            <Input label="Memo" value={String(edit.memo ?? '')} onChange={(e) => setEdit({ ...edit, memo: e.target.value })} /></div>
          <Checkbox label="Reverse on the first day of the next period (accrual)" checked={Boolean(edit.auto_reverse)} onChange={(v) => setEdit({ ...edit, auto_reverse: v })} />
          <Checkbox label="Active" checked={Boolean(edit.is_active)} onChange={(v) => setEdit({ ...edit, is_active: v })} />
          <table className="w-full text-sm"><thead className="text-xs uppercase text-fg-muted"><tr><th className="text-left">Account</th><th className="w-24 text-right">Debit</th><th className="w-24 text-right">Credit</th><th /></tr></thead>
            <tbody>{lines.map((l, i) => <tr key={i}><td><Select aria-label="Account" value={String(l.account_id ?? '')} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, account_id: e.target.value } : x)))} placeholder="Choose account" options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} /></td>
              <td><input aria-label="Debit" className="input h-9 text-right" value={String(l.debit ?? '')} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, debit: e.target.value } : x)))} /></td>
              <td><input aria-label="Credit" className="input h-9 text-right" value={String(l.credit ?? '')} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, credit: e.target.value } : x)))} /></td>
              <td><Button size="sm" variant="ghost" aria-label="Remove line" icon={<Trash2 className="h-4 w-4" />} onClick={() => setLines(lines.filter((_, j) => j !== i))} /></td></tr>)}</tbody></table>
          <div className="flex items-center justify-between"><Button size="sm" variant="outline" onClick={() => setLines([...lines, { account_id: '', debit: '', credit: '' }])}>Add line</Button><span className={`text-sm ${dr === cr ? '' : 'text-red-700'}`}>Dr {dr.toFixed(2)} · Cr {cr.toFixed(2)}</span></div>
        </div>}
      </Drawer>
    </div>
  )
}

/** Monthly budgets per account for a year, compared in the Budget vs Actual report. */
export function BudgetsPage() {
  const { app, can } = useSession()
  const working = useWorkingBranch()
  const [year, setYear] = useState(new Date().getFullYear())
  const [scope, setScope] = useState<'branch' | 'company'>('company')
  const [edits, setEdits] = useState<Record<string, string>>({})
  const qc = useQueryClient()
  const branch = scope === 'branch' ? working : null
  const { data: accounts = [] } = useQuery({ queryKey: ['acc-pl'], queryFn: async () => (await supabase.from('accounts').select('id, code, name, account_type').eq('is_postable', true).in('account_type', ['income', 'cost_of_sales', 'expense']).order('code')).data ?? [] })
  const { data: budgets = [] } = useQuery({ queryKey: ['budgets', year, branch], queryFn: async () => { let q = supabase.from('budgets').select('*').eq('year', year); q = branch ? q.eq('branch_id', branch) : q.is('branch_id', null); return (await q).data ?? [] } })
  const key = (a: string, m: number) => `${a}:${m}`
  const val = (a: string, m: number) => edits[key(a, m)] ?? String(budgets.find((b) => b.account_id === a && b.month === m)?.amount ?? '')
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => i + 1), [])
  return (
    <div className="space-y-4">
      <PageHeader title="Budgets" actions={<div className="flex gap-2"><Select aria-label="Year" value={String(year)} onChange={(e) => setYear(Number(e.target.value))} options={[year - 1, year, year + 1].map((y) => ({ value: String(y), label: String(y) }))} />
        <Select aria-label="Scope" value={scope} onChange={(e) => setScope(e.target.value as 'branch')} options={[{ value: 'company', label: 'Company-wide' }, { value: 'branch', label: 'This branch' }]} />
        {can('finance.edit') && Object.keys(edits).length > 0 && <Button onClick={async () => {
          const rows = Object.entries(edits).map(([k, v]) => { const [account_id, m] = k.split(':'); return { org_id: app!.org!.id, branch_id: branch, account_id, year, month: Number(m), amount: Number(v || 0) } })
          for (const r of rows) {
            const existing = budgets.find((b) => b.account_id === r.account_id && b.month === r.month)
            const { error } = existing ? await supabase.from('budgets').update({ amount: r.amount }).eq('id', existing.id) : await supabase.from('budgets').insert(r as never)
            if (error) return toast.error(friendlyError(error))
          }
          setEdits({}); toast.success('Budgets saved'); await qc.invalidateQueries({ queryKey: ['budgets'] })
        }}>Save changes</Button>}</div>} />
      <Card bodyClassName="overflow-x-auto p-0">
        <table className="w-full min-w-[1100px] text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="sticky left-0 bg-muted px-3 py-2 text-left">Account</th>{months.map((m) => <th key={m} className="px-1 py-2 text-right">{new Date(2000, m - 1, 1).toLocaleString(undefined, { month: 'short' })}</th>)}<th className="px-3 py-2 text-right">Year</th></tr></thead>
          <tbody>{accounts.map((a) => <tr key={a.id} className="border-t border-border"><td className="sticky left-0 bg-white px-3 py-1 dark:bg-slate-900">{a.code} {a.name}</td>
            {months.map((m) => <td key={m} className="px-1"><input aria-label={`${a.name} month ${m}`} disabled={!can('finance.edit')} className="input h-8 w-20 text-right" value={val(a.id, m)} onChange={(e) => setEdits((x) => ({ ...x, [key(a.id, m)]: e.target.value }))} /></td>)}
            <td className="num px-3">{formatMoney(months.reduce((s, m) => s + Number(val(a.id, m) || 0), 0).toFixed(2))}</td></tr>)}</tbody></table>
      </Card>
    </div>
  )
}

/** Fiscal years and periods: open → soft-closed (warn) → locked (no posting). */
export function PeriodsPage() {
  const { can } = useSession()
  const qc = useQueryClient()
  const [tab, setTab] = useState<string>('')
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(String(new Date().getFullYear() + 1))
  const [start, setStart] = useState(`${new Date().getFullYear() + 1}-01-01`)
  const { data: years = [] } = useQuery({ queryKey: ['fiscal-years'], queryFn: async () => (await supabase.from('fiscal_years').select('*, fiscal_periods(*)').order('start_date', { ascending: false })).data ?? [] })
  const current = years.find((y) => y.id === tab) ?? years[0]
  const periods = ((current?.fiscal_periods as Row[]) ?? []).sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))
  const setStatus = async (id: string, status: string) => { try { await rpc('set_period_status', { p_id: id, p_status: status }); toast.success(`Period ${status.replace('_', ' ')}`); await qc.invalidateQueries({ queryKey: ['fiscal-years'] }) } catch (e) { toast.error((e as Error).message) } }
  return (
    <div className="space-y-4">
      <PageHeader title="Fiscal periods" subtitle="Soft-closed periods need the “post to closed period” right; locked periods accept nothing."
        actions={can('periods.lock') && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>New fiscal year</Button>} />
      {years.length > 0 && <Tabs active={current?.id ?? ''} onChange={setTab} tabs={years.map((y) => ({ id: y.id, label: y.name }))} />}
      <Card bodyClassName="p-0">
        {periods.length === 0 ? <EmptyState title="No periods" /> : (
          <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Period</th><th className="px-3 py-2 text-left">From</th><th className="px-3 py-2 text-left">To</th><th className="px-3 py-2 text-left">Status</th><th className="px-3 py-2" /></tr></thead>
            <tbody>{periods.map((p) => <tr key={p.id as string} className="border-t border-border"><td className="px-3 py-2">{p.name as string}</td><td className="px-3">{formatDate(p.start_date as string)}</td><td className="px-3">{formatDate(p.end_date as string)}</td><td className="px-3"><DocumentStatusPill status={p.status as string} /></td>
              <td className="px-3 text-right">{can('periods.lock') && <span className="flex justify-end gap-1">{p.status !== 'open' && <Button size="sm" variant="outline" onClick={() => void setStatus(p.id as string, 'open')}>Reopen</Button>}{p.status === 'open' && <Button size="sm" variant="outline" onClick={() => void setStatus(p.id as string, 'soft_closed')}>Soft close</Button>}{p.status !== 'locked' && <Button size="sm" variant="danger" onClick={() => void setStatus(p.id as string, 'locked')}>Lock</Button>}</span>}</td></tr>)}</tbody></table>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Create fiscal year" size="sm" footer={<Button onClick={async () => { try { await rpc('create_fiscal_year', { p_name: name, p_start: start }); setOpen(false); await qc.invalidateQueries({ queryKey: ['fiscal-years'] }); toast.success('Fiscal year created with 12 monthly periods') } catch (e) { toast.error((e as Error).message) } }}>Create</Button>}>
        <div className="space-y-3"><Input label="Name" value={name} onChange={(e) => setName(e.target.value)} /><Input label="Start date" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
      </Modal>
    </div>
  )
}
