import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase, db } from '@/lib/supabase'
import { friendlyError, rpc } from '@/lib/rpc'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { addDaysIso, formatDate, formatDateTime, formatQty, todayIso } from '@/lib/format'
import { publicImageUrl, uploadProductImage } from '@/lib/storage'
import { docLink } from '@/lib/docLinks'
import { printLabels } from '@/lib/labels'
import { Badge, Button, Card, DefinitionList, EmptyState, FileUpload, Input, Modal, PageHeader, Select, SkeletonRows, StatCard, Tabs, Textarea } from '@/components/ui'
import { ResourceForm } from '@/features/_framework/ResourceForm'
import { useOptions } from '@/features/_framework/lookup'
import { AuditPanel } from '@/features/_framework/Panels'
import type { FieldSpec, Row } from '@/features/_framework/types'

function productFields(cats: { value: string; label: string }[], units: { value: string; label: string }[]): FieldSpec[] {
  return [
    { name: 'sku', label: 'SKU', type: 'text', required: true, section: 'Product' },
    { name: 'name', label: 'Name', type: 'text', required: true, span: 2 },
    { name: 'category_id', label: 'Category', type: 'select', options: cats },
    { name: 'brand', label: 'Brand', type: 'text' },
    { name: 'unit_id', label: 'Base unit', type: 'select', options: units, required: true },
    { name: 'description', label: 'Description', type: 'textarea', span: 3 },
    { name: 'tax_class', label: 'Tax class', type: 'select', required: true, defaultValue: 'standard', options: [{ value: 'standard', label: 'Standard (VAT + NHIL + GETFund)' }, { value: 'zero_rated', label: 'Zero-rated' }, { value: 'exempt', label: 'Exempt' }], section: 'Tax and tracking' },
    { name: 'is_serial_tracked', label: 'Track serial numbers', type: 'checkbox' },
    { name: 'is_batch_tracked', label: 'Track batches / expiry', type: 'checkbox' },
    { name: 'is_service', label: 'Service (no stock)', type: 'checkbox' },
    { name: 'default_reorder_level', label: 'Default reorder level', type: 'qty', section: 'Replenishment' },
    { name: 'default_reorder_qty', label: 'Default reorder quantity', type: 'qty' },
    { name: 'show_in_store', label: 'Show in online store', type: 'checkbox', defaultValue: true },
    { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
  ]
}

/** Product card: details, images, barcodes, prices per tier (with history), reorder levels per branch, stock by bin, stock card. */
export function ProductCard() {
  const { id } = useParams()
  const isNew = id === 'new'
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { app, can } = useSession()
  const [tab, setTab] = useState('details')
  const cats = useOptions('product_categories', 'name', { order: 'name' })
  const units = useOptions('units', 'code', { order: 'code' })
  const { data: p, refetch } = useQuery({ queryKey: ['product', id], enabled: !isNew, queryFn: async () => (await supabase.from('products').select('*').eq('id', id!).single()).data })
  if ((!isNew && !p) || !cats.data || !units.data) return <SkeletonRows />
  const save = async (v: Row) => {
    try {
      if (isNew) {
        const { data, error } = await db.from('products').insert({ ...v, org_id: app?.org?.id }).select('id').single()
        if (error) throw error
        toast.success('Product created – prices were calculated for every tier once it has a cost')
        navigate(`/app/products/${(data as Row).id as string}`, { replace: true })
      } else {
        const { error } = await db.from('products').update(v).eq('id', id)
        if (error) throw error
        toast.success('Product saved')
        await refetch()
        await qc.invalidateQueries({ queryKey: ['dt', 'products'] })
      }
    } catch (e) { toast.error(friendlyError(e as { message: string; code?: string })) }
  }
  const form = <Card><ResourceForm formId="product-form" fields={productFields(cats.data, units.data)} initial={isNew ? { tax_class: 'standard', is_active: true, show_in_store: true, unit_id: units.data[0]?.value } : (p as unknown as Row)} onSubmit={save} disabled={!can('products.edit')} /></Card>
  if (isNew) return <div className="space-y-4"><PageHeader title="New product" crumbs={[{ label: 'Products', to: '/app/products' }, { label: 'New' }]} actions={<Button type="submit" form="product-form">Create</Button>} />{form}</div>
  return (
    <div className="space-y-4">
      <PageHeader title={p!.name} subtitle={p!.sku} crumbs={[{ label: 'Products', to: '/app/products' }, { label: p!.sku }]}
        status={<>{p!.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}{p!.is_serial_tracked && <Badge tone="purple">Serial-tracked</Badge>}</>}
        actions={tab === 'details' && can('products.edit') && <Button type="submit" form="product-form">Save</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Average cost (company-wide)" value={formatMoney(String(p!.avg_cost))} />
        <StatCard label="Last purchase cost" value={formatMoney(String(p!.last_cost))} />
        <StockTotal productId={p!.id} />
      </div>
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'details', label: 'Details' }, { id: 'images', label: 'Images' }, { id: 'barcodes', label: 'Barcodes & units' }, { id: 'prices', label: 'Prices' }, { id: 'reorder', label: 'Reorder levels' }, { id: 'stock', label: 'Stock by bin' }, { id: 'card', label: 'Stock card' }, { id: 'audit', label: 'Audit' }]} />
      {tab === 'details' && form}
      {tab === 'images' && <Images productId={p!.id} onChange={() => void refetch()} />}
      {tab === 'barcodes' && <Barcodes productId={p!.id} units={units.data} name={p!.name} sku={p!.sku} />}
      {tab === 'prices' && <Prices productId={p!.id} />}
      {tab === 'reorder' && <Reorder productId={p!.id} />}
      {tab === 'stock' && <StockByBin productId={p!.id} />}
      {tab === 'card' && <StockCard productId={p!.id} />}
      {tab === 'audit' && <AuditPanel table="products" recordId={p!.id} />}
    </div>
  )
}

function StockTotal({ productId }: { productId: string }) {
  const branchId = useWorkingBranch()
  const { data } = useQuery({ queryKey: ['p-stock-total', productId, branchId], queryFn: async () => (await supabase.from('v_available_by_branch').select('branch_id, on_hand, available_qty').eq('product_id', productId)).data ?? [] })
  const here = data?.find((d) => d.branch_id === branchId)
  return <>
    <StatCard label="On hand – this branch" value={formatQty(here?.on_hand ?? 0)} hint={`${formatQty(here?.available_qty ?? 0)} available`} />
    <StatCard label="On hand – all branches" value={formatQty((data ?? []).reduce((a, d) => a + Number(d.on_hand ?? 0), 0))} />
  </>
}

function Images({ productId, onChange }: { productId: string; onChange: () => void }) {
  const { app, can } = useSession()
  const { data = [], refetch } = useQuery({ queryKey: ['p-images', productId], queryFn: async () => (await supabase.from('product_images').select('*').eq('product_id', productId).order('sort_order')).data ?? [] })
  const makePrimary = async (img: { id: string; path: string; thumb_path: string | null }) => {
    await supabase.from('product_images').update({ is_primary: false }).eq('product_id', productId)
    await supabase.from('product_images').update({ is_primary: true }).eq('id', img.id)
    await supabase.from('products').update({ primary_image_path: img.path, thumb_path: img.thumb_path }).eq('id', productId)
    await refetch(); onChange()
  }
  return (
    <Card title="Images" actions={can('products.edit') && <FileUpload label="Upload images" accept="image/*" multiple onFiles={async (files) => {
      for (const f of files) {
        const up = await uploadProductImage(app!.org!.id, productId, f)
        await supabase.from('product_images').insert({ org_id: app!.org!.id, product_id: productId, path: up.path, thumb_path: up.thumb, is_primary: data.length === 0, sort_order: data.length })
        if (data.length === 0) await supabase.from('products').update({ primary_image_path: up.path, thumb_path: up.thumb }).eq('id', productId)
      }
      toast.success('Images uploaded and resized'); await refetch(); onChange()
    }} />}>
      {data.length === 0 ? <EmptyState title="No images" message="Upload a photo – a thumbnail is generated automatically." /> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {data.map((img) => (
            <figure key={img.id} className="relative overflow-hidden rounded-brand border border-border">
              <img src={publicImageUrl(img.thumb_path ?? img.path)} alt="" className="aspect-square w-full object-cover" />
              <figcaption className="flex justify-between p-1">
                {img.is_primary ? <Badge tone="green">Primary</Badge> : <Button size="sm" variant="ghost" icon={<Star className="h-4 w-4" />} onClick={() => void makePrimary(img)}>Primary</Button>}
                {can('products.edit') && !img.is_primary && <Button size="sm" variant="ghost" aria-label="Delete image" icon={<Trash2 className="h-4 w-4" />} onClick={async () => { await supabase.from('product_images').delete().eq('id', img.id); await refetch() }} />}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </Card>
  )
}

function Barcodes({ productId, units, name, sku }: { productId: string; units: { value: string; label: string }[]; name: string; sku: string }) {
  const { app, can } = useSession()
  const [code, setCode] = useState('')
  const [unit, setUnit] = useState('')
  const [pack, setPack] = useState('1')
  const [copies, setCopies] = useState('3')
  const { data = [], refetch } = useQuery({ queryKey: ['p-barcodes', productId], queryFn: async () => (await supabase.from('product_barcodes').select('*, units(code)').eq('product_id', productId)).data ?? [] })
  return (
    <Card title="Barcodes and pack sizes" actions={<div className="flex gap-2"><Input aria-label="Copies" className="w-20" inputMode="numeric" value={copies} onChange={(e) => setCopies(e.target.value.replace(/\D/g, ''))} />
      <Button size="sm" variant="outline" onClick={async () => {
        const { data: pr } = await supabase.from('product_prices').select('price, price_tiers!inner(code)').eq('product_id', productId).eq('price_tiers.code', 'GENERAL').maybeSingle()
        printLabels([{ code: data[0]?.barcode ?? sku, name, price: pr ? formatMoney(String(pr.price)) : null, copies: Number(copies) || 1 }], 'a4', app?.org?.trading_name ?? '')
      }}>Print shelf labels</Button></div>}>
      <ul className="mb-4 divide-y divide-border text-sm">
        {data.map((b) => <li key={b.id} className="flex items-center justify-between py-2"><span className="font-mono">{b.barcode}</span><span>{(b.units as { code: string } | null)?.code ?? 'base'} × {String(b.pack_qty)}</span>
          {can('products.edit') && <Button size="sm" variant="ghost" aria-label="Remove barcode" icon={<Trash2 className="h-4 w-4" />} onClick={async () => { await supabase.from('product_barcodes').delete().eq('id', b.id); await refetch() }} />}</li>)}
        {data.length === 0 && <li className="py-2 text-fg-muted">No barcodes yet.</li>}
      </ul>
      {can('products.edit') && (
        <div className="grid gap-2 sm:grid-cols-4">
          <Input label="Barcode" value={code} onChange={(e) => setCode(e.target.value)} />
          <Select label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Base unit" options={units} />
          <Input label="Pack quantity" inputMode="decimal" value={pack} onChange={(e) => setPack(e.target.value)} />
          <div className="flex items-end"><Button onClick={async () => {
            const { error } = await supabase.from('product_barcodes').insert({ org_id: app!.org!.id, product_id: productId, barcode: code.trim(), unit_id: unit || null, pack_qty: Number(pack) || 1 })
            if (error) return toast.error(friendlyError(error))
            setCode(''); await refetch()
          }}>Add barcode</Button></div>
        </div>
      )}
    </Card>
  )
}

function Prices({ productId }: { productId: string }) {
  const { can } = useSession()
  const [edit, setEdit] = useState<{ tierId: string; name: string; price: string } | null>(null)
  const [reason, setReason] = useState('')
  const { data: tiers = [] } = useQuery({ queryKey: ['tiers'], queryFn: async () => (await supabase.from('price_tiers').select('*').order('sort_order')).data ?? [] })
  const { data: prices = [], refetch } = useQuery({ queryKey: ['p-prices', productId], queryFn: async () => (await supabase.from('product_prices').select('*').eq('product_id', productId)).data ?? [] })
  const { data: history = [] } = useQuery({ queryKey: ['p-price-history', productId], queryFn: async () => (await supabase.from('price_history').select('*').eq('product_id', productId).order('effective_from', { ascending: false }).limit(50)).data ?? [] })
  const { data: costs = [] } = useQuery({ queryKey: ['p-cost-history', productId], queryFn: async () => (await supabase.from('cost_history').select('*').eq('product_id', productId).order('changed_at', { ascending: false }).limit(50)).data ?? [] })
  const tierName = (tid: string) => tiers.find((t) => t.id === tid)?.name ?? ''
  return (
    <div className="space-y-4">
      <Card title="Prices by tier" actions={can('pricing.edit') && <Button size="sm" variant="outline" onClick={async () => { const r = (await rpc('recalculate_prices', { p_product: productId, p_force_apply: false })) as unknown as { queued: number; applied: number }; toast.success(`${r.applied ?? 0} applied, ${r.queued ?? 0} queued for approval`); await refetch() }}>Recalculate from cost</Button>} bodyClassName="p-0">
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Tier</th><th className="px-3 py-2 text-left">Method</th><th className="px-3 py-2 text-right">Price</th><th className="px-3 py-2 text-left">Source</th><th className="px-3 py-2" /></tr></thead>
          <tbody>{tiers.map((t) => {
            const pr = prices.find((x) => x.price_tier_id === t.id)
            return <tr key={t.id} className="border-t border-border"><td className="px-3 py-2 font-medium">{t.name}</td><td className="px-3">{t.method} {String(t.value)}{t.method === 'addon' ? ' GH₵' : '%'} · {t.rounding.replace(/_/g, ' ')}{t.tax_inclusive ? ' · tax-inclusive' : ''}</td>
              <td className="num px-3 font-semibold">{pr ? formatMoney(String(pr.price)) : '—'}</td><td className="px-3">{pr?.is_manual ? <Badge tone="amber">Manual</Badge> : pr ? `from cost ${formatMoney(String(pr.computed_from_cost ?? 0))}` : ''}</td>
              <td className="px-3 text-right">{can('pricing.override') && <Button size="sm" variant="ghost" onClick={() => { setReason(''); setEdit({ tierId: t.id, name: t.name, price: pr ? String(pr.price) : '' }) }}>Set manually</Button>}</td></tr>
          })}</tbody></table>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Price history" bodyClassName="max-h-80 overflow-y-auto p-0">
          <table className="w-full text-sm"><tbody>{history.map((h) => <tr key={h.id} className="border-t border-border"><td className="px-3 py-1.5">{formatDateTime(h.effective_from)}</td><td className="px-3">{tierName(h.price_tier_id)}</td><td className="num px-3">{h.old_price !== null ? formatMoney(String(h.old_price)) : '—'} → {formatMoney(String(h.new_price))}</td><td className="px-3 text-xs text-fg-muted">{h.reason}</td></tr>)}</tbody></table>
        </Card>
        <Card title="Cost history" bodyClassName="max-h-80 overflow-y-auto p-0">
          <table className="w-full text-sm"><tbody>{costs.map((h) => <tr key={h.id} className="border-t border-border"><td className="px-3 py-1.5">{formatDateTime(h.changed_at)}</td><td className="px-3">{h.source_type}</td><td className="num px-3">{formatMoney(String(h.old_cost ?? 0))} → {formatMoney(String(h.new_cost))}</td></tr>)}</tbody></table>
        </Card>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Manual ${edit?.name ?? ''} price`} size="sm"
        footer={<Button disabled={reason.trim().length < 3} onClick={async () => { try { await rpc('set_manual_price', { p_product: productId, p_tier: edit!.tierId, p_price: Number(edit!.price), p_reason: reason }); toast.success('Price set'); setEdit(null); await refetch() } catch (e) { toast.error((e as Error).message) } }}>Save price</Button>}>
        <div className="space-y-3"><Input label="Price (GH₵)" inputMode="decimal" value={edit?.price ?? ''} onChange={(e) => setEdit((x) => (x ? { ...x, price: e.target.value } : x))} />
          <Textarea label="Reason (kept in price history)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="text-xs text-fg-muted">Manual prices are not overwritten by cost changes until you recalculate with “force”.</p></div>
      </Modal>
    </div>
  )
}

function Reorder({ productId }: { productId: string }) {
  const { app, can } = useSession()
  const { data: branches = [] } = useQuery({ queryKey: ['branches-all'], queryFn: async () => (await supabase.from('branches').select('id, code, name').order('code')).data ?? [] })
  const { data = [], refetch } = useQuery({ queryKey: ['p-reorder', productId], queryFn: async () => (await supabase.from('product_reorder_levels').select('*').eq('product_id', productId)).data ?? [] })
  const [vals, setVals] = useState<Record<string, { level: string; qty: string }>>({})
  return (
    <Card title="Reorder levels per branch" bodyClassName="p-0">
      <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Branch</th><th className="px-3 py-2 text-right">Reorder level</th><th className="px-3 py-2 text-right">Reorder qty</th><th /></tr></thead>
        <tbody>{branches.map((b) => {
          const r = data.find((x) => x.branch_id === b.id)
          const v = vals[b.id] ?? { level: r ? String(r.reorder_level) : '', qty: r ? String(r.reorder_qty) : '' }
          return <tr key={b.id} className="border-t border-border"><td className="px-3 py-1.5">{b.code} – {b.name}</td>
            <td className="px-3"><input aria-label="Reorder level" className="input h-9 text-right" disabled={!can('products.edit')} value={v.level} onChange={(e) => setVals((s) => ({ ...s, [b.id]: { ...v, level: e.target.value } }))} /></td>
            <td className="px-3"><input aria-label="Reorder quantity" className="input h-9 text-right" disabled={!can('products.edit')} value={v.qty} onChange={(e) => setVals((s) => ({ ...s, [b.id]: { ...v, qty: e.target.value } }))} /></td>
            <td className="px-3">{can('products.edit') && vals[b.id] && <Button size="sm" onClick={async () => {
              const { error } = await supabase.from('product_reorder_levels').upsert({ id: r?.id, org_id: app!.org!.id, branch_id: b.id, product_id: productId, reorder_level: Number(v.level || 0), reorder_qty: Number(v.qty || 0) }, { onConflict: 'branch_id,product_id' })
              if (error) return toast.error(friendlyError(error))
              setVals((s) => { const n = { ...s }; delete n[b.id]; return n }); await refetch(); toast.success('Saved')
            }}>Save</Button>}</td></tr>
        })}</tbody></table>
    </Card>
  )
}

function StockByBin({ productId }: { productId: string }) {
  const { data = [] } = useQuery({ queryKey: ['p-bins', productId], queryFn: async () => (await supabase.from('v_stock_on_hand').select('*').eq('product_id', productId).neq('qty', 0).order('branch_code')).data ?? [] })
  return (
    <Card title="Stock by branch and bin" bodyClassName="p-0">
      {data.length === 0 ? <EmptyState title="No stock" /> : (
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Branch</th><th className="px-3 py-2 text-left">Warehouse</th><th className="px-3 py-2 text-left">Bin</th><th className="px-3 py-2 text-right">On hand</th><th className="px-3 py-2 text-right">Reserved</th><th className="px-3 py-2 text-right">Available</th><th className="px-3 py-2 text-right">Value</th></tr></thead>
          <tbody>{data.map((r) => <tr key={r.bin_id} className="border-t border-border"><td className="px-3 py-1.5">{r.branch_code}</td><td className="px-3">{r.warehouse_name}</td><td className="px-3">{r.bin_code} {!r.is_sellable && <Badge>{r.bin_type}</Badge>}</td>
            <td className="num px-3">{formatQty(r.qty)}</td><td className="num px-3">{formatQty(r.reserved_qty)}</td><td className="num px-3 font-medium">{formatQty(r.available_qty)}</td><td className="num px-3">{formatMoney(String(r.value))}</td></tr>)}</tbody></table>
      )}
    </Card>
  )
}

export function StockCard({ productId, fixedBranch }: { productId: string; fixedBranch?: string | null }) {
  const working = useWorkingBranch()
  const [branch, setBranch] = useState<string>(fixedBranch ?? working ?? '')
  const [from, setFrom] = useState(addDaysIso(todayIso(), -90))
  const [to, setTo] = useState(todayIso())
  const branches = useOptions('branches', 'name', { order: 'code' })
  const { data = [] } = useQuery({ queryKey: ['stock-card', productId, branch, from, to], enabled: !!branch, queryFn: async () => (await rpc('rpt_stock_card', { p_product: productId, p_branch: branch, p_from: from, p_to: to })) as unknown as Row[] })
  const cols = useMemo(() => ['Date', 'Bin', 'Movement', 'In', 'Out', 'Unit cost', 'Running qty', 'Running value', 'Document', 'User'], [])
  return (
    <Card title="Stock card" actions={<div className="flex flex-wrap gap-2"><Select aria-label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)} options={branches.data ?? []} /><Input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} /></div>} bodyClassName="overflow-x-auto p-0">
      {data.length === 0 ? <EmptyState title="No movements in this period" /> : (
        <table className="w-full min-w-[800px] text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr>{cols.map((c) => <th key={c} className="px-3 py-2 text-left">{c}</th>)}</tr></thead>
          <tbody>{data.map((r) => {
            const link = docLink(r.doc_type as string, r.doc_id as string)
            return <tr key={String(r.id)} className="border-t border-border"><td className="px-3 py-1.5">{formatDate(r.doc_date as string)}</td><td className="px-3">{String(r.bin_code ?? '')}</td><td className="px-3">{String(r.move).replace('_', ' ')}</td>
              <td className="num px-3 text-green-700">{Number(r.qty_in) ? formatQty(r.qty_in as number) : ''}</td><td className="num px-3 text-red-700">{Number(r.qty_out) ? formatQty(r.qty_out as number) : ''}</td>
              <td className="num px-3">{formatMoney(String(r.unit_cost))}</td><td className="num px-3 font-medium">{formatQty(r.running_qty as number)}</td><td className="num px-3">{formatMoney(String(r.running_value))}</td>
              <td className="px-3">{link ? <Link className="text-primary" to={link}>{String(r.doc_no ?? '')}</Link> : String(r.doc_no ?? '')}</td><td className="px-3 text-xs">{String(r.user_name ?? '')}</td></tr>
          })}</tbody></table>
      )}
      <div className="p-3"><DefinitionList columns={2} items={[{ label: 'Running balances', value: 'Calculated by the database from the append-only stock ledger.' }]} /></div>
    </Card>
  )
}
