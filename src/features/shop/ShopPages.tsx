import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Minus, Plus, Search, ShoppingCart, Trash2, User } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { callEdge, rpc } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { formatMoney, mulQty, sum, toDecimalString, toPesewas } from '@/lib/money'
import { formatDate } from '@/lib/format'
import { publicImageUrl } from '@/lib/storage'
import { applyTheme, type Theme } from '@/lib/theme'
import { useDebounce } from '@/hooks/useDebounce'
import { Badge, Button, Card, DocumentStatusPill, EmptyState, Select, SkeletonRows, Textarea } from '@/components/ui'
import { OtpLogin } from '@/features/auth/OtpLogin'
import type { Row } from '@/features/_framework/types'

interface CartItem { id: string; name: string; price: string; qty: number; image: string | null }
const CART_KEY = 'shop:cart'
const BRANCH_KEY = 'shop:branch'
function readCart(): CartItem[] { try { return JSON.parse(localStorage.getItem(CART_KEY) ?? '[]') as CartItem[] } catch { return [] } }
function useCart() {
  const [cart, setCart] = useState<CartItem[]>(readCart)
  useEffect(() => { const h = () => setCart(readCart()); window.addEventListener('cart-change', h); return () => window.removeEventListener('cart-change', h) }, [])
  const save = (c: CartItem[]) => { localStorage.setItem(CART_KEY, JSON.stringify(c)); window.dispatchEvent(new Event('cart-change')) }
  return {
    cart,
    add: (p: Omit<CartItem, 'qty'>, qty = 1) => { const c = readCart(); const e = c.find((x) => x.id === p.id); save(e ? c.map((x) => (x.id === p.id ? { ...x, qty: x.qty + qty } : x)) : [...c, { ...p, qty }]); toast.success(`${p.name} added to cart`) },
    setQty: (id: string, qty: number) => save(readCart().map((x) => (x.id === id ? { ...x, qty: Math.max(1, qty) } : x))),
    remove: (id: string) => save(readCart().filter((x) => x.id !== id)),
    clear: () => save([]),
    total: sum(cart.map((x) => mulQty(toPesewas(x.price), x.qty))),
  }
}
function useCompany() { return useQuery({ queryKey: ['shop-company'], staleTime: 5 * 60_000, queryFn: async () => (await supabase.rpc('shop_company')).data as Row | null }) }

export function ShopLayout() {
  const { data: co } = useCompany()
  const { cart } = useCart()
  const { app } = useSession()
  const [branch, setBranch] = useState(localStorage.getItem(BRANCH_KEY) ?? '')
  useEffect(() => { if (co?.theme) applyTheme(co.theme as Partial<Theme>) }, [co?.theme])
  const branches = (co?.branches as Row[]) ?? []
  useEffect(() => { if (!branch && branches[0]) { setBranch(String(branches[0].id)); localStorage.setItem(BRANCH_KEY, String(branches[0].id)) } }, [branch, branches])
  if (co && co.store_enabled === false) return <div className="mx-auto max-w-md p-8"><EmptyState title="Our online store is closed" message="Please visit or call one of our branches." /></div>
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-10 border-b border-border bg-white/95 backdrop-blur dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link to="/shop" className="flex items-center gap-2 font-bold">{co?.logo ? <img src={publicImageUrl(co.logo as string, 'branding')} alt="" className="h-8" /> : null}{String(co?.name ?? 'Shop')}</Link>
          <nav className="ml-auto flex items-center gap-2 text-sm">
            <Select aria-label="Branch" value={branch} onChange={(e) => { setBranch(e.target.value); localStorage.setItem(BRANCH_KEY, e.target.value); window.dispatchEvent(new Event('branch-change')) }} options={branches.map((b) => ({ value: String(b.id), label: String(b.name) }))} />
            <NavLink to="/shop/orders" className="hidden items-center gap-1 sm:flex"><User className="h-4 w-4" />{app?.kind === 'customer' ? 'My orders' : 'Sign in'}</NavLink>
            <NavLink to="/shop/cart" className="relative flex items-center gap-1 rounded-brand border border-border px-3 py-2" aria-label={`Cart, ${cart.length} items`}><ShoppingCart className="h-4 w-4" /><span>{cart.reduce((a, c) => a + c.qty, 0)}</span></NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4"><Outlet /></main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-fg-muted">{String(co?.name ?? '')} · {String(co?.phone ?? '')} · Prices in GH₵. Stock shown is for the selected branch.</footer>
    </div>
  )
}

function useBranch() {
  const [b, setB] = useState(localStorage.getItem(BRANCH_KEY) ?? '')
  useEffect(() => { const h = () => setB(localStorage.getItem(BRANCH_KEY) ?? ''); window.addEventListener('branch-change', h); return () => window.removeEventListener('branch-change', h) }, [])
  return b || null
}

const AVAIL: Record<string, [string, 'green' | 'amber' | 'red']> = { in_stock: ['In stock', 'green'], low: ['Low stock', 'amber'], out: ['Out of stock', 'red'] }

export function ShopCatalog() {
  const branch = useBranch()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const dq = useDebounce(q, 300)
  const cat = params.get('cat')
  const page = Number(params.get('page') ?? 0)
  const { add } = useCart()
  const { data: cats = [] } = useQuery({ queryKey: ['shop-cats'], queryFn: async () => ((await supabase.rpc('shop_categories')).data ?? []) as Row[] })
  const { data = [], isLoading } = useQuery({ queryKey: ['shop', branch, dq, cat, page], queryFn: async () => ((await supabase.rpc('shop_catalog', { p_branch: branch as string, p_search: (dq || null) as string, p_category: cat as string, p_limit: 24, p_offset: page * 24 })).data ?? []) as Row[] })
  const total = Number(data[0]?.total_count ?? 0)
  return (
    <div className="space-y-4">
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-fg-muted" aria-hidden /><input className="input h-11 pl-10" placeholder="Search products" value={q} onChange={(e) => { setQ(e.target.value); setParams((p) => { p.delete('page'); return p }) }} aria-label="Search products" /></div>
      <div className="flex gap-2 overflow-x-auto">{[{ id: '', name: 'All' }, ...cats].map((c) => <button key={String(c.id)} onClick={() => setParams((p) => { if (c.id) p.set('cat', String(c.id)); else p.delete('cat'); p.delete('page'); return p })} className={`whitespace-nowrap rounded-full border px-4 py-1.5 text-sm ${String(cat ?? '') === String(c.id) ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-white dark:bg-slate-900'}`}>{String(c.name)}</button>)}</div>
      {isLoading ? <SkeletonRows /> : data.length === 0 ? <EmptyState title="No products found" /> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{data.map((p) => { const [label, tone] = AVAIL[String(p.availability)] ?? AVAIL.in_stock; return (
          <article key={String(p.id)} className="card flex flex-col overflow-hidden">
            <Link to={`/shop/product/${String(p.id)}`}><img src={publicImageUrl(p.image as string)} alt={String(p.name)} loading="lazy" className="aspect-square w-full bg-muted object-cover" /></Link>
            <div className="flex flex-1 flex-col p-3"><Link to={`/shop/product/${String(p.id)}`} className="line-clamp-2 text-sm font-medium hover:underline">{String(p.name)}</Link>
              <div className="mt-1 text-xs text-fg-muted">{String(p.brand ?? '')}</div>
              <div className="mt-auto flex items-center justify-between pt-2"><span className="font-semibold">{formatMoney(String(p.price))}</span><Badge tone={tone}>{label}</Badge></div>
              <Button size="sm" className="mt-2" disabled={p.availability === 'out'} onClick={() => add({ id: String(p.id), name: String(p.name), price: String(p.price), image: (p.image as string) ?? null })}>Add to cart</Button>
            </div>
          </article>) })}</div>
      )}
      {total > 24 && <div className="flex items-center justify-center gap-3"><Button variant="outline" disabled={page === 0} onClick={() => setParams((p) => { p.set('page', String(page - 1)); return p })}>Previous</Button><span className="text-sm">Page {page + 1} of {Math.ceil(total / 24)}</span><Button variant="outline" disabled={(page + 1) * 24 >= total} onClick={() => setParams((p) => { p.set('page', String(page + 1)); return p })}>Next</Button></div>}
    </div>
  )
}

export function ShopProduct() {
  const { id } = useParams()
  const branch = useBranch()
  const { add } = useCart()
  const [qty, setQty] = useState(1)
  const [img, setImg] = useState(0)
  const { data: p, isLoading } = useQuery({ queryKey: ['shop-product', id, branch], queryFn: async () => (await supabase.rpc('shop_product', { p_id: id!, p_branch: branch as string })).data as Row | null })
  if (isLoading) return <SkeletonRows />
  if (!p) return <EmptyState title="This product is not available online" action={<Link to="/shop"><Button>Back to the shop</Button></Link>} />
  const images = ((p.images as string[]) ?? []).length ? (p.images as string[]) : [p.image as string]
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div><img src={publicImageUrl(images[img])} alt={String(p.name)} className="aspect-square w-full rounded-brand bg-muted object-cover" />
        {images.length > 1 && <div className="mt-2 flex gap-2">{images.map((src, i) => <button key={src} onClick={() => setImg(i)} aria-label={`Image ${i + 1}`}><img src={publicImageUrl(src)} alt="" className={`h-16 w-16 rounded object-cover ${i === img ? 'ring-2 ring-primary' : ''}`} /></button>)}</div>}</div>
      <div className="space-y-3">
        <Link to="/shop" className="text-sm text-primary">← All products</Link>
        <h1 className="text-2xl font-bold">{String(p.name)}</h1><div className="text-sm text-fg-muted">{String(p.brand ?? '')} · {String(p.category ?? '')} · SKU {String(p.sku)}</div>
        <div className="text-3xl font-bold">{formatMoney(String(p.price))}</div><p className="text-xs text-fg-muted">{p.price_includes_tax ? 'Price includes VAT, NHIL and GETFund.' : 'Taxes are added at checkout.'}</p>
        <Badge tone={p.availability === 'out' ? 'red' : 'green'}>{p.availability === 'out' ? 'Out of stock at this branch' : 'Available'}</Badge>
        {p.description && <p className="whitespace-pre-wrap text-sm">{String(p.description)}</p>}
        <div className="flex items-center gap-2"><Button variant="outline" aria-label="Less" icon={<Minus className="h-4 w-4" />} onClick={() => setQty(Math.max(1, qty - 1))} /><input aria-label="Quantity" className="input h-10 w-16 text-center" value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1))} /><Button variant="outline" aria-label="More" icon={<Plus className="h-4 w-4" />} onClick={() => setQty(qty + 1)} />
          <Button size="lg" disabled={p.availability === 'out'} onClick={() => add({ id: String(p.id), name: String(p.name), price: String(p.price), image: (p.image as string) ?? null }, qty)}>Add to cart</Button></div>
      </div>
    </div>
  )
}

export function ShopCart() {
  const { cart, setQty, remove, total } = useCart()
  const navigate = useNavigate()
  if (!cart.length) return <EmptyState title="Your cart is empty" action={<Link to="/shop"><Button>Start shopping</Button></Link>} />
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Cart" className="lg:col-span-2" bodyClassName="p-0"><ul className="divide-y divide-border">{cart.map((c) => (
        <li key={c.id} className="flex items-center gap-3 p-3"><img src={publicImageUrl(c.image)} alt="" className="h-16 w-16 rounded object-cover" /><div className="min-w-0 flex-1"><div className="truncate font-medium">{c.name}</div><div className="text-sm text-fg-muted">{formatMoney(c.price)} each</div></div>
          <div className="flex items-center gap-1"><Button size="sm" variant="outline" aria-label="Less" icon={<Minus className="h-4 w-4" />} onClick={() => setQty(c.id, c.qty - 1)} /><span className="w-8 text-center">{c.qty}</span><Button size="sm" variant="outline" aria-label="More" icon={<Plus className="h-4 w-4" />} onClick={() => setQty(c.id, c.qty + 1)} /></div>
          <div className="w-24 text-right font-semibold">{formatMoney(toDecimalString(mulQty(toPesewas(c.price), c.qty)))}</div><Button size="sm" variant="ghost" aria-label="Remove" icon={<Trash2 className="h-4 w-4" />} onClick={() => remove(c.id)} /></li>
      ))}</ul></Card>
      <Card title="Summary"><div className="flex justify-between text-lg font-bold"><span>Items</span><span>{formatMoney(toDecimalString(total))}</span></div><p className="mt-1 text-xs text-fg-muted">Final total with taxes and delivery is confirmed at checkout.</p><Button className="mt-4 w-full" size="lg" onClick={() => navigate('/shop/checkout')}>Checkout</Button></Card>
    </div>
  )
}

export function ShopCheckout() {
  const { app, refresh } = useSession()
  const { cart, clear, total } = useCart()
  const branch = useBranch()
  const navigate = useNavigate()
  const { data: co } = useCompany()
  const [f, setF] = useState({ fulfilment: 'pickup', delivery_address: '', notes: '', pay_method: 'on_delivery' })
  const [busy, setBusy] = useState(false)
  if (!cart.length) return <EmptyState title="Your cart is empty" action={<Link to="/shop"><Button>Back to the shop</Button></Link>} />
  if (app?.kind !== 'customer') return <div className="mx-auto max-w-sm"><OtpLogin kind="customer" title="Sign in to check out" onDone={() => void refresh()} /><p className="mt-3 text-center text-xs text-fg-muted">New customer? Call {String(co?.phone ?? 'us')} to open an account – we’ll register your phone number.</p></div>
  const place = async () => {
    setBusy(true)
    try {
      const r = (await rpc('place_online_order', { p: { ...f, branch_id: branch, lines: cart.map((c) => ({ product_id: c.id, qty: c.qty })) } as never })) as unknown as Row
      clear()
      if (f.pay_method === 'online') {
        const pay = await callEdge<{ checkout_url: string }>('hubtel-checkout', { order_id: r.id, amount: Number(r.grand_total) })
        window.location.href = pay.checkout_url
        return
      }
      toast.success(`Order ${String(r.doc_no)} placed – we’ll SMS you when it’s ready`)
      navigate('/shop/orders')
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto grid max-w-4xl gap-4 md:grid-cols-2">
      <Card title="How would you like it?">
        <div className="space-y-3">
          <Select label="Fulfilment" value={f.fulfilment} onChange={(e) => setF({ ...f, fulfilment: e.target.value })} options={[{ value: 'pickup', label: 'Pick up at the branch' }, { value: 'delivery', label: 'Deliver to me' }]} />
          {f.fulfilment === 'delivery' && <Textarea label="Delivery address (include GhanaPost digital address)" value={f.delivery_address} onChange={(e) => setF({ ...f, delivery_address: e.target.value })} />}
          <Select label="Payment" value={f.pay_method} onChange={(e) => setF({ ...f, pay_method: e.target.value })} options={[{ value: 'online', label: 'Pay now (MoMo / card)' }, { value: 'on_delivery', label: f.fulfilment === 'pickup' ? 'Pay at pickup' : 'Pay on delivery' }]} />
          <Textarea label="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </div>
      </Card>
      <Card title="Order summary">
        <ul className="divide-y divide-border text-sm">{cart.map((c) => <li key={c.id} className="flex justify-between py-1"><span>{c.name} × {c.qty}</span><span>{formatMoney(toDecimalString(mulQty(toPesewas(c.price), c.qty)))}</span></li>)}</ul>
        <div className="mt-2 flex justify-between font-semibold"><span>Items</span><span>{formatMoney(toDecimalString(total))}</span></div>
        <p className="mt-1 text-xs text-fg-muted">Taxes and any delivery charge are calculated by our system when you place the order. Stock is reserved for you until the order is collected or cancelled.</p>
        <Button className="mt-4 w-full" size="lg" loading={busy} onClick={() => void place()}>Place order</Button>
      </Card>
    </div>
  )
}

export function ShopOrders() {
  const { app, refresh, signOut } = useSession()
  const { data = [], isLoading } = useQuery({ queryKey: ['my-orders', app?.kind], enabled: app?.kind === 'customer', queryFn: async () => (await supabase.from('online_orders').select('id, doc_no, created_at, status, fulfilment, grand_total, pay_method, paid_amount').order('created_at', { ascending: false })).data ?? [] })
  const rows = useMemo(() => data, [data])
  if (app?.kind !== 'customer') return <div className="mx-auto max-w-sm"><OtpLogin kind="customer" title="Sign in" onDone={() => void refresh()} /></div>
  if (isLoading) return <SkeletonRows />
  return (
    <Card title="My orders" actions={<div className="flex gap-2"><Link to="/portal"><Button variant="outline">My account</Button></Link><Button variant="ghost" onClick={() => void signOut()}>Sign out</Button></div>} bodyClassName="p-0">
      {rows.length === 0 ? <EmptyState title="No orders yet" /> : <table className="w-full text-sm"><tbody>{rows.map((o) => <tr key={o.id} className="border-t border-border"><td className="px-3 py-2 font-medium">{o.doc_no}</td><td className="px-3">{formatDate(o.created_at)}</td><td className="px-3">{o.fulfilment}</td><td className="num px-3">{formatMoney(String(o.grand_total))}</td><td className="px-3"><DocumentStatusPill status={o.status} /></td></tr>)}</tbody></table>}
    </Card>
  )
}
