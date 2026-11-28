import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { todayIso } from '@/lib/format'
import { readSpreadsheet, downloadTemplate } from '@/lib/export'
import { Button, Card, FileUpload, Input, PageHeader, Select, Tabs } from '@/components/ui'

/**
 * Go-live opening balances. GL balances (other than control accounts) post against Opening Balance Equity;
 * customer and vendor balances post per party (open invoices / bills); opening stock is a stock adjustment with reason “Opening stock”.
 */
export function OpeningBalancesPage() {
  const [tab, setTab] = useState('gl')
  const navigate = useNavigate()
  return (
    <div className="space-y-4">
      <PageHeader title="Opening balances" subtitle="Enter balances as at the day before you start using InventoryPro." />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'gl', label: 'General ledger' }, { id: 'customers', label: 'Customer balances' }, { id: 'vendors', label: 'Vendor balances' }, { id: 'stock', label: 'Opening stock' }]} />
      {tab === 'gl' && <GlOpening />}
      {tab === 'customers' && <PartyOpening kind="customer" />}
      {tab === 'vendors' && <PartyOpening kind="vendor" />}
      {tab === 'stock' && (
        <Card title="Opening stock">
          <p className="mb-3 text-sm">Create a stock adjustment with reason <b>Opening stock</b>, one line per product and bin with its cost. Posting debits Inventory and credits Opening Balance Equity, and sets the average cost.</p>
          <div className="flex gap-2"><Button onClick={() => navigate('/app/inventory/documents/new')}>New opening stock adjustment</Button><Button variant="outline" onClick={() => navigate('/app/import?entity=opening_stock')}>Import from spreadsheet</Button></div>
        </Card>
      )}
    </div>
  )
}

function GlOpening() {
  const { can } = useSession()
  const working = useWorkingBranch()
  const [date, setDate] = useState(todayIso())
  const [lines, setLines] = useState<{ account_id: string; debit: string; credit: string }[]>([{ account_id: '', debit: '', credit: '' }])
  const [busy, setBusy] = useState(false)
  const { data: accounts = [] } = useQuery({ queryKey: ['acc-postable-nc'], queryFn: async () => (await supabase.from('accounts').select('id, code, name').eq('is_postable', true).is('control_type', null).order('code')).data ?? [] })
  const dr = lines.reduce((a, l) => a + Number(l.debit || 0), 0), cr = lines.reduce((a, l) => a + Number(l.credit || 0), 0)
  return (
    <Card title="General ledger balances" actions={<FileUpload label="Import CSV (code, debit, credit)" accept=".csv,.xlsx" onFiles={async ([f]) => {
      const rows = await readSpreadsheet(f)
      const mapped = rows.map((r) => ({ account_id: accounts.find((a) => a.code === String(r.code ?? r.Code ?? '').trim())?.id ?? '', debit: String(r.debit ?? r.Debit ?? ''), credit: String(r.credit ?? r.Credit ?? '') }))
      const missing = mapped.filter((m) => !m.account_id).length
      setLines(mapped.filter((m) => m.account_id)); if (missing) toast.warning(`${missing} row(s) had unknown or control account codes and were skipped`)
    }} />}>
      <div className="mb-3 flex flex-wrap items-end gap-3"><Input label="Balance date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><Button variant="ghost" onClick={() => downloadTemplate('opening_gl', ['code', 'debit', 'credit'], ['1010', '5000.00', ''], 'csv')}>Download template</Button></div>
      <table className="w-full text-sm"><thead className="text-xs uppercase text-fg-muted"><tr><th className="text-left">Account</th><th className="w-32 text-right">Debit</th><th className="w-32 text-right">Credit</th><th /></tr></thead>
        <tbody>{lines.map((l, i) => <tr key={i}><td className="py-1"><Select aria-label="Account" value={l.account_id} placeholder="Choose account" onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, account_id: e.target.value } : x)))} options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} /></td>
          <td><input aria-label="Debit" className="input h-9 text-right" value={l.debit} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, debit: e.target.value } : x)))} /></td>
          <td><input aria-label="Credit" className="input h-9 text-right" value={l.credit} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, credit: e.target.value } : x)))} /></td>
          <td><Button size="sm" variant="ghost" aria-label="Remove" icon={<Trash2 className="h-4 w-4" />} onClick={() => setLines(lines.filter((_, j) => j !== i))} /></td></tr>)}</tbody></table>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><Button size="sm" variant="outline" onClick={() => setLines([...lines, { account_id: '', debit: '', credit: '' }])}>Add line</Button>
        <span className="text-sm">Debits {formatMoney(dr.toFixed(2))} · Credits {formatMoney(cr.toFixed(2))} · difference {formatMoney(Math.abs(dr - cr).toFixed(2))} goes to Opening Balance Equity</span>
        {can('finance.post') && <Button loading={busy} disabled={!working || !lines.some((l) => l.account_id)} onClick={async () => {
          setBusy(true)
          try { await rpc('post_opening_balances', { p_branch: working!, p_date: date, p_lines: lines.filter((l) => l.account_id).map((l) => ({ account_id: l.account_id, debit: Number(l.debit || 0), credit: Number(l.credit || 0) })) as never }); toast.success('Opening balances posted'); setLines([{ account_id: '', debit: '', credit: '' }]) } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
        }}>Post opening balances</Button>}</div>
      <p className="mt-2 text-xs text-fg-muted">Receivables, payables and inventory are control accounts: enter them on the Customer, Vendor and Opening stock tabs so the sub-ledgers agree with the GL.</p>
    </Card>
  )
}

function PartyOpening({ kind }: { kind: 'customer' | 'vendor' }) {
  const { can } = useSession()
  const working = useWorkingBranch()
  const [date, setDate] = useState(todayIso())
  const [rows, setRows] = useState<{ code: string; amount: string; ref: string; due: string }[]>([])
  const [busy, setBusy] = useState(false)
  const table = kind === 'customer' ? 'customers' : 'vendors'
  return (
    <Card title={kind === 'customer' ? 'Customer opening balances (what they owe you)' : 'Vendor opening balances (what you owe them)'} actions={<FileUpload label="Import CSV (code, amount, ref, due)" accept=".csv,.xlsx" onFiles={async ([f]) => setRows((await readSpreadsheet(f)).map((r) => ({ code: String(r.code ?? ''), amount: String(r.amount ?? ''), ref: String(r.ref ?? 'Opening balance'), due: String(r.due ?? '') })))} />}>
      <div className="mb-3 flex flex-wrap items-end gap-3"><Input label="Balance date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><Button variant="ghost" onClick={() => downloadTemplate(`opening_${table}`, ['code', 'amount', 'ref', 'due'], [kind === 'customer' ? 'CUS-0001' : 'VEN-001', '1500.00', 'OLD-INV-123', todayIso()], 'csv')}>Download template</Button>
        <Button variant="outline" onClick={() => setRows([...rows, { code: '', amount: '', ref: 'Opening balance', due: '' }])}>Add row</Button></div>
      {rows.length > 0 && <table className="w-full text-sm"><thead className="text-xs uppercase text-fg-muted"><tr><th className="text-left">{kind} code</th><th className="text-right">Amount</th><th className="text-left">Reference (old invoice no.)</th><th className="text-left">Due date</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{(['code', 'amount', 'ref', 'due'] as const).map((k) => <td key={k} className="py-1 pr-2"><input aria-label={k} type={k === 'due' ? 'date' : 'text'} className={`input h-9 ${k === 'amount' ? 'text-right' : ''}`} value={r[k]} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} /></td>)}</tr>)}</tbody></table>}
      <p className="mt-2 text-xs text-fg-muted">Enter one row per open {kind === 'customer' ? 'invoice' : 'bill'} so aging stays accurate. {kind === 'customer' ? 'A negative amount records a credit balance (advance).' : ''}</p>
      {can('finance.post') && rows.length > 0 && <Button className="mt-3" loading={busy} onClick={async () => {
        setBusy(true)
        let ok = 0
        try {
          const { data: parties } = await supabase.from(table).select('id, code').in('code', rows.map((r) => r.code.trim()))
          for (const r of rows) {
            const party = (parties ?? []).find((p) => p.code === r.code.trim())
            if (!party) { toast.error(`Unknown ${kind} code ${r.code}`); continue }
            if (kind === 'customer') await rpc('post_customer_opening_balance', { p_customer: party.id, p_branch: working!, p_amount: Number(r.amount), p_date: date, p_ref: r.ref, p_due: (r.due || null) as string })
            else await rpc('post_vendor_opening_balance', { p_vendor: party.id, p_branch: working!, p_amount: Number(r.amount), p_date: date, p_ref: r.ref, p_due: (r.due || null) as string })
            ok += 1
          }
          toast.success(`${ok} opening balance(s) posted`); setRows([])
        } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
      }}>Post {rows.length} balance(s)</Button>}
    </Card>
  )
}
