import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { asPosting, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { addDaysIso, formatDate, formatDateTime, todayIso } from '@/lib/format'
import { Badge, Button, Card, DataTable, DocumentStatusPill, Input, Modal, PageHeader, Select, Textarea, type Column } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

export function ReceiptList() {
  const { branchId } = useSession()
  const navigate = useNavigate()
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'receipts', select: '*, customers(display_name)', search: ['doc_no', 'reference'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Receipt', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' },
    { key: 'doc_date', header: 'Date', sortable: true, cell: (r) => formatDate(r.doc_date as string) },
    { key: 'customer', header: 'Customer', cell: (r) => String((r.customers as Row | null)?.display_name ?? ''), mobile: 'subtitle' },
    { key: 'receipt_type', header: 'Type', cell: (r) => <Badge tone={r.receipt_type === 'advance' ? 'purple' : r.receipt_type === 'reversal' ? 'red' : 'gray'}>{String(r.receipt_type)}</Badge> },
    { key: 'method', header: 'Method' },
    { key: 'reference', header: 'Reference' },
    { key: 'amount', header: 'Amount', align: 'right', sortable: true, cell: (r) => formatMoney(String(r.amount)), mobile: 'meta' },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.reversed_by_id ? 'reversed' : (r.status as string)} /> },
  ]
  return (
    <div>
      <PageHeader title="Customer receipts" subtitle="Cheques post here only when they clear." actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/payments/receipts/new')}>Receive payment</Button>} />
      <DataTable<Row> id="receipts" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Receipts" rowLink={(r) => `/app/payments/receipts/${r.id as string}`}
        filters={[{ key: 'method', label: 'Method', type: 'select', options: ['cash', 'momo', 'card', 'bank_transfer', 'cheque'].map((m) => ({ value: m, label: m.replace('_', ' ') })) },
          { key: 'receipt_type', label: 'Type', type: 'select', options: [{ value: 'payment', label: 'Payment' }, { value: 'advance', label: 'Advance' }, { value: 'reversal', label: 'Reversal' }] },
          { key: 'doc_date__from', label: 'From', type: 'date' }, { key: 'doc_date__to', label: 'To', type: 'date' }]} />
    </div>
  )
}

/** Advances: received before any invoice (Customer Advances liability), applied later, refundable with approval. */
export function AdvancesPage() {
  const { branchId, can } = useSession()
  const qc = useQueryClient()
  const [apply, setApply] = useState<Row | null>(null)
  const [refund, setRefund] = useState<Row | null>(null)
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'v_customer_advances', select: '*', search: ['doc_no'], branchCol: 'branch_id', branchId, base: (q) => q.gt('balance', 0), defaultSort: { key: 'doc_date', dir: 'desc' } }), [branchId])
  const { data: names = {} } = useQuery({ queryKey: ['cust-names'], queryFn: async () => Object.fromEntries(((await supabase.from('customers').select('id, display_name').limit(10000)).data ?? []).map((c) => [c.id, c.display_name])) as Record<string, string> })
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Receipt', mobile: 'title' },
    { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) },
    { key: 'customer_id', header: 'Customer', cell: (r) => names[r.customer_id as string] ?? '', mobile: 'subtitle' },
    { key: 'amount', header: 'Received', align: 'right', cell: (r) => formatMoney(String(r.amount)) },
    { key: 'applied', header: 'Applied', align: 'right', cell: (r) => formatMoney(String(r.applied)) },
    { key: 'refunded', header: 'Refunded', align: 'right', cell: (r) => formatMoney(String(r.refunded)) },
    { key: 'balance', header: 'Balance', align: 'right', cell: (r) => formatMoney(String(r.balance)), mobile: 'meta' },
    { key: 'actions', header: '', cell: (r) => can('payments.post') && <span className="flex gap-1"><Button size="sm" onClick={(e) => { e.stopPropagation(); setApply(r) }}>Apply</Button>{can('advances.refund') && <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setRefund(r) }}>Refund</Button>}</span> },
  ]
  return (
    <div>
      <PageHeader title="Customer advances" />
      <DataTable<Row> id="advances" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Customer advances" />
      {apply && <ApplyAdvance adv={apply} onClose={() => { setApply(null); void qc.invalidateQueries({ queryKey: ['dt', 'advances'] }) }} />}
      {refund && <RefundAdvance adv={refund} onClose={() => { setRefund(null); void qc.invalidateQueries({ queryKey: ['dt', 'advances'] }) }} />}
    </div>
  )
}

function ApplyAdvance({ adv, onClose }: { adv: Row; onClose: () => void }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const { data: invoices = [] } = useQuery({ queryKey: ['open-inv', adv.customer_id], queryFn: async () => (await supabase.from('v_invoice_balances').select('*').eq('customer_id', adv.customer_id as string).gt('balance_due', 0).order('due_date')).data ?? [] })
  return (
    <Modal open onClose={onClose} title={`Apply advance ${String(adv.doc_no)} (balance ${formatMoney(String(adv.balance))})`}
      footer={<Button onClick={async () => {
        try {
          for (const [inv, amt] of Object.entries(amounts)) if (Number(amt) > 0) await rpc('apply_advance', { p_customer: adv.customer_id as string, p_invoice: inv, p_amount: Number(amt) })
          toast.success('Advance applied (Dr Customer Advances / Cr AR)')
          onClose()
        } catch (e) { toast.error((e as Error).message) }
      }}>Apply</Button>}>
      {invoices.length === 0 ? <p className="text-sm">No open invoices for this customer.</p> : (
        <table className="w-full text-sm"><thead className="text-xs uppercase text-fg-muted"><tr><th className="text-left">Invoice</th><th className="text-left">Due</th><th className="text-right">Balance</th><th className="w-32 text-right">Apply</th></tr></thead>
          <tbody>{invoices.map((i) => <tr key={i.invoice_id} className="border-t border-border"><td className="py-1">{i.doc_no}</td><td>{formatDate(i.due_date)}</td><td className="num">{formatMoney(String(i.balance_due))}</td>
            <td><input className="input h-9 text-right" inputMode="decimal" value={amounts[i.invoice_id!] ?? ''} onChange={(e) => setAmounts((a) => ({ ...a, [i.invoice_id!]: e.target.value }))} /></td></tr>)}</tbody></table>
      )}
    </Modal>
  )
}

function RefundAdvance({ adv, onClose }: { adv: Row; onClose: () => void }) {
  const [amount, setAmount] = useState(String(adv.balance))
  const [method, setMethod] = useState('cash')
  const [reason, setReason] = useState('')
  return (
    <Modal open onClose={onClose} title={`Refund advance ${String(adv.doc_no)}`} size="sm"
      footer={<Button variant="danger" onClick={async () => {
        try {
          const r = asPosting(await rpc('refund_advance', { p_receipt: adv.receipt_id as string, p_amount: Number(amount), p_method: method as never, p_bank_account: null as unknown as string, p_reason: reason }))
          if (r.status === 'approval_required') toast.warning('Refund sent for approval')
          else toast.success('Advance refunded')
          onClose()
        } catch (e) { toast.error((e as Error).message) }
      }}>Refund</Button>}>
      <div className="space-y-3">
        <Input label="Amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <Select label="Method" value={method} onChange={(e) => setMethod(e.target.value)} options={[{ value: 'cash', label: 'Cash' }, { value: 'momo', label: 'MoMo' }, { value: 'bank_transfer', label: 'Bank transfer' }]} />
        <Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  )
}

/** Hubtel transaction log and settlement reconciliation. */
export function HubtelPage() {
  const { branchId } = useSession()
  const [from, setFrom] = useState(addDaysIso(todayIso(), -30))
  const [to, setTo] = useState(todayIso())
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'hubtel_transactions', search: ['client_reference', 'hubtel_transaction_id', 'phone'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const { data: summary = [] } = useQuery({
    queryKey: ['hubtel-settlement', branchId, from, to],
    queryFn: async () => {
      let q = supabase.from('hubtel_transactions').select('created_at, status, amount, fees').gte('created_at', from).lte('created_at', `${to}T23:59:59`)
      if (branchId) q = q.eq('branch_id', branchId)
      const rows = (await q).data ?? []
      const by = new Map<string, { day: string; count: number; gross: number; fees: number; failed: number }>()
      for (const r of rows) {
        const day = r.created_at.slice(0, 10)
        const e = by.get(day) ?? { day, count: 0, gross: 0, fees: 0, failed: 0 }
        if (r.status === 'success') { e.count += 1; e.gross += Number(r.amount); e.fees += Number(r.fees) } else if (r.status !== 'pending') e.failed += 1
        by.set(day, e)
      }
      return [...by.values()].sort((a, b) => b.day.localeCompare(a.day))
    },
  })
  const cols: Column<Row>[] = [
    { key: 'created_at', header: 'Time', cell: (r) => formatDateTime(r.created_at as string) },
    { key: 'client_reference', header: 'Client reference', mobile: 'title' },
    { key: 'kind', header: 'Kind' },
    { key: 'phone', header: 'Phone', mobile: 'subtitle' },
    { key: 'amount', header: 'Amount', align: 'right', cell: (r) => formatMoney(String(r.amount)), mobile: 'meta' },
    { key: 'fees', header: 'Fees', align: 'right', cell: (r) => formatMoney(String(r.fees)) },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
    { key: 'hubtel_transaction_id', header: 'Hubtel ID', hiddenByDefault: true },
    { key: 'callbacks_count', header: 'Callbacks', align: 'right', hiddenByDefault: true },
    { key: 'error', header: 'Error', hiddenByDefault: true },
  ]
  return (
    <div className="space-y-4">
      <PageHeader title="Hubtel transactions" subtitle="Callbacks post receipts idempotently; fees post to Hubtel Charges." />
      <Card title="Settlement reconciliation" actions={<div className="flex gap-2"><Input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} /></div>} bodyClassName="p-0">
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Day</th><th className="px-3 py-2 text-right">Successful</th><th className="px-3 py-2 text-right">Gross</th><th className="px-3 py-2 text-right">Fees</th><th className="px-3 py-2 text-right">Expected settlement</th><th className="px-3 py-2 text-right">Failed</th></tr></thead>
          <tbody>{summary.map((s) => <tr key={s.day} className="border-t border-border"><td className="px-3 py-1.5">{formatDate(s.day)}</td><td className="num px-3">{s.count}</td><td className="num px-3">{formatMoney(s.gross.toFixed(2))}</td><td className="num px-3">{formatMoney(s.fees.toFixed(2))}</td><td className="num px-3 font-semibold">{formatMoney((s.gross - s.fees).toFixed(2))}</td><td className="num px-3">{s.failed}</td></tr>)}</tbody></table>
        <p className="p-3 text-xs text-fg-muted">Compare “Expected settlement” with the amounts Hubtel pays into your bank; differences show as unmatched lines in bank reconciliation.</p>
      </Card>
      <DataTable<Row> id="hubtel" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Hubtel transactions"
        filters={[{ key: 'status', label: 'Status', type: 'select', options: ['pending', 'success', 'failed', 'expired'].map((s) => ({ value: s, label: s })) }]} />
    </div>
  )
}
