import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, ScanLine } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { asPosting, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, formatQty } from '@/lib/format'
import { cameraScanSupported, scanWithCamera } from '@/lib/barcode'
import { Badge, Button, ConfirmDialog, DataTable, DocumentStatusPill, EmptyState, Input, Modal, PageHeader, Select, SkeletonRows, StatCard, Textarea, type Column } from '@/components/ui'
import { useOptions } from '@/features/_framework/lookup'
import type { Row } from '@/features/_framework/types'

export function StockCountList() {
  const { branchId, can } = useSession()
  const working = useWorkingBranch()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [warehouse, setWarehouse] = useState('')
  const [notes, setNotes] = useState('')
  const whs = useOptions('warehouses', 'name', { order: 'code' })
  const { data: myWhs = [] } = useQuery({ queryKey: ['wh', working], enabled: !!working, queryFn: async () => (await supabase.from('warehouses').select('id, name').eq('branch_id', working!).eq('is_in_transit', false)).data ?? [] })
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'stock_counts', search: ['doc_no', 'notes'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Count', mobile: 'title' },
    { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) },
    { key: 'warehouse_id', header: 'Warehouse', cell: (r) => whs.data?.find((w) => w.value === r.warehouse_id)?.label ?? 'All', mobile: 'subtitle' },
    { key: 'notes', header: 'Notes' },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' },
  ]
  return (
    <div>
      <PageHeader title="Stock counts" subtitle="System quantities are frozen when the count starts; posting creates the variance adjustment."
        actions={can('inventory.count') && working && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Start count</Button>} />
      <DataTable<Row> id="counts" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Stock counts" rowLink={(r) => `/app/inventory/counts/${r.id as string}`} />
      <Modal open={open} onClose={() => setOpen(false)} title="Start a stock count" size="sm" footer={<Button onClick={async () => {
        try { const id = (await rpc('start_stock_count', { p_branch: working!, p_warehouse: (warehouse || null) as string, p_notes: notes })) as unknown as string; navigate(`/app/inventory/counts/${id}`) } catch (e) { toast.error((e as Error).message) }
      }}>Start</Button>}>
        <div className="space-y-3"><Select label="Warehouse" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} placeholder="Whole branch" options={myWhs.map((w) => ({ value: w.id, label: w.name }))} /><Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </Modal>
    </div>
  )
}

interface CountLine { id: string; product_id: string; bin_id: string; system_qty: number; counted_qty: number | null; variance: number | null; products: { sku: string; name: string; avg_cost: number } | null; bins: { code: string } | null }

/** Mobile-friendly count sheet: scan a barcode or search, enter the counted quantity per bin; blind mode hides system quantities. */
export function StockCountPage() {
  const { id } = useParams()
  const { can, setting } = useSession()
  const qc = useQueryClient()
  const scanRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [onlyOpen, setOnlyOpen] = useState(false)
  const [entry, setEntry] = useState<Record<string, string>>({})
  const [postOpen, setPostOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [camera, setCamera] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const blind = Boolean(setting('inventory.blind_counts', true))
  const { data: count, refetch: refetchCount } = useQuery({ queryKey: ['count', id], queryFn: async () => (await supabase.from('stock_counts').select('*').eq('id', id!).single()).data })
  const { data: lines = [], refetch } = useQuery({ queryKey: ['count-lines', id], queryFn: async () => ((await supabase.from('stock_count_lines').select('*, products(sku, name, avg_cost), bins(code)').eq('count_id', id!).order('product_id')).data ?? []) as unknown as CountLine[] })
  const { data: barcodes = [] } = useQuery({ queryKey: ['count-barcodes', id], enabled: lines.length > 0, queryFn: async () => (await supabase.from('product_barcodes').select('product_id, barcode').in('product_id', [...new Set(lines.map((l) => l.product_id))])).data ?? [] })
  if (!count) return <SkeletonRows />
  const editable = count.status === 'draft' && can('inventory.count')
  const shown = lines.filter((l) => {
    if (onlyOpen && l.counted_qty !== null) return false
    if (!search) return true
    const s = search.toLowerCase()
    return `${l.products?.sku} ${l.products?.name} ${l.bins?.code}`.toLowerCase().includes(s) || barcodes.some((b) => b.product_id === l.product_id && b.barcode === search.trim())
  })
  const counted = lines.filter((l) => l.counted_qty !== null).length
  const varianceValue = lines.reduce((a, l) => a + (l.counted_qty !== null ? (Number(l.counted_qty) - Number(l.system_qty)) * Number(l.products?.avg_cost ?? 0) : 0), 0)
  const save = async (l: CountLine) => {
    const v = entry[l.id]
    if (v === undefined || v === '') return
    try { await rpc('record_count', { p_count: count.id, p_product: l.product_id, p_bin: l.bin_id, p_qty: Number(v) }); setEntry((e) => { const n = { ...e }; delete n[l.id]; return n }); await refetch() } catch (e) { toast.error((e as Error).message) }
  }
  return (
    <div className="space-y-4">
      <PageHeader title={`Stock count ${count.doc_no ?? ''}`} crumbs={[{ label: 'Stock counts', to: '/app/inventory/counts' }, { label: count.doc_no ?? '' }]} status={<DocumentStatusPill status={count.status} />}
        actions={editable && <>
          <Button variant="outline" onClick={() => setAddOpen(true)}>Add item found</Button>
          <Button variant="danger" onClick={() => setCancelOpen(true)}>Cancel count</Button>
          {can('inventory.adjust.post') && <Button onClick={() => setPostOpen(true)}>Post count</Button>}
        </>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Lines counted" value={`${counted} / ${lines.length}`} />
        <StatCard label="Frozen at" value={formatDate(count.frozen_at)} />
        {!blind || count.status !== 'draft' ? <StatCard label="Variance value so far" value={formatMoney(varianceValue.toFixed(2))} tone={varianceValue < 0 ? 'danger' : 'default'} /> : <StatCard label="Mode" value="Blind count" hint="System quantities are hidden until posting" />}
      </div>
      <div className="flex flex-wrap gap-2">
        <input ref={scanRef} autoFocus className="input h-12 flex-1 text-base" placeholder="Scan barcode or search product / bin" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search count lines" />
        {cameraScanSupported() && <Button variant="outline" size="lg" icon={<ScanLine className="h-5 w-5" />} aria-label="Scan with camera" onClick={() => setCamera(true)} />}
        <Button variant={onlyOpen ? 'primary' : 'outline'} size="lg" onClick={() => setOnlyOpen((v) => !v)}>Not yet counted</Button>
      </div>
      {shown.length === 0 ? <EmptyState title="No lines match" /> : (
        <ul className="divide-y divide-border rounded-brand border border-border bg-white dark:bg-slate-900">
          {shown.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1"><div className="font-medium">{l.products?.name}</div><div className="text-xs text-fg-muted">{l.products?.sku} · bin <b>{l.bins?.code}</b>{(!blind || count.status !== 'draft') && ` · system ${formatQty(l.system_qty)}`}</div></div>
              {l.counted_qty !== null && <Badge tone={blind && count.status === 'draft' ? 'gray' : Number(l.variance) === 0 ? 'green' : 'red'}>Counted {formatQty(l.counted_qty)}{(!blind || count.status !== 'draft') && Number(l.variance) !== 0 ? ` (${Number(l.variance) > 0 ? '+' : ''}${formatQty(l.variance ?? 0)})` : ''}</Badge>}
              {editable && <div className="flex gap-2"><input aria-label={`Counted quantity for ${l.products?.name ?? ''}`} className="input h-11 w-24 text-right text-base" inputMode="decimal" value={entry[l.id] ?? ''} onChange={(e) => setEntry((x) => ({ ...x, [l.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { void save(l); scanRef.current?.focus() } }} />
                <Button size="lg" onClick={() => void save(l)}>Save</Button></div>}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={postOpen} onClose={() => setPostOpen(false)} title="Post this count?" confirmLabel="Post"
        message={`${lines.length - counted} line(s) are not counted and will be left unchanged. Variances post as a stock adjustment (Inventory vs Inventory Adjustments) and may need approval above the threshold.`}
        onConfirm={async () => { try { const r = asPosting(await rpc('post_stock_count', { p_count: count.id })); toast[r.status === 'approval_required' ? 'warning' : 'success'](r.status === 'approval_required' ? 'Variance adjustment sent for approval' : `Posted · ${String(r.variances ?? 0)} variance line(s)`); setPostOpen(false); await refetchCount(); await refetch() } catch (e) { toast.error((e as Error).message) } }} />
      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this count?" danger requireReason confirmLabel="Cancel count" message="Counted quantities are discarded and no adjustment is posted."
        onConfirm={async (reason) => { try { await rpc('cancel_document', { p_table: 'stock_counts', p_id: count.id, p_reason: reason ?? '' }); setCancelOpen(false); await refetchCount() } catch (e) { toast.error((e as Error).message) } }} />
      {camera && <CameraModal onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); setSearch(c) }} />}
      {addOpen && <AddFound countId={count.id} branchId={count.branch_id} onClose={() => { setAddOpen(false); void refetch(); void qc.invalidateQueries({ queryKey: ['count-barcodes', id] }) }} />}
    </div>
  )
}

function AddFound({ countId, branchId, onClose }: { countId: string; branchId: string; onClose: () => void }) {
  const [product, setProduct] = useState<string | null>(null)
  const [bin, setBin] = useState('')
  const [qty, setQty] = useState('')
  const { data: bins = [] } = useQuery({ queryKey: ['bins-branch', branchId], queryFn: async () => (await supabase.from('bins').select('id, code').eq('branch_id', branchId).eq('is_active', true).neq('bin_type', 'in_transit').order('code')).data ?? [] })
  const [q, setQ] = useState('')
  const { data: products = [] } = useQuery({ queryKey: ['found-products', q], enabled: q.length > 1, queryFn: async () => (await supabase.from('products').select('id, sku, name').or(`name.ilike.%${q}%,sku.ilike.%${q}%`).limit(10)).data ?? [] })
  return (
    <Modal open onClose={onClose} title="Add an item found during the count" size="sm" footer={<Button disabled={!product || !bin || qty === ''} onClick={async () => { try { await rpc('record_count', { p_count: countId, p_product: product!, p_bin: bin, p_qty: Number(qty) }); onClose() } catch (e) { toast.error((e as Error).message) } }}>Add</Button>}>
      <div className="space-y-3">
        <Input label="Search product" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="max-h-40 overflow-y-auto text-sm">{products.map((p) => <li key={p.id}><button className={`w-full rounded px-2 py-1 text-left ${product === p.id ? 'bg-primary text-primary-fg' : 'hover:bg-muted'}`} onClick={() => setProduct(p.id)}>{p.sku} – {p.name}</button></li>)}</ul>
        <Select label="Bin" value={bin} onChange={(e) => setBin(e.target.value)} options={bins.map((b) => ({ value: b.id, label: b.code }))} />
        <Input label="Counted quantity" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
      </div>
    </Modal>
  )
}

function CameraModal({ onClose, onCode }: { onClose: () => void; onCode: (c: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  const ctl = useRef<AbortController | null>(null)
  return (
    <Modal open onClose={() => { ctl.current?.abort(); onClose() }} title="Scan barcode" size="sm">
      <video ref={(el) => { (ref as { current: HTMLVideoElement | null }).current = el; if (el && !ctl.current) { ctl.current = new AbortController(); scanWithCamera(el, ctl.current.signal).then(onCode).catch(() => undefined) } }} className="w-full rounded-brand bg-black" muted playsInline />
    </Modal>
  )
}
