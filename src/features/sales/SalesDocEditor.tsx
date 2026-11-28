import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, KeyRound, MessageSquare, Plus, Printer, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useSession, useWorkingBranch } from '@/stores/session'
import { supabase } from '@/lib/supabase'
import { asPosting, rpc } from '@/lib/rpc'
import { searchTable } from '@/lib/table'
import { useDebounce } from '@/hooks/useDebounce'
import { useRealtime } from '@/hooks/useRealtime'
import { formatAmount, formatMoney, mulQty, toPesewas, toDecimalString } from '@/lib/money'
import { publicImageUrl } from '@/lib/storage'
import { addDaysIso, formatDate, todayIso } from '@/lib/format'
import { Badge, Button, Card, Combobox, ConfirmDialog, DefinitionList, DocumentStatusPill, EmptyState, Input, Modal, PageHeader, PrintDialog, Select, SkeletonRows, Textarea, type PrintDoc } from '@/components/ui'
import { ProductPicker, type ProductPick } from '@/features/_framework/DocEditor'
import { AttachmentsPanel, AuditPanel, CommentsPanel } from '@/features/_framework/Panels'
import { MomoPrompt } from '@/features/payments/MomoPrompt'
import { PaymentPanel, paymentTotals, type PaymentRow } from '@/features/payments/PaymentPanel'
import { DirectSmsButton } from '@/features/sms/DirectSms'
import type { Tables } from '@/types/database'

type Kind = 'invoice' | 'proforma'

export interface EditLine {
  key: string
  product_id: string | null
  product_label?: string
  description: string
  bin_id: string | null
  qty: string
  unit_price: string
  tier_price?: string
  price_edited?: boolean
  line_discount: string
  tax_class: string
  serial_tracked?: boolean
  serials: string[]
  thumb?: string | null
}

interface Preview {
  subtotal: number
  line_discount_total: number
  invoice_discount: number
  taxable_total: number
  tax_total: number
  grand_total: number
  taxes: { code: string; name: string; rate: number; amount: number; taxable: number }[]
  lines: { idx: number; net: number; taxable: number }[]
}

const newKey = () => Math.random().toString(36).slice(2)
const blankLine = (bin: string | null): EditLine => ({ key: newKey(), product_id: null, description: '', bin_id: bin, qty: '1', unit_price: '', line_discount: '', tax_class: 'standard', serials: [] })

export function InvoiceEditor() {
  return <SalesDocEditor kind="invoice" />
}
export function ProformaEditor() {
  return <SalesDocEditor kind="proforma" />
}

export function SalesDocEditor({ kind }: { kind: Kind }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'new'
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { can, app, setting } = useSession()
  const working = useWorkingBranch()
  const table = kind === 'invoice' ? 'sales_invoices' : 'proformas'
  const listPath = kind === 'invoice' ? '/app/sales/invoices' : '/app/sales/proformas'

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['sales-doc', kind, id],
    enabled: !isNew,
    queryFn: async () => {
      if (kind === 'invoice') {
        const { data: doc } = await supabase.from('sales_invoices').select('*').eq('id', id!).maybeSingle()
        const { data: lines } = await supabase.from('sales_invoice_lines').select('*, sales_invoice_line_serials(serial_no), products(sku, name, is_serial_tracked, thumb_path)').eq('invoice_id', id!).order('line_no')
        const { data: taxes } = await supabase.from('sales_invoice_taxes').select('*').eq('invoice_id', id!)
        const { data: bal } = await supabase.from('v_invoice_balances').select('*').eq('invoice_id', id!).maybeSingle()
        return { doc: doc as Record<string, unknown> | null, lines: (lines ?? []) as Record<string, unknown>[], taxes: taxes ?? [], balance: bal }
      }
      const { data: doc } = await supabase.from('proformas').select('*').eq('id', id!).maybeSingle()
      const { data: lines } = await supabase.from('proforma_lines').select('*, products(sku, name, is_serial_tracked, thumb_path)').eq('proforma_id', id!).order('line_no')
      return { doc: doc as Record<string, unknown> | null, lines: (lines ?? []) as Record<string, unknown>[], taxes: [], balance: null }
    },
  })
  const doc = data?.doc ?? null
  const branchId = (doc?.branch_id as string) ?? working
  const status = (doc?.status as string) ?? 'draft'
  const editable = isNew || status === 'draft'

  const [customerId, setCustomerId] = useState<string | null>(isNew ? params.get('customer') : null)
  const [docDate, setDocDate] = useState(todayIso())
  const [validUntil, setValidUntil] = useState(addDaysIso(todayIso(), Number(setting('proforma_validity_days', 14))))
  const [termsId, setTermsId] = useState<string>('')
  const [invoiceDiscount, setInvoiceDiscount] = useState('')
  const [notes, setNotes] = useState('')
  const [terms, setTerms] = useState('')
  const [lines, setLines] = useState<EditLine[]>([])
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [payments, setPayments] = useState<PaymentRow[]>([{ method: 'cash', amount: '' }])
  const [momoOpen, setMomoOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [voidOpen, setVoidOpen] = useState(false)

  // hydrate from the loaded document
  useEffect(() => {
    if (!doc) {
      if (isNew) setLines([blankLine(null)])
      return
    }
    setCustomerId(doc.customer_id as string)
    setDocDate(doc.doc_date as string)
    if (doc.valid_until) setValidUntil(doc.valid_until as string)
    setTermsId((doc.payment_terms_id as string) ?? '')
    setInvoiceDiscount(Number(doc.invoice_discount) ? String(doc.invoice_discount) : '')
    setNotes((doc.notes as string) ?? '')
    setTerms((doc.terms as string) ?? '')
    setLines(
      (data?.lines ?? []).map((l) => {
        const p = l.products as { sku: string; name: string; is_serial_tracked: boolean; thumb_path: string | null } | null
        return {
          key: newKey(), product_id: l.product_id as string | null, product_label: p ? `${p.sku} – ${p.name}` : undefined, description: (l.description as string) ?? '',
          bin_id: (l.bin_id as string) ?? null, qty: String(l.qty), unit_price: String(l.unit_price), tier_price: l.tier_price ? String(l.tier_price) : undefined,
          price_edited: Boolean(l.price_overridden), line_discount: Number(l.line_discount) ? String(l.line_discount) : '', tax_class: l.tax_class as string,
          serial_tracked: p?.is_serial_tracked, serials: ((l.sales_invoice_line_serials as { serial_no: string }[] | undefined) ?? []).map((s) => s.serial_no), thumb: p?.thumb_path,
        }
      }),
    )
  }, [doc, data?.lines, isNew])

  // customer, tier, credit and pending cheques
  const { data: customer } = useQuery({
    queryKey: ['customer-mini', customerId],
    enabled: !!customerId,
    queryFn: async () => (await supabase.from('customers').select('*, price_tiers(code, name, tax_inclusive), payment_terms(name, days)').eq('id', customerId!).single()).data,
  })
  const { data: walkIn } = useQuery({
    queryKey: ['walkin', branchId],
    enabled: isNew && !!branchId,
    queryFn: async () => (await supabase.from('customers').select('id').eq('walk_in_branch_id', branchId!).eq('is_walk_in', true).maybeSingle()).data,
  })
  useEffect(() => {
    if (isNew && !customerId && walkIn?.id && kind === 'invoice') setCustomerId(walkIn.id)
  }, [isNew, walkIn, customerId, kind])
  const { data: branch } = useQuery({ queryKey: ['branch', branchId], enabled: !!branchId, queryFn: async () => (await supabase.from('branches').select('*').eq('id', branchId!).single()).data })
  useEffect(() => {
    if (branch?.default_sales_bin_id) setLines((ls) => ls.map((l) => (l.bin_id ? l : { ...l, bin_id: branch.default_sales_bin_id })))
  }, [branch?.default_sales_bin_id])

  const preview = useServerTotals(customerId, docDate, lines, invoiceDiscount)
  const grand = toPesewas(String(preview?.grand_total ?? 0))
  const paidSoFar = toPesewas(String(data?.balance?.paid ?? 0)) + toPesewas(String(data?.balance?.credited ?? 0))
  const due = status === 'posted' ? toPesewas(String(data?.balance?.balance_due ?? 0)) : grand
  const { data: credit } = useQuery({
    queryKey: ['credit', customerId, String(grand)],
    enabled: !!customerId && kind === 'invoice' && !customer?.is_walk_in,
    queryFn: async () => (await rpc('check_credit', { p_customer: customerId!, p_new: Number(toDecimalString(grand)), p_exclude_invoice: (isNew ? null : id) as string })) as unknown as { credit_limit: number; balance: number; pending: number; available: number; exceeds: boolean; mode: string },
  })
  const { data: pendingCheques = [] } = useQuery({
    queryKey: ['pending-cheques', customerId],
    enabled: !!customerId,
    queryFn: async () => (await supabase.from('cheques').select('id, cheque_no, amount, cheque_date, status, drawer_bank').eq('customer_id', customerId!).in('status', ['received', 'deposited'])).data ?? [],
  })
  const { data: limitPct } = useQuery({ queryKey: ['disc-limit', customerId], enabled: !!customerId, queryFn: () => rpc('discount_limit_pct', { p_customer: customerId! }) })
  const { data: termsOptions = [] } = useQuery({ queryKey: ['payment-terms'], queryFn: async () => (await supabase.from('payment_terms').select('id, name, days').order('days')).data ?? [] })

  const payload = () => ({
    id: isNew ? undefined : id, branch_id: branchId, customer_id: customerId, doc_date: docDate, valid_until: kind === 'proforma' ? validUntil : undefined,
    payment_terms_id: termsId || undefined, invoice_discount: invoiceDiscount || 0, notes, terms,
    lines: lines.filter((l) => l.product_id || (l.description && l.unit_price)).map((l) => ({
      product_id: l.product_id, description: l.description, bin_id: l.bin_id, qty: l.qty, line_discount: l.line_discount || 0, serials: l.serials,
      ...(l.price_edited || !l.product_id ? { unit_price: l.unit_price } : {}),
    })),
  })

  const validate = (): string | null => {
    if (!customerId) return 'Choose a customer'
    const real = lines.filter((l) => l.product_id || l.description)
    if (real.length === 0) return 'Add at least one line'
    for (const [i, l] of real.entries()) {
      if (!(Number(l.qty) > 0)) return `Line ${i + 1}: quantity must be more than zero`
      if (kind === 'invoice' && l.serial_tracked && l.serials.length !== Number(l.qty)) return `Line ${i + 1}: enter ${l.qty} serial number(s), one per unit`
    }
    return null
  }

  const save = async (): Promise<string | null> => {
    const err = validate()
    if (err) { toast.error(err); return null }
    setSaving(true)
    try {
      const res = (await rpc(kind === 'invoice' ? 'save_sales_invoice' : 'save_proforma', { p: payload() as never })) as unknown as { id: string }
      await qc.invalidateQueries({ queryKey: ['dt'] })
      if (isNew) navigate(`${listPath}/${res.id}`, { replace: true })
      else await refetch()
      return res.id
    } catch (e) {
      toast.error((e as Error).message)
      return null
    } finally {
      setSaving(false)
    }
  }

  const handlePosting = async (label: string, fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(label)
    try {
      const r = asPosting(await fn())
      if (r.status === 'approval_required') {
        toast.warning(`${r.reason ?? r.message ?? 'Approval required'}. Sent for approval${r.rule === 'DISCOUNT_OVER_LIMIT' ? ' – or ask a manager to enter their PIN.' : '.'}`)
        if (r.rule === 'DISCOUNT_OVER_LIMIT') setPinOpen(true)
      } else {
        toast.success(`${label}: ${r.doc_no ?? 'done'}`)
        after?.()
      }
      await refetch()
      await qc.invalidateQueries({ queryKey: ['dt'] })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const post = async () => {
    const savedId = editable ? await save() : (id as string)
    if (!savedId) return
    await handlePosting('Posted', () => rpc('post_invoice', { p_id: savedId, p_paying_now: 0 }), () => setPrintOpen(true))
  }
  const payAndPost = async () => {
    const err = validate()
    if (err) return toast.error(err)
    const t = paymentTotals(payments, grand)
    if (customer?.is_walk_in && t.paid < grand) return toast.error('Walk-in customers must pay the full amount')
    await handlePosting('Paid and posted', async () => {
      const r = asPosting(await rpc('pos_pay_and_post', {
        p_invoice: payload() as never,
        p_payments: payments.filter((p) => Number(p.amount) > 0).map((p) => ({ method: p.method, amount: p.amount, tendered: p.tendered || p.amount, reference: p.reference })) as never,
      }))
      if (r.id && isNew) navigate(`${listPath}/${r.id}`, { replace: true })
      if (r.change_due && Number(r.change_due) > 0) toast.info(`Change due: ${formatMoney(String(r.change_due))}`, { duration: 10000 })
      return r
    }, () => setPrintOpen(true))
  }

  if (!isNew && isLoading) return <SkeletonRows rows={10} />
  if (!isNew && !doc) return <EmptyState title="Document not found" action={<Link to={listPath} className="text-primary">Back</Link>} />
  const docNo = (doc?.doc_no as string) ?? (isNew ? 'New' : 'Draft')
  const printDoc = buildSalesPrint(kind, doc, lines, preview, data?.taxes ?? [], customer, branch, app?.org ?? null, data?.balance ?? null)
  const discountAllowed = Number(limitPct ?? 0) > 0 || can('sales.discount.approve')
  const subtotalBefore = toPesewas(String(preview?.subtotal ?? 0)) + toPesewas(String(preview?.line_discount_total ?? 0))
  const maxDiscount = (subtotalBefore * BigInt(Math.round(Number(limitPct ?? 0) * 100))) / 10000n

  return (
    <div className="space-y-4 pb-28">
      <PageHeader title={`${kind === 'invoice' ? 'Invoice' : 'Proforma'} ${docNo}`} crumbs={[{ label: kind === 'invoice' ? 'Invoices' : 'Proformas', to: listPath }, { label: docNo }]}
        status={<><DocumentStatusPill status={doc?.voided_at ? 'voided' : status} />{kind === 'proforma' && doc?.response ? <Badge tone={doc.response === 'accepted' ? 'green' : doc.response === 'declined' ? 'red' : 'gray'}>{String(doc.response)}</Badge> : null}{doc?.converted_invoice_id ? <Link className="text-sm text-primary" to={`/app/sales/invoices/${String(doc.converted_invoice_id)}`}>→ invoice</Link> : null}{doc?.proforma_id ? <Link className="text-sm text-primary" to={`/app/sales/proformas/${String(doc.proforma_id)}`}>from proforma</Link> : null}</>} />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <Combobox label="Customer" required disabled={!editable} value={customerId} valueLabel={customer?.display_name ?? undefined} queryKey="customers"
                onChange={(v) => setCustomerId(v)}
                search={async (q) => (await searchTable('customers', ['display_name', 'phone', 'code', 'tin'], q, 'id, display_name, code, phone, is_walk_in, walk_in_branch_id', 20, (x) => x.eq('is_active', true).or(`is_walk_in.eq.false,walk_in_branch_id.eq.${branchId}`).order('display_name')))
                  .map((c) => ({ value: String(c.id), label: String(c.display_name), sublabel: `${String(c.code)} · ${String(c.phone ?? '')}` }))} />
            </div>
            <Input label="Date" type="date" disabled={!editable} value={docDate} onChange={(e) => setDocDate(e.target.value)} />
            {kind === 'invoice' ? (
              <Select label="Payment terms" disabled={!editable || !!customer?.is_walk_in} value={termsId || customer?.payment_terms_id || ''} onChange={(e) => setTermsId(e.target.value)}
                options={termsOptions.map((t) => ({ value: t.id, label: t.name }))} placeholder="Customer default" />
            ) : (
              <Input label="Valid until" type="date" disabled={!editable} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            )}
          </div>
          {customer && (
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <Badge tone="teal">{customer.price_tiers?.name} tier{customer.price_tiers?.tax_inclusive ? ' (tax-inclusive)' : ''}</Badge>
              {customer.is_walk_in && <Badge>Walk-in · cash, MoMo or card only</Badge>}
              {customer.is_tax_exempt && <Badge tone="amber">Tax exempt · Cert. {customer.exemption_cert_no}</Badge>}
              {customer.bounced_cheque_count > 0 && <Badge tone="red">{customer.bounced_cheque_count} bounced cheque(s)</Badge>}
              {kind === 'invoice' && doc?.due_date ? <Badge>Due {formatDate(doc.due_date as string)}</Badge> : null}
              <Link to={`/app/customers/${customer.id}`} className="text-primary hover:underline">Open customer card</Link>
            </div>
          )}
        </Card>
        {kind === 'invoice' && customer && !customer.is_walk_in && (
          <Card title="Credit position">
            {credit ? (
              <DefinitionList columns={3} items={[
                { label: 'Limit', value: formatMoney(String(credit.credit_limit)) },
                { label: 'Used', value: formatMoney(String(Number(credit.balance) + Number(credit.pending))) },
                { label: 'Available', value: <span className={Number(credit.available) < Number(toDecimalString(grand)) && status !== 'posted' ? 'font-semibold text-red-700' : ''}>{formatMoney(String(credit.available))}</span> },
              ]} />
            ) : <SkeletonRows rows={1} />}
            {credit?.exceeds && status !== 'posted' && <p className="mt-2 flex items-center gap-1 text-sm text-red-700"><AlertTriangle className="h-4 w-4" />This invoice exceeds the credit limit ({credit.mode === 'block' ? 'it will be blocked' : 'it needs approval'}).</p>}
            {pendingCheques.length > 0 && (
              <div className="mt-3 rounded-brand bg-amber-50 p-2 text-xs text-amber-900">
                <div className="font-semibold">Pending cheques (memo – not yet credited)</div>
                {pendingCheques.map((c) => <div key={c.id}><Link to={`/app/cheques/${c.id}`} className="underline">Chq {c.cheque_no}</Link> {c.drawer_bank} · {formatMoney(String(c.amount))} · {formatDate(c.cheque_date)}</div>)}
              </div>
            )}
          </Card>
        )}
      </div>

      <Card title="Lines" bodyClassName="p-0" actions={editable && <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setLines((ls) => [...ls, blankLine(branch?.default_sales_bin_id ?? null)])}>Add line</Button>}>
        <SalesLines kind={kind} lines={lines} setLines={setLines} editable={editable} branchId={branchId} tierId={customer?.price_tier_id ?? null} preview={preview} canOverride={can('sales.price_override')} canLineDiscount={can('sales.discount.line')} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Notes and terms">
          <div className="grid gap-3">
            <Textarea label="Notes" disabled={!editable} value={notes} onChange={(e) => setNotes(e.target.value)} />
            <Textarea label="Terms" disabled={!editable} value={terms} onChange={(e) => setTerms(e.target.value)} />
          </div>
        </Card>
        <Card title="Totals">
          <TotalsTable preview={preview} paid={status === 'posted' ? paidSoFar : undefined} balance={status === 'posted' ? due : undefined}
            discountInput={editable ? (
              <div className="flex items-center gap-2">
                <input aria-label="Invoice discount" className="input h-9 w-28 text-right tabular-nums" inputMode="decimal" placeholder="0.00" disabled={!discountAllowed}
                  value={invoiceDiscount} onChange={(e) => setInvoiceDiscount(e.target.value)} />
                <span className="text-xs text-fg-muted">{discountAllowed ? `Your limit ${limitPct ?? 0}% (GH₵ ${formatAmount(maxDiscount)})` : 'No discount for this customer'}</span>
              </div>
            ) : undefined} />
          {customer?.is_tax_exempt && <p className="mt-2 text-xs font-semibold">Tax exempt – Cert. No. {customer.exemption_cert_no}</p>}
        </Card>
      </div>

      {kind === 'invoice' && editable && (
        <Card title="Payment">
          <PaymentPanel rows={payments} setRows={setPayments} due={grand} onMomo={can('hubtel.use') ? async () => { const sid = await save(); if (sid) setMomoOpen(true) } : undefined} />
        </Card>
      )}

      {!isNew && (
        <div className="grid gap-4 lg:grid-cols-3">
          <AttachmentsPanel entityType={table === 'sales_invoices' ? 'sales_invoice' : 'proforma'} entityId={id!} branchId={branchId} />
          <CommentsPanel entityType={table === 'sales_invoices' ? 'sales_invoice' : 'proforma'} entityId={id!} branchId={branchId} />
          <AuditPanel table={table} recordId={id!} />
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white/95 px-4 py-3 backdrop-blur lg:left-64 dark:bg-slate-900/95 no-print">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-lg font-bold tabular-nums">Total {formatMoney(String(preview?.grand_total ?? 0))}</span>
          {editable && <Button variant="outline" icon={<Save className="h-4 w-4" />} loading={saving} onClick={() => void save().then((x) => x && toast.success('Draft saved'))}>Save draft</Button>}
          {kind === 'invoice' && editable && can('sales.edit') && !isNew && <Button variant="outline" loading={busy === 'Validated'} onClick={() => handlePosting('Validated', () => rpc('validate_invoice', { p_id: id! }))}>Validate</Button>}
          {kind === 'invoice' && status === 'validated' && <Button variant="ghost" onClick={() => handlePosting('Reopened', () => rpc('reopen_invoice', { p_id: id! }))}>Reopen</Button>}
          {kind === 'invoice' && (editable || status === 'validated') && can('sales.post') && <Button variant="secondary" loading={busy === 'Posted'} onClick={post}>Post (on account)</Button>}
          {kind === 'invoice' && editable && can('sales.post') && <Button loading={busy === 'Paid and posted'} onClick={payAndPost}>Pay & Post</Button>}
          {kind === 'invoice' && status === 'posted' && due > 0n && can('payments.edit') && <Button onClick={() => navigate(`/app/payments/receipts/new?customer=${customerId}&invoice=${id}`)}>Receive payment</Button>}
          {kind === 'invoice' && status === 'posted' && due > 0n && can('hubtel.use') && <Button variant="accent" onClick={() => setMomoOpen(true)}>MoMo prompt</Button>}
          {kind === 'invoice' && status === 'posted' && !doc?.voided_at && can('sales.returns') && <Button variant="outline" onClick={() => navigate(`/app/sales/credit-notes/new?invoice=${id}`)}>Credit note</Button>}
          {kind === 'invoice' && status === 'posted' && !doc?.voided_at && can('sales.void') && <Button variant="danger" onClick={() => setVoidOpen(true)}>Void</Button>}
          {kind === 'proforma' && status === 'draft' && !isNew && <Button variant="outline" onClick={() => handlePosting('Issued', () => rpc('issue_proforma', { p_id: id! }))}>Issue</Button>}
          {kind === 'proforma' && !isNew && !doc?.converted_invoice_id && status !== 'cancelled' && (
            <>
              <Button variant="outline" onClick={() => handlePosting('Marked accepted', () => rpc('set_proforma_response', { p_id: id!, p_response: 'accepted' }))}>Accepted</Button>
              <Button variant="outline" onClick={() => handlePosting('Marked declined', () => rpc('set_proforma_response', { p_id: id!, p_response: 'declined' }))}>Declined</Button>
              <Button onClick={async () => { try { const inv = await rpc('convert_proforma', { p_id: id! }); navigate(`/app/sales/invoices/${String(inv)}`) } catch (e) { toast.error((e as Error).message) } }}>Convert to invoice</Button>
            </>
          )}
          {!isNew && customer?.phone && <DirectSmsButton phone={customer.phone} relatedType={kind === 'invoice' ? 'sales_invoice' : 'proforma'} relatedId={id!} branchId={branchId}
            defaultMessage={`Dear ${customer.display_name}, ${kind === 'invoice' ? 'invoice' : 'proforma'} ${docNo} of GHS ${formatAmount(grand)}. ${doc?.public_token ? `View: ${String(setting('app_base_url', window.location.origin) || window.location.origin)}/portal/pay/${String(doc.public_token)}` : ''}`} icon={<MessageSquare className="h-4 w-4" />} />}
          {!isNew && <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => setPrintOpen(true)}>Print</Button>}
        </div>
      </div>

      {printDoc && <PrintDialog open={printOpen} onClose={() => setPrintOpen(false)} doc={printDoc} docType={kind === 'invoice' ? 'sales_invoice' : 'proforma'} branchId={branchId}
        onPrinted={() => kind === 'invoice' && id && !isNew && void rpc('mark_printed', { p_doc_type: 'sales_invoice', p_id: id })} />}
      {kind === 'invoice' && !isNew && <MomoPrompt open={momoOpen} onClose={() => setMomoOpen(false)} invoiceId={id!} amount={toDecimalString(due)} defaultPhone={customer?.phone}
        onSuccess={() => { void refetch(); void qc.invalidateQueries({ queryKey: ['dt'] }) }} />}
      {!isNew && <ManagerPinModal open={pinOpen} onClose={() => setPinOpen(false)} invoiceId={id!} branchId={branchId} onDone={() => { setPinOpen(false); void post() }} />}
      <ConfirmDialog open={voidOpen} onClose={() => setVoidOpen(false)} title={`Void invoice ${docNo}?`} danger requireReason confirmLabel="Void"
        message="A full credit note is created and the stock returns to its bins. Voids need approval."
        onConfirm={(reason) => { setVoidOpen(false); void handlePosting('Voided', () => rpc('void_invoice', { p_id: id!, p_reason: reason })) }} />
    </div>
  )
}

/** Totals computed by the database (same function that posts), so the screen always matches the posted invoice. */
export function useServerTotals(customerId: string | null, date: string, lines: EditLine[], invoiceDiscount: string): Preview | null {
  const payloadLines = lines.filter((l) => (l.product_id || l.description) && Number(l.qty) > 0 && l.unit_price !== '').map((l) => ({
    qty: l.qty, unit_price: l.unit_price, line_discount: l.line_discount || 0, tax_class: l.tax_class, price_includes_tax: false,
  }))
  const key = useDebounce(JSON.stringify([customerId, date, payloadLines, invoiceDiscount]), 250)
  const { data: tier } = useQuery({
    queryKey: ['tier-incl', customerId],
    enabled: !!customerId,
    queryFn: async () => (await supabase.from('customers').select('price_tiers(tax_inclusive)').eq('id', customerId!).single()).data,
  })
  const incl = Boolean((tier as { price_tiers?: { tax_inclusive?: boolean } } | null)?.price_tiers?.tax_inclusive)
  const { data } = useQuery({
    queryKey: ['preview', key, incl],
    enabled: !!customerId,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      try {
        return (await rpc('preview_document_totals', { p_date: date, p_customer: customerId!, p_lines: payloadLines.map((l) => ({ ...l, price_includes_tax: incl })) as never, p_invoice_discount: Number(invoiceDiscount || 0) })) as unknown as Preview
      } catch (e) {
        toast.error((e as Error).message, { id: 'preview' })
        return null
      }
    },
  })
  return data ?? null
}

export function TotalsTable({ preview, paid, balance, discountInput }: { preview: Preview | null; paid?: bigint; balance?: bigint; discountInput?: ReactNode }) {
  const m = (v: number | undefined) => formatMoney(String(v ?? 0))
  const row = (label: string, value: ReactNode, bold = false) => (
    <tr className={bold ? 'border-t border-border font-bold' : ''}><td className="py-1 pr-4">{label}</td><td className="py-1 text-right tabular-nums">{value}</td></tr>
  )
  return (
    <table className="w-full text-sm">
      <tbody>
        {row('Subtotal', m(preview?.subtotal))}
        {row('Invoice discount', discountInput ?? `-${m(preview?.invoice_discount)}`)}
        {row('Taxable amount', m(preview?.taxable_total))}
        {(preview?.taxes ?? []).filter((t) => t.rate > 0).map((t) => row(`${t.name} (${(t.rate * 100).toFixed(1)}%)`, m(t.amount)))}
        {row('Grand total', m(preview?.grand_total), true)}
        {paid !== undefined && row('Amount paid', `GH₵ ${formatAmount(paid)}`)}
        {balance !== undefined && row('Balance due', `GH₵ ${formatAmount(balance)}`, true)}
      </tbody>
    </table>
  )
}

function SalesLines({ kind, lines, setLines, editable, branchId, tierId, preview, canOverride, canLineDiscount }: {
  kind: Kind; lines: EditLine[]; setLines: (f: (l: EditLine[]) => EditLine[]) => void; editable: boolean; branchId: string | null; tierId: string | null; preview: Preview | null; canOverride: boolean; canLineDiscount: boolean
}) {
  const qc = useQueryClient()
  const { data: bins = [] } = useQuery({
    queryKey: ['sellable-bins', branchId],
    enabled: !!branchId,
    queryFn: async () => (await supabase.from('bins').select('id, code, description').eq('branch_id', branchId!).eq('is_sellable', true).eq('is_active', true).order('code')).data ?? [],
  })
  const productIds = lines.map((l) => l.product_id).filter(Boolean) as string[]
  const { data: balances = [] } = useQuery({
    queryKey: ['line-avail', branchId, productIds.join(',')],
    enabled: !!branchId && productIds.length > 0,
    queryFn: async () => (await supabase.from('stock_balances').select('product_id, bin_id, qty, reserved_qty').eq('branch_id', branchId!).in('product_id', productIds)).data ?? [],
  })
  // live available quantity
  useRealtime('stock_balances', branchId ? `branch_id=eq.${branchId}` : undefined, () => void qc.invalidateQueries({ queryKey: ['line-avail', branchId] }), !!branchId && editable)
  const availOf = (l: EditLine) => {
    const b = balances.find((x) => x.product_id === l.product_id && x.bin_id === l.bin_id)
    return b ? Number(b.qty) - Number(b.reserved_qty) : 0
  }
  const set = (key: string, patch: Partial<EditLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const pick = async (key: string, p: ProductPick | null) => {
    if (!p) return set(key, { product_id: null, product_label: undefined })
    let price = ''
    if (tierId) {
      const tp = await rpc('tier_price', { p_product: p.id, p_tier: tierId })
      price = tp === null || tp === undefined ? '' : String(tp)
      if (!price) toast.warning(`${p.sku} has no price for this customer’s tier`)
    }
    set(key, { product_id: p.id, product_label: `${p.sku} – ${p.name}`, description: p.name, unit_price: price, tier_price: price, price_edited: false, tax_class: p.tax_class, serial_tracked: p.is_serial_tracked, serials: [], thumb: p.thumb_path })
  }
  if (lines.length === 0) return <EmptyState title="No lines" />
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] text-sm">
        <thead className="bg-muted text-left text-xs uppercase text-fg-muted">
          <tr>
            <th className="w-8 px-2 py-2">#</th><th className="px-2 py-2">Product</th>{kind === 'invoice' && <th className="px-2 py-2">Serial No.</th>}
            {kind === 'invoice' && <th className="px-2 py-2 text-right">Available</th>}{kind === 'invoice' && <th className="px-2 py-2">Bin</th>}
            <th className="w-24 px-2 py-2 text-right">Qty</th><th className="w-32 px-2 py-2 text-right">Unit price</th><th className="w-28 px-2 py-2 text-right">Line disc.</th>
            <th className="px-2 py-2">Tax</th><th className="w-32 px-2 py-2 text-right">Line total</th>{editable && <th className="w-10" />}
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const avail = availOf(l)
            const short = kind === 'invoice' && l.product_id && avail < Number(l.qty)
            const lineNet = preview?.lines?.[lines.filter((x) => (x.product_id || x.description) && Number(x.qty) > 0 && x.unit_price !== '').indexOf(l)]?.net
            return (
              <tr key={l.key} className="border-t border-border align-top">
                <td className="px-2 py-2 text-fg-muted">{i + 1}</td>
                <td className="min-w-[260px] px-2 py-1">
                  <div className="flex items-start gap-2">
                    {l.thumb !== undefined && <img src={publicImageUrl(l.thumb)} alt="" className="mt-1 h-9 w-9 rounded object-cover" loading="lazy" />}
                    <div className="flex-1">
                      {l.product_id || editable ? (
                        <ProductPicker value={l.product_id} label={l.product_label} disabled={!editable} onPick={(p) => void pick(l.key, p)} />
                      ) : <div className="py-2">{l.description}</div>}
                      {!l.product_id && editable && canOverride && <input className="input mt-1" placeholder="…or a service description" value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} />}
                    </div>
                  </div>
                </td>
                {kind === 'invoice' && (
                  <td className="min-w-[180px] px-2 py-1">
                    {l.serial_tracked || l.serials.length > 0 ? <SerialChips value={l.serials} qty={Number(l.qty)} disabled={!editable} productId={l.product_id} onChange={(serials) => set(l.key, { serials })} /> : <span className="text-xs text-fg-muted">—</span>}
                  </td>
                )}
                {kind === 'invoice' && <td className={`px-2 py-2 text-right tabular-nums ${short ? 'font-semibold text-red-700' : ''}`}>{l.product_id ? avail : ''}</td>}
                {kind === 'invoice' && (
                  <td className="w-36 px-2 py-1">
                    <select aria-label="Bin" className="input" disabled={!editable || !l.product_id} value={l.bin_id ?? ''} onChange={(e) => set(l.key, { bin_id: e.target.value })}>
                      {bins.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
                    </select>
                  </td>
                )}
                <td className="px-2 py-1"><input aria-label="Quantity" className="input text-right tabular-nums" inputMode="decimal" disabled={!editable} value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} /></td>
                <td className="px-2 py-1">
                  <input aria-label="Unit price" className={`input text-right tabular-nums ${l.price_edited ? 'border-amber-500' : ''}`} inputMode="decimal" disabled={!editable || (!canOverride && !!l.product_id)}
                    value={l.unit_price} onChange={(e) => set(l.key, { unit_price: e.target.value, price_edited: e.target.value !== l.tier_price })} title={l.tier_price ? `Tier price ${l.tier_price}` : undefined} />
                </td>
                <td className="px-2 py-1"><input aria-label="Line discount" className="input text-right tabular-nums" inputMode="decimal" disabled={!editable || !canLineDiscount} value={l.line_discount} onChange={(e) => set(l.key, { line_discount: e.target.value })} /></td>
                <td className="px-2 py-2"><Badge tone={l.tax_class === 'standard' ? 'blue' : 'gray'}>{l.tax_class === 'standard' ? 'Std' : l.tax_class === 'zero_rated' ? 'Zero' : 'Exempt'}</Badge></td>
                <td className="px-2 py-2 text-right font-medium tabular-nums">{lineNet !== undefined ? formatAmount(toPesewas(String(lineNet))) : ''}</td>
                {editable && <td className="px-1 py-1"><Button variant="ghost" size="sm" aria-label={`Remove line ${i + 1}`} icon={<Trash2 className="h-4 w-4" />} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} /></td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Serial numbers typed by hand, one per unit, checked against the serial register. */
function SerialChips({ value, qty, onChange, disabled, productId }: { value: string[]; qty: number; onChange: (v: string[]) => void; disabled?: boolean; productId: string | null }) {
  const [text, setText] = useState('')
  const { data: dupes = [] } = useQuery({
    queryKey: ['serial-check', productId, value.join('|')],
    enabled: !!productId && value.length > 0,
    queryFn: async () => (await rpc('check_serials', { p_product: productId!, p_serials: value })) as unknown as { serial: string; invoice: string }[],
  })
  const add = () => {
    const s = text.trim()
    if (!s) return
    if (value.includes(s)) return toast.warning('Serial already on this line')
    onChange([...value, s])
    setText('')
  }
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        {value.map((s) => {
          const dupe = dupes.find((d) => d.serial === s)
          return (
            <span key={s} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs ${dupe ? 'bg-red-100 text-red-900' : 'bg-muted'}`} title={dupe ? `Already sold on ${dupe.invoice}` : undefined}>
              {s}{!disabled && <button aria-label={`Remove ${s}`} onClick={() => onChange(value.filter((x) => x !== s))}>×</button>}
            </span>
          )
        })}
      </div>
      {!disabled && value.length < qty && (
        <input aria-label="Serial number" className="input mt-1 h-9" placeholder={`Serial ${value.length + 1} of ${qty}`} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add() } }} onBlur={add} />
      )}
      {value.length !== qty && <div className="text-[11px] text-amber-800">{value.length}/{qty} serials</div>}
      {dupes.length > 0 && <div className="text-[11px] text-red-700">Duplicate serial warning</div>}
    </div>
  )
}

function ManagerPinModal({ open, onClose, invoiceId, branchId, onDone }: { open: boolean; onClose: () => void; invoiceId: string; branchId: string | null; onDone: () => void }) {
  const [manager, setManager] = useState('')
  const [pin, setPin] = useState('')
  const { data: managers = [] } = useQuery({
    queryKey: ['branch-managers', branchId],
    enabled: open && !!branchId,
    queryFn: async () => {
      const { data } = await supabase.from('user_branches').select('user_id, profiles(full_name)').eq('branch_id', branchId!).eq('is_manager', true)
      return (data ?? []).map((r) => ({ value: r.user_id, label: (r.profiles as unknown as { full_name: string } | null)?.full_name ?? r.user_id }))
    },
  })
  return (
    <Modal open={open} onClose={onClose} title="Manager override" size="sm"
      footer={<Button icon={<KeyRound className="h-4 w-4" />} disabled={!manager || pin.length < 4} onClick={async () => {
        try {
          await rpc('override_discount_with_pin', { p_invoice: invoiceId, p_manager: manager, p_pin: pin })
          toast.success('Discount approved by manager PIN')
          setPin('')
          onDone()
        } catch (e) { toast.error((e as Error).message) }
      }}>Approve discount</Button>}>
      <p className="mb-3 text-sm">The discount is above your limit. A manager can approve it here with their PIN (it is logged in the discount audit report), or approve the request from their approvals inbox.</p>
      <Select label="Manager" value={manager} onChange={(e) => setManager(e.target.value)} options={managers} placeholder="Choose" />
      <Input className="mt-3" label="Manager PIN" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
    </Modal>
  )
}

/** Shared builder used by the invoice screen, the POS and the portal. */
export function buildSalesPrint(kind: Kind | 'receipt', doc: Record<string, unknown> | null, lines: EditLine[], preview: Preview | null, taxes: { code: string; name: string; rate: number; amount: number }[],
  customer: (Tables<'customers'> & { price_tiers?: unknown }) | null | undefined, branch: Tables<'branches'> | null | undefined, org: Tables<'organizations'> | null, balance: { paid?: number | null; balance_due?: number | null } | null): PrintDoc | null {
  if (!doc || !org) return null
  const base = typeof window !== 'undefined' ? window.location.origin : ''
  const isProforma = kind === 'proforma'
  const taxLines = (taxes.length ? taxes : preview?.taxes ?? []).map((t) => ({ code: t.code, name: t.name, rate: t.rate, amount: t.amount }))
  return {
    title: isProforma ? 'Proforma Invoice' : customer?.is_tax_exempt ? 'Invoice' : 'Tax Invoice',
    docNo: (doc.doc_no as string) ?? 'DRAFT',
    date: doc.doc_date as string,
    dueDate: isProforma ? (doc.valid_until as string) : (doc.due_date as string),
    extraMeta: isProforma ? [{ label: 'Valid until', value: formatDate(doc.valid_until as string) }] : undefined,
    company: { name: org.trading_name ?? org.legal_name, tin: org.tin, logo: org.logo_light_path, phone: org.phone, email: org.email, bank: org.bank_details, momo: org.momo_details },
    branch: branch ? { name: branch.name, address: branch.address, phone: branch.phone } : null,
    party: customer ? { label: 'Bill to', name: customer.display_name ?? '', tin: customer.tin, address: customer.billing_address ?? customer.address, phone: customer.phone } : null,
    lines: lines.filter((l) => l.product_id || l.description).map((l, i) => ({
      description: l.product_label ?? l.description, qty: l.qty, unitPrice: l.unit_price, amount: String(preview?.lines?.[i]?.taxable ?? toDecimalString(mulQty(toPesewas(l.unit_price || '0'), l.qty || '0'))), serials: l.serials,
    })),
    totals: {
      subtotal: String(doc.subtotal ?? preview?.subtotal ?? 0),
      discount: String(Number(doc.invoice_discount ?? 0) + Number(doc.line_discount_total ?? 0)),
      taxable: String(doc.taxable_total ?? preview?.taxable_total ?? 0),
      taxes: taxLines.map((t) => ({ ...t, amount: String(t.amount) })),
      grandTotal: String(doc.grand_total ?? preview?.grand_total ?? 0),
      ...(balance ? { paid: String(balance.paid ?? 0), balance: String(balance.balance_due ?? 0) } : {}),
    },
    taxExemptCert: customer?.is_tax_exempt ? customer.exemption_cert_no : null,
    qrValue: doc.public_token ? `${base}/portal/pay/${String(doc.public_token)}` : null,
    terms: (doc.terms as string) ?? null,
    footer: 'Thank you for your business.',
    watermark: isProforma ? 'PROFORMA' : doc.status === 'draft' ? 'DRAFT' : null,
    signatures: isProforma ? undefined : ['Issued by', 'Received by'],
  }
}
