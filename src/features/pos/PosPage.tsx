import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Minus, PauseCircle, Plus, Printer, RefreshCcw, ScanLine, Search, Trash2, UserRound, WifiOff, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { asPosting, rpc } from '@/lib/rpc'
import { searchTable } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { useHotkeys } from '@/hooks/useHotkeys'
import { useOnline } from '@/hooks/useOnline'
import { useRealtime } from '@/hooks/useRealtime'
import { formatAmount, formatMoney, mulQty, sum, toDecimalString, toPesewas } from '@/lib/money'
import { calcDocument } from '@/lib/tax/engine'
import { todayIso } from '@/lib/format'
import { publicImageUrl } from '@/lib/storage'
import { cameraScanSupported, scanWithCamera } from '@/lib/barcode'
import { nextOfflineRef, offlineQueue, type QueuedSale } from '@/lib/offlineQueue'
import { Badge, Button, Combobox, EmptyState, Input, Modal, PrintDialog, cn, type PrintDoc } from '@/components/ui'
import { PaymentPanel, paymentTotals, type PaymentRow } from '@/features/payments/PaymentPanel'
import { MomoPrompt } from '@/features/payments/MomoPrompt'
import { TotalsTable, useServerTotals, type EditLine } from '@/features/sales/SalesDocEditor'

interface CatalogItem {
  id: string
  sku: string
  name: string
  category_id: string | null
  category_name: string | null
  thumb_path: string | null
  tax_class: 'standard' | 'zero_rated' | 'exempt'
  is_serial_tracked: boolean
  barcodes: string[]
}
interface CartLine extends EditLine {
  name: string
}
interface Held {
  id: string
  at: string
  customerId: string | null
  customerName: string
  lines: CartLine[]
  discount: string
}

const CACHE_KEY = 'pos:catalog'

/** Touch-friendly, keyboard-first POS: F2 search, F4 customer, F8 hold, F9 pay, F10 print, Esc cancel. */
export function PosPage() {
  const { can, app } = useSession()
  const branchId = useWorkingBranch()
  const online = useOnline()
  const qc = useQueryClient()
  const searchRef = useRef<HTMLInputElement>(null)
  const [category, setCategory] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [customerName, setCustomerName] = useState('Walk-in Customer')
  const [discount, setDiscount] = useState('')
  const [payOpen, setPayOpen] = useState(false)
  const [payments, setPayments] = useState<PaymentRow[]>([{ method: 'cash', amount: '' }])
  const [paying, setPaying] = useState(false)
  const [momo, setMomo] = useState<{ invoiceId: string; amount: string } | null>(null)
  const [lastPrint, setLastPrint] = useState<PrintDoc | null>(null)
  const [printOpen, setPrintOpen] = useState(false)
  const [custOpen, setCustOpen] = useState(false)
  const [heldOpen, setHeldOpen] = useState(false)
  const [held, setHeld] = useState<Held[]>(() => JSON.parse(localStorage.getItem('pos:held') ?? '[]') as Held[])
  const [queue, setQueue] = useState<QueuedSale[]>([])
  const [scanOpen, setScanOpen] = useState(false)
  useEffect(() => localStorage.setItem('pos:held', JSON.stringify(held)), [held])

  // till session
  const { data: till, refetch: refetchTill } = useQuery({
    queryKey: ['my-till', branchId],
    enabled: !!branchId && online,
    queryFn: async () => (await supabase.from('till_sessions').select('*').eq('branch_id', branchId!).eq('user_id', app?.profile?.id ?? '').eq('status', 'open').maybeSingle()).data,
  })
  // walk-in customer and branch
  const { data: walkIn } = useQuery({
    queryKey: ['walkin', branchId],
    enabled: !!branchId && online,
    queryFn: async () => (await supabase.from('customers').select('id, display_name, price_tier_id').eq('walk_in_branch_id', branchId!).eq('is_walk_in', true).single()).data,
  })
  useEffect(() => {
    if (walkIn && !customerId) { setCustomerId(walkIn.id); setCustomerName(walkIn.display_name ?? 'Walk-in Customer') }
  }, [walkIn, customerId])
  const { data: branch } = useQuery({ queryKey: ['branch', branchId], enabled: !!branchId, queryFn: async () => (await supabase.from('branches').select('*').eq('id', branchId!).single()).data })

  // catalogue (cached for offline use)
  const { data: catalog = [] } = useQuery({
    queryKey: ['pos-catalog'],
    staleTime: 10 * 60_000,
    initialData: () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') ?? undefined } catch { return undefined } },
    queryFn: async () => {
      const { data } = await supabase.from('v_product_list').select('id, sku, name, category_id, category_name, thumb_path, tax_class, is_serial_tracked').eq('is_active', true).eq('is_service', false).order('name').limit(5000)
      const { data: bc } = await supabase.from('product_barcodes').select('product_id, barcode').limit(20000)
      const items = ((data ?? []) as CatalogItem[]).map((p) => ({ ...p, barcodes: (bc ?? []).filter((b) => b.product_id === p.id).map((b) => b.barcode) }))
      localStorage.setItem(CACHE_KEY, JSON.stringify(items))
      return items
    },
  })
  const { data: tierId } = useQuery({ queryKey: ['cust-tier', customerId], enabled: !!customerId && online, queryFn: async () => (await supabase.from('customers').select('price_tier_id').eq('id', customerId!).single()).data?.price_tier_id ?? null })
  const { data: prices = {} } = useQuery({
    queryKey: ['pos-prices', tierId],
    enabled: !!tierId,
    staleTime: 10 * 60_000,
    initialData: () => { try { return JSON.parse(localStorage.getItem(`pos:prices:${tierId}`) ?? 'null') ?? undefined } catch { return undefined } },
    queryFn: async () => {
      const { data } = await supabase.from('product_prices').select('product_id, price').eq('price_tier_id', tierId!).limit(20000)
      const map = Object.fromEntries((data ?? []).map((p) => [p.product_id, String(p.price)]))
      localStorage.setItem(`pos:prices:${tierId}`, JSON.stringify(map))
      return map as Record<string, string>
    },
  })
  const { data: stock = {} } = useQuery({
    queryKey: ['pos-stock', branchId],
    enabled: !!branchId && online,
    queryFn: async () => {
      const { data } = await supabase.from('v_available_by_branch').select('product_id, available_qty').eq('branch_id', branchId!)
      return Object.fromEntries((data ?? []).map((r) => [r.product_id, Number(r.available_qty)])) as Record<string, number>
    },
  })
  useRealtime('stock_balances', branchId ? `branch_id=eq.${branchId}` : undefined, () => void qc.invalidateQueries({ queryKey: ['pos-stock', branchId] }), !!branchId && online)

  const categories = useMemo(() => [...new Map((catalog as CatalogItem[]).filter((c) => c.category_id).map((c) => [c.category_id!, c.category_name ?? ''] as [string, string])).entries()], [catalog])
  const shown = catalog.filter((p) => (category === 'all' || p.category_id === category) && (!search || `${p.name} ${p.sku}`.toLowerCase().includes(search.toLowerCase()) || p.barcodes.includes(search.trim())))

  const add = useCallback((p: CatalogItem) => {
    const price = prices[p.id]
    if (!price) return toast.error(`${p.name} has no price for this customer`)
    setCart((c) => {
      const existing = c.find((l) => l.product_id === p.id && !p.is_serial_tracked)
      if (existing) return c.map((l) => (l === existing ? { ...l, qty: String(Number(l.qty) + 1) } : l))
      return [...c, { key: Math.random().toString(36).slice(2), product_id: p.id, product_label: `${p.sku} – ${p.name}`, name: p.name, description: p.name, bin_id: branch?.default_sales_bin_id ?? null,
        qty: '1', unit_price: price, tier_price: price, line_discount: '', tax_class: p.tax_class, serial_tracked: p.is_serial_tracked, serials: [], thumb: p.thumb_path }]
    })
  }, [prices, branch?.default_sales_bin_id])

  const onSearchEnter = () => {
    const code = search.trim()
    const exact = catalog.find((p) => p.barcodes.includes(code) || p.sku.toLowerCase() === code.toLowerCase())
    if (exact) { add(exact); setSearch(''); return }
    if (shown.length === 1) { add(shown[0]); setSearch('') }
  }

  const preview = useServerTotals(online ? customerId : null, todayIso(), cart, discount)
  // offline fallback: same maths in the browser (default Act 1151 rates); the server re-checks on sync
  const offlineTotals = useMemo(() => {
    try { return calcDocument(cart.map((l) => ({ qty: l.qty, unitPrice: l.unit_price, taxClass: l.tax_class as 'standard', lineDiscount: l.line_discount || 0 })), { date: todayIso(), invoiceDiscount: discount || 0 }) } catch { return null }
  }, [cart, discount])
  const grand = online && preview ? toPesewas(String(preview.grand_total)) : offlineTotals?.grandTotal ?? 0n

  const clear = () => {
    setCart([]); setDiscount(''); setPayments([{ method: 'cash', amount: '' }])
    if (walkIn) { setCustomerId(walkIn.id); setCustomerName(walkIn.display_name ?? 'Walk-in Customer') }
  }
  const invoicePayload = (ref?: string) => ({
    branch_id: branchId, customer_id: customerId, till_session_id: till?.id, invoice_discount: discount || 0, is_pos: true, offline_ref: ref,
    lines: cart.map((l) => ({ product_id: l.product_id, qty: l.qty, bin_id: l.bin_id, serials: l.serials, line_discount: l.line_discount || 0 })),
  })

  const pay = async () => {
    for (const l of cart) if (l.serial_tracked && l.serials.length !== Number(l.qty)) return toast.error(`Enter ${l.qty} serial number(s) for ${l.name}`)
    const t = paymentTotals(payments, grand)
    if (t.paid < grand) return toast.error('Payment is less than the total')
    const pays = payments.filter((p) => Number(p.amount) > 0).map((p) => ({ method: p.method, amount: p.amount, tendered: p.tendered || p.amount, reference: p.reference }))
    if (!online) {
      const ref = nextOfflineRef()
      await offlineQueue.add({ ref, createdAt: new Date().toISOString(), invoice: invoicePayload(ref), payments: pays, total: toDecimalString(grand), status: 'queued' })
      toast.success(`Saved offline as ${ref}. It will post when the connection returns.`)
      setLastPrint(receiptPrint(ref, cart, grand, t.change, customerName, app, branch, true))
      setPayOpen(false)
      clear()
      void loadQueue()
      return
    }
    setPaying(true)
    try {
      const r = asPosting(await rpc('pos_pay_and_post', { p_invoice: invoicePayload() as never, p_payments: pays as never }))
      if (r.status === 'approval_required') {
        toast.warning(`${r.reason ?? 'Approval required'} – ask a manager to approve or reduce the discount`)
        return
      }
      setLastPrint(receiptPrint(r.doc_no ?? '', cart, grand, toPesewas(String(r.change_due ?? 0)), customerName, app, branch, false, preview))
      toast.success(`Posted ${r.doc_no}${Number(r.change_due) > 0 ? ` · change ${formatMoney(String(r.change_due))}` : ''}`)
      setPayOpen(false)
      setPrintOpen(true)
      clear()
      void qc.invalidateQueries({ queryKey: ['pos-stock'] })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setPaying(false)
    }
  }

  const startMomo = async () => {
    if (!online) return toast.error('MoMo payments need a connection')
    try {
      const inv = (await rpc('save_sales_invoice', { p: invoicePayload() as never })) as unknown as { id: string; grand_total: number }
      setMomo({ invoiceId: inv.id, amount: String(inv.grand_total) })
    } catch (e) { toast.error((e as Error).message) }
  }

  // offline queue sync
  const loadQueue = useCallback(async () => setQueue(await offlineQueue.all()), [])
  useEffect(() => { void loadQueue() }, [loadQueue])
  const sync = useCallback(async () => {
    const items = (await offlineQueue.all()).filter((s) => s.status !== 'synced')
    for (const s of items) {
      await offlineQueue.update({ ...s, status: 'syncing' })
      try {
        const r = asPosting(await rpc('pos_pay_and_post', { p_invoice: s.invoice as never, p_payments: s.payments as never }))
        if (r.status === 'posted') await offlineQueue.remove(s.ref)
        else await offlineQueue.update({ ...s, status: 'conflict', error: r.reason ?? r.message ?? r.status })
      } catch (e) {
        await offlineQueue.update({ ...s, status: 'conflict', error: (e as Error).message })
      }
    }
    await loadQueue()
  }, [loadQueue])
  useEffect(() => { if (online) void sync() }, [online, sync])

  useHotkeys({
    F2: () => searchRef.current?.focus(),
    F4: () => setCustOpen(true),
    F8: () => { if (cart.length) { setHeld((h) => [...h, { id: Math.random().toString(36).slice(2), at: new Date().toISOString(), customerId, customerName, lines: cart, discount }]); clear(); toast.info('Sale held') } else setHeldOpen(true) },
    F9: () => cart.length && setPayOpen(true),
    F10: () => lastPrint && setPrintOpen(true),
    Escape: () => { if (payOpen) setPayOpen(false); else if (cart.length && window.confirm('Cancel this sale?')) clear() },
  })

  if (!branchId) return <EmptyState title="Choose a branch" message="Select a branch in the top bar to use the POS." />
  if (online && till === null) return <OpenTill branchId={branchId} onOpened={() => void refetchTill()} />
  const conflicts = queue.filter((q) => q.status === 'conflict')

  return (
    <div className="-m-3 flex h-[calc(100vh-57px)] flex-col sm:-m-5 lg:flex-row">
      {/* catalogue */}
      <section className="flex min-h-0 flex-1 flex-col border-r border-border">
        <div className="flex items-center gap-2 border-b border-border p-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-fg-muted" aria-hidden />
            <input ref={searchRef} autoFocus className="input h-12 pl-10 text-base" placeholder="Scan barcode or search (F2)" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onSearchEnter()} aria-label="Search products" />
          </div>
          {cameraScanSupported() && <Button variant="outline" size="lg" aria-label="Scan with camera" icon={<ScanLine className="h-5 w-5" />} onClick={() => setScanOpen(true)} />}
          {!online && <Badge tone="amber"><WifiOff className="mr-1 h-3 w-3" />Offline</Badge>}
          {queue.length > 0 && <Button variant="outline" icon={<RefreshCcw className="h-4 w-4" />} onClick={() => void sync()}>{queue.length} to sync{conflicts.length ? ` · ${conflicts.length} need attention` : ''}</Button>}
        </div>
        <div className="flex gap-2 overflow-x-auto border-b border-border px-3 py-2">
          {([['all', 'All'], ...categories] as [string, string][]).map(([cid, name]) => (
            <button key={cid} className={cn('min-h-touch whitespace-nowrap rounded-full border px-4 text-sm', category === cid ? 'border-primary bg-primary text-primary-fg' : 'border-border')} onClick={() => setCategory(cid)}>{name}</button>
          ))}
        </div>
        <div className="grid flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto p-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {shown.map((p) => {
            const avail = stock[p.id] ?? 0
            return (
              <button key={p.id} className="card flex flex-col overflow-hidden text-left transition hover:shadow-md active:scale-[0.98] disabled:opacity-50" onClick={() => add(p)} disabled={!prices[p.id]}>
                <img src={publicImageUrl(p.thumb_path)} alt="" loading="lazy" className="aspect-square w-full bg-muted object-cover" />
                <div className="p-2">
                  <div className="line-clamp-2 text-sm font-medium leading-tight">{p.name}</div>
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <span className="font-semibold tabular-nums">{prices[p.id] ? formatMoney(prices[p.id]) : '—'}</span>
                    <span className={avail <= 0 ? 'text-red-700' : 'text-fg-muted'}>{online ? `${avail} in stock` : ''}</span>
                  </div>
                </div>
              </button>
            )
          })}
          {shown.length === 0 && <div className="col-span-full"><EmptyState title="No products match" /></div>}
        </div>
      </section>

      {/* cart */}
      <section className="flex w-full flex-col bg-white lg:w-[420px] dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-border p-3">
          <button className="flex min-h-touch flex-1 items-center gap-2 rounded-brand border border-border px-3 text-left text-sm" onClick={() => setCustOpen(true)} aria-label="Change customer (F4)">
            <UserRound className="h-5 w-5" /> <span className="truncate font-medium">{customerName}</span> <kbd className="ml-auto text-[10px] text-fg-muted">F4</kbd>
          </button>
          <Button variant="outline" aria-label="Hold sale (F8)" icon={<PauseCircle className="h-5 w-5" />} onClick={() => setHeldOpen(true)}>{held.length || ''}</Button>
        </div>
        <ul className="flex-1 divide-y divide-border overflow-y-auto">
          {cart.length === 0 && <li><EmptyState title="Cart is empty" message="Tap a product or scan a barcode." /></li>}
          {cart.map((l) => (
            <li key={l.key} className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{l.name}</div>
                  <div className="text-xs text-fg-muted">{formatMoney(l.unit_price)} each</div>
                </div>
                <div className="text-right text-sm font-semibold tabular-nums">{formatAmount(mulQty(toPesewas(l.unit_price), l.qty))}</div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Button size="sm" variant="outline" aria-label="Less" icon={<Minus className="h-4 w-4" />} onClick={() => setCart((c) => c.map((x) => (x.key === l.key ? { ...x, qty: String(Math.max(1, Number(x.qty) - 1)) } : x)))} />
                <input aria-label="Quantity" className="input h-9 w-16 text-center" inputMode="decimal" value={l.qty} onChange={(e) => setCart((c) => c.map((x) => (x.key === l.key ? { ...x, qty: e.target.value } : x)))} />
                <Button size="sm" variant="outline" aria-label="More" icon={<Plus className="h-4 w-4" />} onClick={() => setCart((c) => c.map((x) => (x.key === l.key ? { ...x, qty: String(Number(x.qty) + 1) } : x)))} />
                <Button size="sm" variant="ghost" aria-label="Remove" className="ml-auto" icon={<Trash2 className="h-4 w-4" />} onClick={() => setCart((c) => c.filter((x) => x.key !== l.key))} />
              </div>
              {l.serial_tracked && (
                <input className="input mt-2 h-9" aria-label="Serial numbers" placeholder={`Serial no. × ${l.qty} (comma-separated)`} value={l.serials.join(', ')}
                  onChange={(e) => setCart((c) => c.map((x) => (x.key === l.key ? { ...x, serials: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } : x)))} />
              )}
            </li>
          ))}
        </ul>
        <div className="border-t border-border p-3">
          {can('sales.discount.cashier') && (
            <div className="mb-2 flex items-center gap-2 text-sm">
              <label htmlFor="pos-disc" className="text-fg-muted">Discount</label>
              <input id="pos-disc" className="input h-9 w-28 text-right" inputMode="decimal" placeholder="0.00" value={discount} onChange={(e) => setDiscount(e.target.value)} />
              <span className="text-xs text-fg-muted">max {String(app?.settings?.cashier_discount_pct ?? 3)}% for walk-in / General</span>
            </div>
          )}
          {online ? <TotalsTable preview={preview} /> : (
            <div className="flex justify-between text-lg font-bold"><span>Total (offline estimate)</span><span className="tabular-nums">GH₵ {formatAmount(offlineTotals?.grandTotal ?? 0n)}</span></div>
          )}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Button variant="outline" size="lg" onClick={() => cart.length && window.confirm('Cancel this sale?') && clear()} icon={<X className="h-5 w-5" />}>Esc</Button>
            <Button variant="outline" size="lg" disabled={!lastPrint} onClick={() => setPrintOpen(true)} icon={<Printer className="h-5 w-5" />}>F10</Button>
            <Button size="lg" disabled={cart.length === 0} onClick={() => { setPayments([{ method: 'cash', amount: toDecimalString(grand) }]); setPayOpen(true) }}>Pay F9</Button>
          </div>
          <div className="mt-2 flex justify-between text-xs text-fg-muted"><Link to="/app/pos/tills" className="hover:underline">Till {till?.doc_no ?? ''}</Link><span>F2 search · F4 customer · F8 hold</span></div>
        </div>
      </section>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Pay GH₵ ${formatAmount(grand)}`} size="md"
        footer={<Button size="lg" loading={paying} onClick={pay}>{online ? 'Pay & Post' : 'Save offline'}</Button>}>
        <PaymentPanel rows={payments} setRows={setPayments} due={grand} onMomo={online && can('hubtel.use') ? () => void startMomo() : undefined} />
      </Modal>

      <Modal open={custOpen} onClose={() => setCustOpen(false)} title="Customer" size="sm">
        <Combobox label="Search customer" autoFocus value={customerId} valueLabel={customerName} queryKey="pos-customers"
          onChange={(v, item) => { if (v) { setCustomerId(v); setCustomerName(item?.label ?? ''); setCustOpen(false) } }}
          search={async (q) => (await searchTable('customers', ['display_name', 'phone', 'code'], q, 'id, display_name, phone, code', 15, (x) => x.eq('is_active', true).or(`is_walk_in.eq.false,walk_in_branch_id.eq.${branchId}`)))
            .map((c) => ({ value: String(c.id), label: String(c.display_name), sublabel: String(c.phone ?? c.code) }))} />
        {walkIn && <Button variant="outline" className="mt-3 w-full" onClick={() => { setCustomerId(walkIn.id); setCustomerName(walkIn.display_name ?? ''); setCustOpen(false) }}>Use Walk-in Customer</Button>}
      </Modal>

      <Modal open={heldOpen} onClose={() => setHeldOpen(false)} title="Held sales" size="sm">
        {cart.length > 0 && <Button className="mb-3 w-full" onClick={() => { setHeld((h) => [...h, { id: Math.random().toString(36).slice(2), at: new Date().toISOString(), customerId, customerName, lines: cart, discount }]); clear(); setHeldOpen(false) }}>Hold current sale</Button>}
        {held.length === 0 ? <p className="text-sm text-fg-muted">No held sales.</p> : (
          <ul className="divide-y divide-border">
            {held.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>{h.customerName} · {h.lines.length} items · {new Date(h.at).toLocaleTimeString()}</span>
                <span className="flex gap-1">
                  <Button size="sm" onClick={() => { setCart(h.lines); setCustomerId(h.customerId); setCustomerName(h.customerName); setDiscount(h.discount); setHeld((x) => x.filter((y) => y.id !== h.id)); setHeldOpen(false) }}>Resume</Button>
                  <Button size="sm" variant="ghost" aria-label="Discard" icon={<Trash2 className="h-4 w-4" />} onClick={() => setHeld((x) => x.filter((y) => y.id !== h.id))} />
                </span>
              </li>
            ))}
          </ul>
        )}
        {conflicts.length > 0 && (
          <div className="mt-4">
            <div className="label">Offline sales that need attention</div>
            {conflicts.map((c) => (
              <div key={c.ref} className="mb-2 rounded border border-amber-300 p-2 text-xs">
                <b>{c.ref}</b> · GH₵ {c.total} – {c.error}
                <div className="mt-1 flex gap-2"><Button size="sm" variant="outline" onClick={() => void sync()}>Retry</Button><Button size="sm" variant="ghost" onClick={async () => { await offlineQueue.remove(c.ref); await loadQueue() }}>Discard</Button></div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {scanOpen && <CameraScan onClose={() => setScanOpen(false)} onCode={(code) => { setScanOpen(false); const p = catalog.find((x) => x.barcodes.includes(code) || x.sku === code); if (p) add(p); else toast.error(`No product with barcode ${code}`) }} />}
      {momo && <MomoPrompt open onClose={() => setMomo(null)} invoiceId={momo.invoiceId} amount={momo.amount} onSuccess={() => { toast.success('MoMo received – sale posted'); setMomo(null); setPayOpen(false); clear() }} />}
      {lastPrint && <PrintDialog open={printOpen} onClose={() => setPrintOpen(false)} doc={lastPrint} docType="receipt" branchId={branchId} />}
    </div>
  )
}

function receiptPrint(docNo: string, cart: CartLine[], grand: bigint, change: bigint, customer: string, app: ReturnType<typeof useSession>['app'], branch: { name: string; address: string | null; phone: string | null } | null | undefined, offline: boolean,
  preview?: { taxable_total: number; taxes: { code: string; name: string; rate: number; amount: number }[]; subtotal: number; invoice_discount: number } | null): PrintDoc {
  return {
    title: offline ? 'Offline sale (pending)' : 'Sales Receipt', docNo, date: todayIso(),
    company: { name: app?.org?.trading_name ?? app?.org?.legal_name ?? '', tin: app?.org?.tin, logo: app?.org?.logo_light_path, phone: app?.org?.phone, momo: app?.org?.momo_details },
    branch: branch ? { name: branch.name, address: branch.address, phone: branch.phone } : null,
    party: { label: 'Customer', name: customer },
    lines: cart.map((l) => ({ description: l.name, qty: l.qty, unitPrice: l.unit_price, amount: toDecimalString(mulQty(toPesewas(l.unit_price), l.qty)), serials: l.serials })),
    totals: {
      subtotal: preview ? String(preview.subtotal) : toDecimalString(sum(cart.map((l) => mulQty(toPesewas(l.unit_price), l.qty)))),
      discount: preview ? String(preview.invoice_discount) : undefined,
      taxable: preview ? String(preview.taxable_total) : undefined,
      taxes: preview?.taxes.map((t) => ({ ...t, amount: String(t.amount) })),
      grandTotal: toDecimalString(grand),
    },
    extraMeta: change > 0n ? [{ label: 'Change', value: formatAmount(change) }] : undefined,
    footer: offline ? 'This sale was recorded offline and will be posted when the connection returns.' : 'Thank you! Goods sold are not returnable after 7 days.',
  }
}

function OpenTill({ branchId, onOpened }: { branchId: string; onOpened: () => void }) {
  const [float, setFloat] = useState('200.00')
  const [busy, setBusy] = useState(false)
  return (
    <div className="mx-auto max-w-sm pt-16">
      <div className="card space-y-4 p-6">
        <h1 className="text-lg font-semibold">Open your till</h1>
        <p className="text-sm text-fg-muted">Count the cash float in your drawer before you start selling.</p>
        <Input label="Opening float (GH₵)" inputMode="decimal" value={float} onChange={(e) => setFloat(e.target.value)} />
        <Button className="w-full" loading={busy} onClick={async () => {
          setBusy(true)
          try { await rpc('open_till', { p_branch: branchId, p_float: Number(float) }); onOpened() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
        }}>Open till</Button>
      </div>
    </div>
  )
}

function CameraScan({ onClose, onCode }: { onClose: () => void; onCode: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const ctl = new AbortController()
    if (video.current) scanWithCamera(video.current, ctl.signal).then(onCode).catch(() => undefined)
    return () => ctl.abort()
  }, [onCode])
  return (
    <Modal open onClose={onClose} title="Scan barcode" size="sm">
      <video ref={video} className="w-full rounded-brand bg-black" muted playsInline />
    </Modal>
  )
}
