import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Upload, Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError, rpc } from '@/lib/rpc'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate } from '@/lib/format'
import { readSpreadsheet } from '@/lib/export'
import { Badge, Button, Card, DefinitionList, EmptyState, FileUpload, Input, Modal, PageHeader, Select, StatCard } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

interface StmtLine { txn_date: string; description: string; reference: string; debit: number; credit: number }

/** Parse a bank CSV/XLSX: needs Date, Description, Reference and either Debit/Credit or a signed Amount column. */
function normalise(rows: Row[]): StmtLine[] {
  const pick = (r: Row, ...names: string[]) => { const k = Object.keys(r).find((x) => names.includes(x.trim().toLowerCase())); return k ? r[k] : undefined }
  const num = (v: unknown) => Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0
  const date = (v: unknown) => { const s = String(v ?? '').trim(); const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s.slice(0, 10) }
  return rows.map((r) => {
    const amount = pick(r, 'amount')
    const debit = amount !== undefined ? Math.max(-num(amount), 0) : num(pick(r, 'debit', 'withdrawal', 'withdrawals', 'dr'))
    const credit = amount !== undefined ? Math.max(num(amount), 0) : num(pick(r, 'credit', 'deposit', 'deposits', 'cr'))
    return { txn_date: date(pick(r, 'date', 'txn date', 'transaction date', 'value date')), description: String(pick(r, 'description', 'narration', 'details') ?? ''), reference: String(pick(r, 'reference', 'ref', 'cheque no') ?? ''), debit, credit }
  }).filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.txn_date) && (l.debit || l.credit))
}

export function BankReconciliationPage() {
  const { app, can } = useSession()
  const working = useWorkingBranch()
  const qc = useQueryClient()
  const [account, setAccount] = useState('')
  const [statementId, setStatementId] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [parsed, setParsed] = useState<StmtLine[]>([])
  const [meta, setMeta] = useState({ from: '', to: '', opening: '', closing: '', file: '' })
  const [matchFor, setMatchFor] = useState<Row | null>(null)
  const [postFor, setPostFor] = useState<Row | null>(null)
  const [postAccount, setPostAccount] = useState('')
  const [postMemo, setPostMemo] = useState('')
  const { data: accounts = [] } = useQuery({ queryKey: ['bank-accounts-rec'], queryFn: async () => (await supabase.from('bank_accounts').select('id, name, gl_account_id, kind').in('kind', ['bank', 'momo', 'card_clearing']).eq('is_active', true)).data ?? [] })
  const acc = accounts.find((a) => a.id === account)
  const { data: statements = [] } = useQuery({ queryKey: ['statements', account], enabled: !!account, queryFn: async () => (await supabase.from('bank_statements').select('*').eq('bank_account_id', account).order('statement_to', { ascending: false })).data ?? [] })
  const stmt = statements.find((s) => s.id === statementId) ?? statements[0]
  const { data: lines = [], refetch } = useQuery({ queryKey: ['statement-lines', stmt?.id], enabled: !!stmt, queryFn: async () => (await supabase.from('bank_statement_lines').select('*').eq('statement_id', stmt!.id).order('txn_date')).data ?? [] })
  const { data: bookLines = [] } = useQuery({
    queryKey: ['book-lines', acc?.gl_account_id, stmt?.id], enabled: !!acc && !!stmt,
    queryFn: async () => {
      const { data } = await supabase.from('journal_lines').select('id, doc_date, debit, credit, memo, journals!inner(doc_no, source_no, status)').eq('account_id', acc!.gl_account_id).eq('journals.status', 'posted').lte('doc_date', stmt!.statement_to).order('doc_date', { ascending: false }).limit(500)
      const matched = new Set(lines.map((l) => l.matched_journal_line_id).filter(Boolean))
      return (data ?? []).filter((d) => !matched.has(d.id))
    },
  })
  const { data: recs = [] } = useQuery({ queryKey: ['recs', stmt?.id], enabled: !!stmt, queryFn: async () => (await supabase.from('reconciliations').select('*').eq('statement_id', stmt!.id).order('completed_at', { ascending: false })).data ?? [] })
  const { data: glAccounts = [] } = useQuery({ queryKey: ['acc-postable-nc'], queryFn: async () => (await supabase.from('accounts').select('id, code, name').eq('is_postable', true).is('control_type', null).order('code')).data ?? [] })
  const reload = async () => { await refetch(); await qc.invalidateQueries({ queryKey: ['book-lines'] }) }

  const onFile = async (file: File) => {
    const rows = (await readSpreadsheet(file)) as Row[]
    const ls = normalise(rows)
    if (!ls.length) return toast.error('No transactions found – the file needs Date, Description and Debit/Credit (or Amount) columns')
    setParsed(ls)
    const dates = ls.map((l) => l.txn_date).sort()
    setMeta((m) => ({ ...m, from: dates[0], to: dates[dates.length - 1], file: file.name }))
  }
  const saveImport = async () => {
    const { data: s, error } = await supabase.from('bank_statements').insert({ org_id: app!.org!.id, branch_id: working, bank_account_id: account, statement_from: meta.from, statement_to: meta.to, opening_balance: Number(meta.opening || 0), closing_balance: Number(meta.closing || 0), file_name: meta.file }).select('id').single()
    if (error) return toast.error(friendlyError(error))
    const { error: e2 } = await supabase.from('bank_statement_lines').insert(parsed.map((l) => ({ ...l, org_id: app!.org!.id, statement_id: s.id })) as never)
    if (e2) return toast.error(friendlyError(e2))
    const n = (await rpc('auto_match_statement', { p_statement: s.id })) as unknown as number
    toast.success(`${parsed.length} lines imported · ${n} matched automatically`)
    setImportOpen(false); setParsed([]); setStatementId(s.id); await qc.invalidateQueries({ queryKey: ['statements', account] })
  }
  const unmatched = lines.filter((l) => l.status === 'unmatched')

  return (
    <div className="space-y-4">
      <PageHeader title="Bank reconciliation" subtitle="Import the statement, auto-match by amount and date, match or post the rest, then complete."
        actions={<div className="flex flex-wrap gap-2"><Select aria-label="Account" value={account} onChange={(e) => { setAccount(e.target.value); setStatementId('') }} placeholder="Choose account" options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
          {statements.length > 0 && <Select aria-label="Statement" value={stmt?.id ?? ''} onChange={(e) => setStatementId(e.target.value)} options={statements.map((s) => ({ value: s.id, label: `${formatDate(s.statement_from)} – ${formatDate(s.statement_to)}${s.status === 'reconciled' ? ' ✓' : ''}` }))} />}
          {account && can('finance.bank_rec') && <Button icon={<Upload className="h-4 w-4" />} onClick={() => setImportOpen(true)}>Import statement</Button>}</div>} />
      {!account ? <EmptyState title="Choose a bank, MoMo or card account" /> : !stmt ? <EmptyState title="No statements yet" message="Import a CSV or Excel statement from your bank." /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Statement closing balance" value={formatMoney(String(stmt.closing_balance))} />
            <StatCard label="Lines matched" value={`${lines.length - unmatched.length} / ${lines.length}`} />
            <StatCard label="Unmatched book entries" value={String(bookLines.length)} />
            <StatCard label="Last difference" value={recs[0] ? formatMoney(String(recs[0].difference)) : '—'} tone={recs[0] && Number(recs[0].difference) !== 0 ? 'danger' : 'default'} />
          </div>
          <div className="flex justify-end gap-2">
            {can('finance.bank_rec') && <Button variant="outline" icon={<Wand2 className="h-4 w-4" />} onClick={async () => { const n = (await rpc('auto_match_statement', { p_statement: stmt.id })) as unknown as number; toast.success(`${n} matched`); await reload() }}>Auto-match</Button>}
            {can('finance.bank_rec') && <Button onClick={async () => { try { const r = (await rpc('complete_reconciliation', { p_statement: stmt.id })) as unknown as Row; toast[Number(r.difference) === 0 ? 'success' : 'warning'](Number(r.difference) === 0 ? 'Reconciled – no difference' : `Difference of ${formatMoney(String(r.difference))} – check unmatched items`); await qc.invalidateQueries({ queryKey: ['recs'] }); await qc.invalidateQueries({ queryKey: ['statements'] }) } catch (e) { toast.error((e as Error).message) } }}>Complete reconciliation</Button>}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Statement lines" bodyClassName="max-h-[60vh] overflow-y-auto p-0">
              <table className="w-full text-sm"><thead className="sticky top-0 bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-2 py-2 text-left">Date</th><th className="px-2 py-2 text-left">Details</th><th className="px-2 py-2 text-right">Out</th><th className="px-2 py-2 text-right">In</th><th className="px-2 py-2" /></tr></thead>
                <tbody>{lines.map((l) => <tr key={l.id} className="border-t border-border"><td className="px-2 py-1.5">{formatDate(l.txn_date)}</td><td className="px-2">{l.description}<div className="text-xs text-fg-muted">{l.reference}</div></td>
                  <td className="num px-2">{Number(l.debit) ? formatMoney(String(l.debit)) : ''}</td><td className="num px-2">{Number(l.credit) ? formatMoney(String(l.credit)) : ''}</td>
                  <td className="px-2 text-right">{l.status === 'unmatched' && can('finance.bank_rec') ? <span className="flex justify-end gap-1"><Button size="sm" variant="outline" onClick={() => setMatchFor(l as unknown as Row)}>Match</Button><Button size="sm" variant="ghost" onClick={() => { setPostAccount(''); setPostMemo(l.description ?? ''); setPostFor(l as unknown as Row) }}>Post</Button>
                    <Button size="sm" variant="ghost" onClick={async () => { await supabase.from('bank_statement_lines').update({ status: 'ignored' }).eq('id', l.id); await reload() }}>Ignore</Button></span> : <Badge tone={l.status === 'matched' ? 'green' : l.status === 'posted' ? 'teal' : 'gray'}>{l.status}</Badge>}</td></tr>)}</tbody></table>
            </Card>
            <Card title="Unmatched book entries (deposits in transit / unpresented payments)" bodyClassName="max-h-[60vh] overflow-y-auto p-0">
              <table className="w-full text-sm"><tbody>{bookLines.map((b) => <tr key={b.id} className="border-t border-border"><td className="px-2 py-1.5">{formatDate(b.doc_date)}</td><td className="px-2">{(b.journals as { source_no: string | null; doc_no: string }).source_no ?? (b.journals as { doc_no: string }).doc_no}<div className="text-xs text-fg-muted">{b.memo}</div></td>
                <td className="num px-2">{Number(b.debit) ? formatMoney(String(b.debit)) : ''}</td><td className="num px-2">{Number(b.credit) ? `(${formatMoney(String(b.credit))})` : ''}</td></tr>)}</tbody></table>
            </Card>
          </div>
          {recs.length > 0 && <Card title="Reconciliation history"><DefinitionList columns={4} items={[{ label: 'As of', value: formatDate(recs[0].as_of) }, { label: 'Book balance', value: formatMoney(String(recs[0].book_balance)) }, { label: 'Deposits in transit', value: formatMoney(String(recs[0].uncleared_receipts)) }, { label: 'Unpresented payments', value: formatMoney(String(recs[0].uncleared_payments)) }]} /></Card>}
        </>
      )}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import bank statement" size="lg" footer={<Button disabled={!parsed.length} onClick={() => void saveImport()}>Import {parsed.length} lines</Button>}>
        <div className="space-y-3">
          <FileUpload label="Choose CSV or Excel file" accept=".csv,.xlsx,.xls" onFiles={([f]) => void onFile(f)} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Input label="From" type="date" value={meta.from} onChange={(e) => setMeta({ ...meta, from: e.target.value })} /><Input label="To" type="date" value={meta.to} onChange={(e) => setMeta({ ...meta, to: e.target.value })} />
            <Input label="Opening balance" inputMode="decimal" value={meta.opening} onChange={(e) => setMeta({ ...meta, opening: e.target.value })} /><Input label="Closing balance" inputMode="decimal" value={meta.closing} onChange={(e) => setMeta({ ...meta, closing: e.target.value })} /></div>
          {parsed.length > 0 && <div className="max-h-60 overflow-y-auto text-xs"><table className="w-full">{parsed.slice(0, 50).map((l, i) => <tr key={i} className="border-t border-border"><td>{l.txn_date}</td><td>{l.description}</td><td className="text-right">{l.debit || ''}</td><td className="text-right">{l.credit || ''}</td></tr>)}</table></div>}
        </div>
      </Modal>
      <Modal open={!!matchFor} onClose={() => setMatchFor(null)} title="Match to a book entry" size="lg">
        <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto text-sm">{bookLines.filter((b) => (Number(matchFor?.credit) > 0 ? Number(b.debit) > 0 : Number(b.credit) > 0)).map((b) => {
          const exact = Number(matchFor?.credit || matchFor?.debit) === Number(b.debit || b.credit)
          return <li key={b.id} className={`flex items-center justify-between gap-2 py-2 ${exact ? 'font-semibold' : ''}`}><span>{formatDate(b.doc_date)} · {(b.journals as { source_no: string | null }).source_no} · {b.memo}</span><span className="flex items-center gap-2">{formatMoney(String(Number(b.debit) || Number(b.credit)))}<Button size="sm" onClick={async () => { try { await rpc('match_statement_line', { p_line: matchFor!.id as string, p_journal_line: b.id }); setMatchFor(null); await reload() } catch (e) { toast.error((e as Error).message) } }}>Match</Button></span></li>
        })}</ul>
      </Modal>
      <Modal open={!!postFor} onClose={() => setPostFor(null)} title="Post bank-only item (charges, interest, direct debits)" size="sm" footer={<Button disabled={!postAccount} onClick={async () => { try { await rpc('post_statement_line', { p_line: postFor!.id as string, p_account: postAccount, p_memo: postMemo }); setPostFor(null); await reload(); toast.success('Posted') } catch (e) { toast.error((e as Error).message) } }}>Post</Button>}>
        <div className="space-y-3"><Select label="Account" value={postAccount} onChange={(e) => setPostAccount(e.target.value)} placeholder="e.g. 6510 Bank charges" options={glAccounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} /><Input label="Memo" value={postMemo} onChange={(e) => setPostMemo(e.target.value)} /></div>
      </Modal>
    </div>
  )
}
