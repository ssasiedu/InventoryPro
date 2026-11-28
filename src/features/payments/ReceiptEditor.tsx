import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { asPosting, rpc } from '@/lib/rpc'
import { searchTable } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatAmount, formatMoney, minP, sum, toDecimalString, toPesewas } from '@/lib/money'
import { formatDate, todayIso } from '@/lib/format'
import { Button, Card, Checkbox, Combobox, ConfirmDialog, DefinitionList, DocumentStatusPill, Input, PageHeader, PrintDialog, Select, SkeletonRows, Textarea, type PrintDoc } from '@/components/ui'

/** Customer receipt with allocation to open invoices (oldest first or manual). Unallocated remainder becomes customer credit. */
export function ReceiptEditor() {
  const { id } = useParams()
  const isNew = id === 'new'
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { can, app } = useSession()
  const working = useWorkingBranch()
  const [customerId, setCustomerId] = useState<string | null>(params.get('customer'))
  const [customerName, setCustomerName] = useState<string>('')
  const [method, setMethod] = useState('cash')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [bankAccount, setBankAccount] = useState('')
  const [date, setDate] = useState(todayIso())
  const [advance, setAdvance] = useState(false)
  const [notes, setNotes] = useState('')
  const [alloc, setAlloc] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [reverseOpen, setReverseOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)

  const { data: receipt, refetch } = useQuery({
    queryKey: ['receipt', id], enabled: !isNew,
    queryFn: async () => (await supabase.from('receipts').select('*, customers(display_name, phone), receipt_allocations(*, sales_invoices(doc_no))').eq('id', id!).single()).data,
  })
  const { data: openInvoices = [] } = useQuery({
    queryKey: ['open-invoices', customerId], enabled: !!customerId && isNew,
    queryFn: async () => (await supabase.from('v_invoice_balances').select('*').eq('customer_id', customerId!).gt('balance_due', 0).order('due_date')).data ?? [],
  })
  const { data: accounts = [] } = useQuery({
    queryKey: ['deposit-accounts', working], queryFn: async () => (await supabase.from('bank_accounts').select('id, name, kind, branch_id').eq('is_active', true).or(`branch_id.eq.${working},branch_id.is.null`)).data ?? [],
  })
  useEffect(() => {
    const inv = params.get('invoice')
    if (inv && openInvoices.length) {
      const i = openInvoices.find((x) => x.invoice_id === inv)
      if (i) { setAlloc({ [inv]: String(i.balance_due) }); setAmount(String(i.balance_due)) }
    }
  }, [openInvoices, params])
  useEffect(() => {
    if (customerId && !customerName) void supabase.from('customers').select('display_name').eq('id', customerId).single().then(({ data }) => setCustomerName(data?.display_name ?? ''))
  }, [customerId, customerName])

  const autoAllocate = () => {
    let left = toPesewas(amount || '0')
    const next: Record<string, string> = {}
    for (const i of openInvoices) {
      if (left <= 0n) break
      const a = minP(left, toPesewas(String(i.balance_due)))
      next[i.invoice_id!] = toDecimalString(a)
      left -= a
    }
    setAlloc(next)
  }
  const allocated = sum(Object.values(alloc).map((v) => { try { return toPesewas(v || '0') } catch { return 0n } }))
  const remainder = toPesewas(amount || '0') - allocated

  const save = async (andPost: boolean) => {
    if (!customerId) return toast.error('Choose a customer')
    if (!(Number(amount) > 0)) return toast.error('Enter the amount received')
    if (remainder < 0n) return toast.error('Allocations are more than the amount received')
    setBusy(true)
    try {
      const allocations = advance ? [] : Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([invoice_id, a]) => ({ invoice_id, amount: a }))
      const draft = (await rpc('save_receipt', { p: { branch_id: working, customer_id: customerId, method, amount, reference, bank_account_id: bankAccount || null, doc_date: date, is_advance: advance, notes, allocations } as never })) as unknown as { id: string }
      if (!andPost) { toast.success('Draft saved'); navigate(`/app/payments/receipts/${draft.id}`, { replace: true }); return }
      const r = asPosting(await rpc('post_receipt', { p_id: draft.id }))
      toast.success(`Receipt ${r.doc_no} posted${Number(r.unallocated) > 0 ? ` · ${formatMoney(String(r.unallocated))} left as customer credit` : ''}`)
      await qc.invalidateQueries({ queryKey: ['dt', 'receipts'] })
      navigate(`/app/payments/receipts/${r.id}`, { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const printDoc: PrintDoc | null = useMemo(() => receipt && app?.org ? {
    title: 'Official Receipt', docNo: receipt.doc_no ?? 'DRAFT', date: receipt.doc_date,
    company: { name: app.org.trading_name ?? app.org.legal_name, tin: app.org.tin, logo: app.org.logo_light_path, phone: app.org.phone },
    party: { label: 'Received from', name: String((receipt.customers as { display_name: string } | null)?.display_name ?? '') },
    extraMeta: [{ label: 'Method', value: receipt.method.replace('_', ' ') }, ...(receipt.reference ? [{ label: 'Reference', value: receipt.reference }] : [])],
    lines: ((receipt.receipt_allocations as { amount: number; sales_invoices: { doc_no: string } | null; is_reversed: boolean }[]) ?? []).filter((a) => !a.is_reversed).map((a) => ({ description: `Payment for ${a.sales_invoices?.doc_no ?? ''}`, amount: String(a.amount) })),
    totals: { grandTotal: String(receipt.amount) },
    footer: receipt.receipt_type === 'advance' ? 'Advance payment – held on account.' : 'Thank you for your payment.', signatures: ['Received by'],
  } : null, [receipt, app?.org])

  if (!isNew) {
    if (!receipt) return <SkeletonRows />
    const allocs = (receipt.receipt_allocations as { id: string; amount: number; invoice_id: string; is_reversed: boolean; is_advance_application: boolean; sales_invoices: { doc_no: string } | null }[]) ?? []
    return (
      <div className="space-y-4">
        <PageHeader title={`Receipt ${receipt.doc_no ?? 'Draft'}`} crumbs={[{ label: 'Receipts', to: '/app/payments/receipts' }, { label: receipt.doc_no ?? 'Draft' }]}
          status={<DocumentStatusPill status={receipt.reversed_by_id ? 'reversed' : receipt.status} />}
          actions={<>
            {receipt.status === 'draft' && can('payments.post') && <Button loading={busy} onClick={async () => { setBusy(true); try { const r = asPosting(await rpc('post_receipt', { p_id: receipt.id })); toast.success(`Posted ${r.doc_no}`); navigate(`/app/payments/receipts/${r.id}`, { replace: true }) } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) } }}>Post</Button>}
            {receipt.status === 'posted' && receipt.receipt_type === 'payment' && !receipt.reversed_by_id && can('payments.post') && <Button variant="outline" onClick={async () => { try { const r = (await rpc('allocate_receipt', { p_id: receipt.id })) as unknown as { allocations: number }; toast.success(`${r.allocations} allocation(s) made`); await refetch() } catch (e) { toast.error((e as Error).message) } }}>Allocate remainder (oldest first)</Button>}
            {receipt.status === 'posted' && !receipt.reversed_by_id && receipt.receipt_type !== 'reversal' && can('payments.reverse') && <Button variant="danger" onClick={() => setReverseOpen(true)}>Reverse</Button>}
            {receipt.status === 'posted' && <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => setPrintOpen(true)}>Print</Button>}
          </>} />
        <Card>
          <DefinitionList columns={4} items={[
            { label: 'Customer', value: <Link className="text-primary" to={`/app/customers/${receipt.customer_id}`}>{String((receipt.customers as { display_name: string } | null)?.display_name ?? '')}</Link> },
            { label: 'Date', value: formatDate(receipt.doc_date) }, { label: 'Method', value: receipt.method.replace('_', ' ') }, { label: 'Amount', value: formatMoney(String(receipt.amount)) },
            { label: 'Type', value: receipt.receipt_type }, { label: 'Reference', value: receipt.reference }, { label: 'Notes', value: receipt.notes },
            { label: 'Reversal', value: receipt.reversal_reason ?? (receipt.reversal_of_id ? 'This is a reversing receipt' : null) },
          ]} />
        </Card>
        <Card title="Allocations" bodyClassName="p-0">
          <table className="w-full text-sm"><tbody>{allocs.map((a) => <tr key={a.id} className="border-t border-border"><td className="px-3 py-2"><Link className="text-primary" to={`/app/sales/invoices/${a.invoice_id}`}>{a.sales_invoices?.doc_no}</Link>{a.is_reversed && ' (reversed)'}{a.is_advance_application && ' (advance applied)'}</td><td className="num px-3">{formatMoney(String(a.amount))}</td></tr>)}</tbody></table>
          {allocs.length === 0 && <p className="p-3 text-sm text-fg-muted">{receipt.receipt_type === 'advance' ? 'Advance – not yet applied.' : 'Not allocated – held as customer credit.'}</p>}
        </Card>
        <ConfirmDialog open={reverseOpen} onClose={() => setReverseOpen(false)} title="Reverse this receipt?" danger requireReason confirmLabel="Reverse"
          message="A linked reversing receipt is posted and the invoices re-open. Reversals need approval."
          onConfirm={async (reason) => { try { const r = asPosting(await rpc('reverse_receipt', { p_id: receipt.id, p_reason: reason })); toast[r.status === 'approval_required' ? 'warning' : 'success'](r.status === 'approval_required' ? 'Sent for approval' : 'Receipt reversed'); setReverseOpen(false); await refetch() } catch (e) { toast.error((e as Error).message) } }} />
        {printDoc && <PrintDialog open={printOpen} onClose={() => setPrintOpen(false)} doc={printDoc} docType="receipt" branchId={receipt.branch_id} />}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Receive payment" crumbs={[{ label: 'Receipts', to: '/app/payments/receipts' }, { label: 'New' }]} />
      <Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Combobox label="Customer" required value={customerId} valueLabel={customerName} queryKey="receipt-customers" onChange={(v, it) => { setCustomerId(v); setCustomerName(it?.label ?? ''); setAlloc({}) }}
              search={async (q) => (await searchTable('customers', ['display_name', 'phone', 'code'], q, 'id, display_name, code', 20, (x) => x.eq('is_walk_in', false))).map((c) => ({ value: String(c.id), label: String(c.display_name), sublabel: String(c.code) }))} />
          </div>
          <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Select label="Method" value={method} onChange={(e) => setMethod(e.target.value)} options={[{ value: 'cash', label: 'Cash' }, { value: 'momo', label: 'MoMo (manual)' }, { value: 'card', label: 'Card' }, { value: 'bank_transfer', label: 'Bank transfer' }]}
            hint="Cheques: record them in the cheque register – they post when cleared." />
          <Input label="Amount (GH₵)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Input label="Reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          <Select label="Deposit account" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} placeholder="Default for method" options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
          <div className="flex items-end"><Checkbox label="Advance (no invoice yet)" checked={advance} onChange={setAdvance} /></div>
          <Textarea label="Notes" className="sm:col-span-2 lg:col-span-4" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </Card>
      {!advance && customerId && (
        <Card title="Apply to open invoices" actions={<Button size="sm" variant="outline" onClick={autoAllocate}>Auto-allocate oldest first</Button>} bodyClassName="p-0">
          {openInvoices.length === 0 ? <p className="p-4 text-sm text-fg-muted">No open invoices – the amount will be held as customer credit.</p> : (
            <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Invoice</th><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Due</th><th className="px-3 py-2 text-right">Balance</th><th className="w-36 px-3 py-2 text-right">Allocate</th></tr></thead>
              <tbody>{openInvoices.map((i) => <tr key={i.invoice_id} className="border-t border-border"><td className="px-3 py-1.5">{i.doc_no}</td><td className="px-3">{formatDate(i.doc_date)}</td><td className={`px-3 ${Number(i.days_overdue) > 0 ? 'text-red-700' : ''}`}>{formatDate(i.due_date)}</td><td className="num px-3">{formatMoney(String(i.balance_due))}</td>
                <td className="px-3 py-1"><input aria-label={`Allocate to ${String(i.doc_no)}`} className="input h-9 text-right" inputMode="decimal" value={alloc[i.invoice_id!] ?? ''} onChange={(e) => setAlloc((a) => ({ ...a, [i.invoice_id!]: e.target.value }))} /></td></tr>)}</tbody></table>
          )}
          <div className="flex justify-end gap-6 border-t border-border p-3 text-sm"><span>Allocated GH₵ {formatAmount(allocated)}</span><span className={remainder < 0n ? 'text-red-700' : ''}>Unallocated (credit) GH₵ {formatAmount(remainder)}</span></div>
        </Card>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" loading={busy} onClick={() => save(false)}>Save draft</Button>
        {can('payments.post') && <Button loading={busy} onClick={() => save(true)}>Post receipt</Button>}
      </div>
    </div>
  )
}
