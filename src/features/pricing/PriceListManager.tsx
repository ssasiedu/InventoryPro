import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError, rpc } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDateTime } from '@/lib/format'
import { exportRows } from '@/lib/export'
import { Badge, Button, Card, Checkbox, EmptyState, Input, Modal, PageHeader, Select, Tabs, Textarea } from '@/components/ui'
import { useDebounce } from '@/hooks/useDebounce'
import { useOptions } from '@/features/_framework/lookup'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import type { Row } from '@/features/_framework/types'

const METHODS = [{ value: 'markup', label: 'Markup % on cost' }, { value: 'margin', label: 'Margin % of price' }, { value: 'addon', label: 'Fixed add-on (GH₵)' }, { value: 'manual', label: 'Manual only' }]
const ROUNDING = ['none', 'nearest_0_10', 'nearest_0_50', 'nearest_1_00', 'up_0_10', 'up_0_50', 'up_1_00'].map((r) => ({ value: r, label: r === 'none' ? 'No rounding' : r.replace('nearest_', 'Nearest ').replace('up_', 'Up to ').replace('_', '.') }))

/** Price lists: products × tiers grid, tier formulas, category/product rules, recalculation and the approval queue. */
export function PriceListManager() {
  const { can } = useSession()
  const [tab, setTab] = useState('grid')
  const { data: pending = 0 } = useQuery({ queryKey: ['price-queue-count'], queryFn: async () => (await supabase.from('price_recalc_queue').select('id', { count: 'exact', head: true }).eq('status', 'pending')).count ?? 0 })
  return (
    <div className="space-y-4">
      <PageHeader title="Price lists" subtitle="Prices follow cost automatically; changes above the threshold wait for approval."
        actions={can('pricing.edit') && <Button variant="outline" onClick={async () => { try { const r = (await rpc('recalculate_prices', { p_product: null as unknown as string, p_force_apply: false })) as unknown as { applied: number; queued: number }; toast.success(`${r.applied} prices updated · ${r.queued} queued for approval`) } catch (e) { toast.error((e as Error).message) } }}>Recalculate all</Button>} />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'grid', label: 'Price grid' }, { id: 'tiers', label: 'Tier formulas' }, { id: 'rules', label: 'Category / product rules' }, { id: 'promotions', label: 'Promotions' }, { id: 'queue', label: `Approval queue${pending ? ` (${pending})` : ''}` }]} />
      {tab === 'grid' && <PriceGrid />}
      {tab === 'tiers' && <TierFormulas />}
      {tab === 'rules' && <Rules />}
      {tab === 'promotions' && <Promotions />}
      {tab === 'queue' && <Queue />}
    </div>
  )
}

function PriceGrid() {
  const { can } = useSession()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const q = useDebounce(search, 300)
  const cats = useOptions('product_categories', 'name', { order: 'name' })
  const [edit, setEdit] = useState<{ product: string; tier: string; label: string; price: string } | null>(null)
  const [reason, setReason] = useState('')
  const qc = useQueryClient()
  const { data: tiers = [] } = useQuery({ queryKey: ['tiers'], queryFn: async () => (await supabase.from('price_tiers').select('*').order('sort_order')).data ?? [] })
  const { data: products = [] } = useQuery({
    queryKey: ['price-grid-products', q, category],
    queryFn: async () => {
      let x = supabase.from('products').select('id, sku, name, avg_cost, category_id').eq('is_active', true).order('name').limit(200)
      if (q) x = x.or(`name.ilike.%${q}%,sku.ilike.%${q}%`)
      if (category) x = x.eq('category_id', category)
      return (await x).data ?? []
    },
  })
  const ids = products.map((p) => p.id)
  const { data: prices = [] } = useQuery({ queryKey: ['price-grid-prices', ids.join(',')], enabled: ids.length > 0, queryFn: async () => (await supabase.from('product_prices').select('product_id, price_tier_id, price, is_manual').in('product_id', ids)).data ?? [] })
  const priceOf = (p: string, t: string) => prices.find((x) => x.product_id === p && x.price_tier_id === t)
  const rows = products.map((p) => ({ sku: p.sku, name: p.name, avg_cost: String(p.avg_cost), ...Object.fromEntries(tiers.map((t) => [t.id, String(priceOf(p.id, t.id)?.price ?? '')])) }))
  const exportCols = [{ key: 'sku', header: 'SKU' }, { key: 'name', header: 'Product' }, { key: 'avg_cost', header: 'Avg cost' }, ...tiers.map((t) => ({ key: t.id, header: t.name }))]
  return (
    <Card actions={<div className="flex flex-wrap gap-2"><Input aria-label="Search" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} /><Select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="All categories" options={cats.data ?? []} />
      <Button variant="outline" onClick={() => exportRows(rows, exportCols, 'xlsx', 'Price list')}>Export Excel</Button><Button variant="outline" onClick={() => exportRows(rows, exportCols, 'pdf', 'Price list')}>Export PDF</Button></div>} bodyClassName="overflow-x-auto p-0">
      {products.length === 0 ? <EmptyState title="No products" /> : (
        <table className="w-full min-w-[720px] text-sm">
          <thead className="sticky top-0 bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Product</th><th className="px-3 py-2 text-right">Avg cost</th>{tiers.map((t) => <th key={t.id} className="px-3 py-2 text-right">{t.name}</th>)}</tr></thead>
          <tbody>{products.map((p) => (
            <tr key={p.id} className="border-t border-border">
              <td className="px-3 py-1.5"><Link className="hover:underline" to={`/app/products/${p.id}`}>{p.sku} – {p.name}</Link></td>
              <td className="num px-3 text-fg-muted">{formatMoney(String(p.avg_cost))}</td>
              {tiers.map((t) => {
                const pr = priceOf(p.id, t.id)
                return <td key={t.id} className="num px-3"><button disabled={!can('pricing.override')} className="rounded px-1 hover:bg-muted" onClick={() => { setReason(''); setEdit({ product: p.id, tier: t.id, label: `${p.name} – ${t.name}`, price: String(pr?.price ?? '') }) }}>
                  {pr ? formatMoney(String(pr.price)) : '—'}{pr?.is_manual && <span className="ml-1 text-[10px] text-amber-700" title="Manual price">M</span>}</button></td>
              })}
            </tr>
          ))}</tbody>
        </table>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.label ?? ''} size="sm"
        footer={<Button disabled={reason.trim().length < 3} onClick={async () => { try { await rpc('set_manual_price', { p_product: edit!.product, p_tier: edit!.tier, p_price: Number(edit!.price), p_reason: reason }); toast.success('Price updated'); setEdit(null); await qc.invalidateQueries({ queryKey: ['price-grid-prices'] }) } catch (e) { toast.error((e as Error).message) } }}>Save</Button>}>
        <div className="space-y-3"><Input label="Price (GH₵)" inputMode="decimal" value={edit?.price ?? ''} onChange={(e) => setEdit((x) => (x ? { ...x, price: e.target.value } : x))} /><Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      </Modal>
    </Card>
  )
}

function TierFormulas() {
  const { can } = useSession()
  const { data: tiers = [], refetch } = useQuery({ queryKey: ['tiers'], queryFn: async () => (await supabase.from('price_tiers').select('*').order('sort_order')).data ?? [] })
  const [draft, setDraft] = useState<Record<string, { method: string; value: string; rounding: string; tax_inclusive: boolean }>>({})
  return (
    <Card title="Tier formulas" bodyClassName="p-0">
      <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Tier</th><th className="px-3 py-2 text-left">Method</th><th className="px-3 py-2 text-right">Value</th><th className="px-3 py-2 text-left">Rounding</th><th className="px-3 py-2 text-left">Prices include tax</th><th /></tr></thead>
        <tbody>{tiers.map((t) => {
          const d = draft[t.id] ?? { method: t.method, value: String(t.value), rounding: t.rounding, tax_inclusive: t.tax_inclusive }
          const set = (k: string, v: unknown) => setDraft((s) => ({ ...s, [t.id]: { ...d, [k]: v } }))
          return <tr key={t.id} className="border-t border-border"><td className="px-3 py-2 font-medium">{t.name} <span className="text-xs text-fg-muted">{t.code}</span></td>
            <td className="px-3"><Select aria-label="Method" disabled={!can('pricing.edit')} value={d.method} options={METHODS} onChange={(e) => set('method', e.target.value)} /></td>
            <td className="px-3"><input aria-label="Value" className="input h-9 w-24 text-right" disabled={!can('pricing.edit')} value={d.value} onChange={(e) => set('value', e.target.value)} /></td>
            <td className="px-3"><Select aria-label="Rounding" disabled={!can('pricing.edit')} value={d.rounding} options={ROUNDING} onChange={(e) => set('rounding', e.target.value)} /></td>
            <td className="px-3"><Checkbox label="" checked={d.tax_inclusive} disabled={!can('pricing.edit')} onChange={(v) => set('tax_inclusive', v)} /></td>
            <td className="px-3">{draft[t.id] && <Button size="sm" onClick={async () => {
              const { error } = await supabase.from('price_tiers').update({ method: d.method as 'markup', value: Number(d.value), rounding: d.rounding as 'none', tax_inclusive: d.tax_inclusive }).eq('id', t.id)
              if (error) return toast.error(friendlyError(error))
              toast.success('Tier saved – run “Recalculate all” to refresh prices'); setDraft((s) => { const n = { ...s }; delete n[t.id]; return n }); await refetch()
            }}>Save</Button>}</td></tr>
        })}</tbody></table>
      <p className="p-3 text-xs text-fg-muted">Markup: price = cost × (1 + %). Margin: price = cost ÷ (1 − %). Add-on: price = cost + amount. Rules for a category or a single product override the tier formula.</p>
    </Card>
  )
}

function Rules() {
  const { app, can } = useSession()
  const tiers = useOptions('price_tiers', 'name', { order: 'sort_order' })
  const cats = useOptions('product_categories', 'name', { order: 'name' })
  const { data = [], refetch } = useQuery({ queryKey: ['price-rules'], queryFn: async () => (await supabase.from('price_rules').select('*, price_tiers(name), product_categories(name), products(sku, name)')).data ?? [] })
  const [f, setF] = useState({ price_tier_id: '', category_id: '', method: 'markup', value: '', rounding: 'none' })
  const label = useMemo(() => (r: (typeof data)[number]) => (r.products ? `${(r.products as { sku: string }).sku}` : (r.product_categories as { name: string } | null)?.name ?? 'All'), [])
  return (
    <Card title="Overrides">
      <ul className="mb-4 divide-y divide-border text-sm">
        {data.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 py-2"><span><Badge>{(r.price_tiers as { name: string } | null)?.name}</Badge> {label(r)}</span><span>{r.method} {String(r.value)} · {r.rounding}</span>
          {can('pricing.edit') && <Button size="sm" variant="ghost" onClick={async () => { await supabase.from('price_rules').delete().eq('id', r.id); await refetch() }}>Remove</Button>}</li>)}
        {data.length === 0 && <li className="py-2 text-fg-muted">No overrides – tier formulas apply to every product.</li>}
      </ul>
      {can('pricing.edit') && (
        <div className="grid gap-2 sm:grid-cols-6">
          <Select label="Tier" value={f.price_tier_id} onChange={(e) => setF({ ...f, price_tier_id: e.target.value })} options={tiers.data ?? []} />
          <Select label="Category" value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })} options={cats.data ?? []} />
          <Select label="Method" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={METHODS} />
          <Input label="Value" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
          <Select label="Rounding" value={f.rounding} onChange={(e) => setF({ ...f, rounding: e.target.value })} options={ROUNDING} />
          <div className="flex items-end"><Button onClick={async () => {
            const { error } = await supabase.from('price_rules').insert({ org_id: app!.org!.id, price_tier_id: f.price_tier_id, category_id: f.category_id || null, method: f.method as 'markup', value: Number(f.value), rounding: f.rounding as 'none' })
            if (error) return toast.error(friendlyError(error))
            await refetch(); toast.success('Rule added')
          }}>Add rule</Button></div>
        </div>
      )}
      <p className="mt-2 text-xs text-fg-muted">Product-specific overrides can be set from the product’s Prices tab.</p>
    </Card>
  )
}

/** Time-boxed promotional prices: a % off or a fixed price per tier, category or product. tier_price() applies the best active one. */
function Promotions() {
  const tiers = useOptions('price_tiers', 'name', { order: 'sort_order' })
  const cats = useOptions('product_categories', 'name', { order: 'name' })
  return (
    <ResourcePage config={{
      key: 'promotions', title: 'Promotions', singular: 'Promotion', from: 'promotions', select: '*, price_tiers(name), product_categories(name), products(sku, name)', search: ['name'], branchCol: null, editPerm: 'pricing.edit', viewPerm: 'pricing.view', defaultSort: { key: 'starts_at', dir: 'desc' }, deletable: true,
      columns: [
        { key: 'name', header: 'Promotion', mobile: 'title' },
        { key: 'scope', header: 'Applies to', mobile: 'subtitle', cell: (r) => [ (r.price_tiers as Row | null)?.name ?? 'All tiers', (r.products as Row | null)?.sku ?? (r.product_categories as Row | null)?.name ?? 'all products'].join(' · ') },
        { key: 'deal', header: 'Deal', cell: (r) => (r.fixed_price !== null ? formatMoney(String(r.fixed_price)) : `${String(r.discount_pct)}% off`) },
        { key: 'starts_at', header: 'From', cell: (r) => formatDateTime(r.starts_at as string) }, { key: 'ends_at', header: 'To', cell: (r) => formatDateTime(r.ends_at as string) },
        { key: 'is_active', header: 'Status', mobile: 'meta', cell: (r) => { const now = new Date().toISOString(); return !r.is_active ? <Badge>Off</Badge> : (r.starts_at as string) > now ? <Badge tone="teal">Scheduled</Badge> : (r.ends_at as string) < now ? <Badge>Ended</Badge> : <Badge tone="green">Running</Badge> } },
      ],
      fields: [
        { name: 'name', label: 'Name', type: 'text', required: true, span: 2 }, { name: 'price_tier_id', label: 'Tier (blank = all)', type: 'select', options: tiers.data ?? [] },
        { name: 'category_id', label: 'Category', type: 'select', options: cats.data ?? [] }, { name: 'product_id', label: 'Or one product', type: 'lookup', lookup: { table: 'products', label: (r) => `${String(r.sku)} – ${String(r.name)}`, search: ['sku', 'name'] } },
        { name: 'discount_pct', label: '% off the tier price', type: 'percent' }, { name: 'fixed_price', label: 'Or fixed price (GH₵)', type: 'money' },
        { name: 'starts_at', label: 'Starts', type: 'date', required: true }, { name: 'ends_at', label: 'Ends', type: 'date', required: true }, { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
      ],
    }} />
  )
}

function Queue() {
  const { can } = useSession()
  const qc = useQueryClient()
  const [sel, setSel] = useState<string[]>([])
  const { data = [], refetch } = useQuery({ queryKey: ['price-queue'], queryFn: async () => (await supabase.from('price_recalc_queue').select('*, products(sku, name), price_tiers(name)').eq('status', 'pending').order('created_at')).data ?? [] })
  const decide = async (approve: boolean) => {
    try { await rpc('decide_price_changes', { p_ids: sel, p_approve: approve }); toast.success(approve ? 'Prices applied' : 'Changes rejected'); setSel([]); await refetch(); await qc.invalidateQueries({ queryKey: ['price-queue-count'] }) } catch (e) { toast.error((e as Error).message) }
  }
  return (
    <Card title="Price changes waiting for approval" actions={can('pricing.approve') && <div className="flex gap-2"><Button size="sm" disabled={!sel.length} onClick={() => void decide(true)}>Approve selected</Button><Button size="sm" variant="outline" disabled={!sel.length} onClick={() => void decide(false)}>Reject selected</Button></div>} bodyClassName="p-0">
      {data.length === 0 ? <EmptyState title="Nothing waiting" /> : (
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2"><input type="checkbox" aria-label="Select all" checked={sel.length === data.length} onChange={(e) => setSel(e.target.checked ? data.map((d) => d.id) : [])} /></th><th className="px-3 py-2 text-left">Product</th><th className="px-3 py-2 text-left">Tier</th><th className="px-3 py-2 text-right">Current</th><th className="px-3 py-2 text-right">Proposed</th><th className="px-3 py-2 text-right">Change</th><th className="px-3 py-2 text-right">Cost basis</th><th className="px-3 py-2 text-left">Queued</th></tr></thead>
          <tbody>{data.map((r) => {
            const pct = Number(r.current_price) ? ((Number(r.proposed_price) - Number(r.current_price)) / Number(r.current_price)) * 100 : 0
            return <tr key={r.id} className="border-t border-border"><td className="px-3"><input type="checkbox" aria-label="Select" checked={sel.includes(r.id)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))} /></td>
              <td className="px-3 py-1.5">{(r.products as { sku: string; name: string } | null)?.sku} – {(r.products as { name: string } | null)?.name}</td><td className="px-3">{(r.price_tiers as { name: string } | null)?.name}</td>
              <td className="num px-3">{formatMoney(String(r.current_price ?? 0))}</td><td className="num px-3 font-semibold">{formatMoney(String(r.proposed_price))}</td><td className={`num px-3 ${pct > 0 ? 'text-red-700' : 'text-green-700'}`}>{pct.toFixed(1)}%</td>
              <td className="num px-3">{formatMoney(String(r.cost_basis))}</td><td className="px-3 text-xs">{formatDateTime(r.created_at)}</td></tr>
          })}</tbody></table>
      )}
    </Card>
  )
}
