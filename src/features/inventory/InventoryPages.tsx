import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, formatDateTime, formatQty } from '@/lib/format'
import { docLink } from '@/lib/docLinks'
import { Badge, Button, Card, DataTable, Input, PageHeader, Select, type Column } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import { useOptions } from '@/features/_framework/lookup'
import { StockCard } from '@/features/products/ProductCard'
import { ProductPicker } from '@/features/_framework/DocEditor'
import type { Row } from '@/features/_framework/types'

/** Stock on hand by bin with on-hand, reserved, available and value (avg cost). */
export function StockOnHandPage() {
  const { branchId } = useSession()
  const cats = useOptions('product_categories', 'name', { order: 'name' })
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'v_stock_on_hand', search: ['sku', 'product_name', 'bin_code'], branchCol: 'branch_id', branchId, base: (q) => q.neq('qty', 0), defaultSort: { key: 'product_name', dir: 'asc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'sku', header: 'SKU', sortable: true },
    { key: 'product_name', header: 'Product', sortable: true, mobile: 'title', cell: (r) => <Link className="hover:underline" to={`/app/products/${r.product_id as string}`}>{r.product_name as string}</Link> },
    { key: 'category_name', header: 'Category', hiddenByDefault: true },
    { key: 'branch_code', header: 'Branch', mobile: 'subtitle' },
    { key: 'warehouse_name', header: 'Warehouse', hiddenByDefault: true },
    { key: 'bin_code', header: 'Bin', cell: (r) => <span>{r.bin_code as string} {!r.is_sellable && <Badge>{String(r.bin_type).replace('_', ' ')}</Badge>}</span> },
    { key: 'qty', header: 'On hand', align: 'right', sortable: true, cell: (r) => formatQty(r.qty as number) },
    { key: 'reserved_qty', header: 'Reserved', align: 'right', cell: (r) => formatQty(r.reserved_qty as number) },
    { key: 'available_qty', header: 'Available', align: 'right', sortable: true, cell: (r) => <b>{formatQty(r.available_qty as number)}</b>, mobile: 'meta' },
    { key: 'avg_cost', header: 'Avg cost', align: 'right', cell: (r) => formatMoney(String(r.avg_cost)), hiddenByDefault: true },
    { key: 'value', header: 'Value', align: 'right', sortable: true, cell: (r) => formatMoney(String(r.value)), exportValue: (r) => String(r.value) },
    { key: 'last_moved_at', header: 'Last movement', cell: (r) => formatDateTime(r.last_moved_at as string), hiddenByDefault: true },
  ]
  return (
    <div>
      <PageHeader title="Stock on hand" subtitle="Available = on hand − reserved (validated transfers, open online orders)." />
      <DataTable<Row> id="stock-on-hand" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Stock on hand"
        filters={[{ key: 'category_id', label: 'Category', type: 'select', options: cats.data ?? [] }, { key: 'bin_type', label: 'Bin type', type: 'select', options: ['storage', 'sales_floor', 'receiving', 'damaged', 'quarantine'].map((b) => ({ value: b, label: b.replace('_', ' ') })) }]} />
    </div>
  )
}

/** Product journal: every movement with a link to its source document; or the running stock card for one product. */
export function ProductJournalPage() {
  const { branchId } = useSession()
  const [product, setProduct] = useState<{ id: string; label: string } | null>(null)
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'stock_ledger', select: '*, products(sku, name), bins!stock_ledger_bin_id_fkey(code)', search: ['doc_no', 'notes'], branchCol: 'branch_id', branchId, defaultSort: { key: 'id', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'moved_at', header: 'Time', sortable: true, cell: (r) => formatDateTime(r.moved_at as string) },
    { key: 'product', header: 'Product', mobile: 'title', cell: (r) => { const p = r.products as Row | null; return `${String(p?.sku ?? '')} – ${String(p?.name ?? '')}` } },
    { key: 'bin', header: 'Bin', cell: (r) => String((r.bins as Row | null)?.code ?? '') },
    { key: 'move', header: 'Movement', cell: (r) => <Badge tone={Number(r.qty_in) > 0 ? 'green' : 'red'}>{String(r.move).replace('_', ' ')}</Badge>, mobile: 'subtitle' },
    { key: 'qty_in', header: 'In', align: 'right', cell: (r) => (Number(r.qty_in) ? formatQty(r.qty_in as number) : '') },
    { key: 'qty_out', header: 'Out', align: 'right', cell: (r) => (Number(r.qty_out) ? formatQty(r.qty_out as number) : ''), mobile: 'meta' },
    { key: 'unit_cost', header: 'Unit cost', align: 'right', cell: (r) => formatMoney(String(r.unit_cost)) },
    { key: 'running_qty', header: 'Bin balance', align: 'right', cell: (r) => formatQty(r.running_qty as number) },
    { key: 'doc_no', header: 'Document', cell: (r) => { const l = docLink(r.doc_type as string, r.doc_id as string); return l ? <Link className="text-primary" to={l} onClick={(e) => e.stopPropagation()}>{String(r.doc_no ?? '')}</Link> : String(r.doc_no ?? '') } },
    { key: 'notes', header: 'Notes', hiddenByDefault: true },
  ]
  return (
    <div className="space-y-4">
      <PageHeader title="Product journal" subtitle="The append-only stock ledger. Pick a product to see its stock card with running balances." />
      <Card><div className="max-w-md"><ProductPicker value={product?.id ?? null} label={product?.label} onPick={(p) => setProduct(p ? { id: p.id, label: `${p.sku} – ${p.name}` } : null)} /></div></Card>
      {product ? <StockCard productId={product.id} /> : (
        <DataTable<Row> id="stock-ledger" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Product journal"
          filters={[{ key: 'move', label: 'Movement', type: 'select', options: ['sale', 'grn', 'transfer_out', 'transfer_in', 'in_transit', 'positive_adj', 'negative_adj', 'return', 'count', 'vendor_return', 'cost_adjust'].map((m) => ({ value: m, label: m.replace('_', ' ') })) },
            { key: 'doc_date__from', label: 'From', type: 'date' }, { key: 'doc_date__to', label: 'To', type: 'date' }]} />
      )}
    </div>
  )
}

/** Serial register: received → in stock → sold, with warranty lookup. */
export function SerialsPage() {
  const { branchId } = useSession()
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'serial_register', select: '*, products(sku, name), customers(display_name), sales_invoices(doc_no)', search: ['serial_no'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'serial_no', header: 'Serial', mobile: 'title', sortable: true, cell: (r) => <span className="font-mono">{r.serial_no as string}{r.duplicate_warning ? <Badge tone="amber" className="ml-1">duplicate</Badge> : null}</span> },
    { key: 'product', header: 'Product', cell: (r) => { const p = r.products as Row | null; return `${String(p?.sku ?? '')} – ${String(p?.name ?? '')}` }, mobile: 'subtitle' },
    { key: 'status', header: 'Status', cell: (r) => <DocumentBadge status={r.status as string} />, mobile: 'meta' },
    { key: 'customer', header: 'Customer', cell: (r) => String((r.customers as Row | null)?.display_name ?? '') },
    { key: 'invoice', header: 'Invoice', cell: (r) => (r.invoice_id ? <Link className="text-primary" to={`/app/sales/invoices/${r.invoice_id as string}`} onClick={(e) => e.stopPropagation()}>{String((r.sales_invoices as Row | null)?.doc_no ?? '')}</Link> : '') },
    { key: 'sold_on', header: 'Sold', cell: (r) => formatDate(r.sold_on as string) },
    { key: 'warranty_until', header: 'Warranty until', cell: (r) => formatDate(r.warranty_until as string) },
  ]
  return (
    <div>
      <PageHeader title="Serial numbers" subtitle="Search a serial number to find the sale and warranty." />
      <DataTable<Row> id="serials" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Serial register" searchPlaceholder="Search serial number"
        filters={[{ key: 'status', label: 'Status', type: 'select', options: ['in_stock', 'sold', 'returned', 'in_transit', 'written_off'].map((s) => ({ value: s, label: s.replace('_', ' ') })) }]} />
    </div>
  )
}

function DocumentBadge({ status }: { status: string }) {
  return <Badge tone={status === 'sold' ? 'teal' : status === 'in_stock' ? 'green' : 'gray'}>{status.replace('_', ' ')}</Badge>
}

/** Warehouses and bins per branch. */
export function LocationsPage() {
  const working = useWorkingBranch()
  const { app, can } = useSession()
  const [tab, setTab] = useState<'bins' | 'warehouses'>('bins')
  const { data: whs = [] } = useQuery({ queryKey: ['wh-branch', working], enabled: !!working, queryFn: async () => (await supabase.from('warehouses').select('id, code, name').eq('branch_id', working!).order('code')).data ?? [] })
  const [f, setF] = useState({ code: '', name: '' })
  return (
    <div className="space-y-4">
      <div className="flex gap-2"><Button variant={tab === 'bins' ? 'primary' : 'outline'} onClick={() => setTab('bins')}>Bins</Button><Button variant={tab === 'warehouses' ? 'primary' : 'outline'} onClick={() => setTab('warehouses')}>Warehouses</Button></div>
      {tab === 'bins' ? (
        <ResourcePage config={{
          key: 'bins', title: 'Bins', singular: 'Bin', from: 'bins', select: '*, warehouses(name)', search: ['code', 'description'], branchCol: 'branch_id', branchField: 'branch_id', editPerm: 'inventory.edit', defaultSort: { key: 'code', dir: 'asc' },
          columns: [
            { key: 'code', header: 'Code', mobile: 'title', sortable: true }, { key: 'description', header: 'Description', mobile: 'subtitle' },
            { key: 'warehouse', header: 'Warehouse', cell: (r) => String((r.warehouses as Row | null)?.name ?? '') },
            { key: 'bin_type', header: 'Type', cell: (r) => <Badge>{String(r.bin_type).replace('_', ' ')}</Badge> },
            { key: 'is_sellable', header: 'Sellable', cell: (r) => (r.is_sellable ? 'Yes' : 'No') }, { key: 'is_active', header: 'Active', cell: (r) => (r.is_active ? 'Yes' : 'No'), mobile: 'meta' },
          ],
          fields: [
            { name: 'warehouse_id', label: 'Warehouse', type: 'select', required: true, options: whs.map((w) => ({ value: w.id, label: `${w.code} – ${w.name}` })) },
            { name: 'code', label: 'Code', type: 'text', required: true }, { name: 'description', label: 'Description', type: 'text' },
            { name: 'bin_type', label: 'Type', type: 'select', required: true, defaultValue: 'storage', options: ['storage', 'sales_floor', 'receiving', 'damaged', 'quarantine'].map((b) => ({ value: b, label: b.replace('_', ' ') })) },
            { name: 'is_sellable', label: 'Stock can be sold from this bin', type: 'checkbox' }, { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
          ],
        }} />
      ) : (
        <Card title="Warehouses in this branch">
          <ul className="mb-4 divide-y divide-border text-sm">{whs.map((w) => <li key={w.id} className="py-2">{w.code} – {w.name}</li>)}</ul>
          {can('inventory.edit') && working && <div className="grid gap-2 sm:grid-cols-3"><Input label="Code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /><Input label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <div className="flex items-end"><Button onClick={async () => { const { error } = await supabase.from('warehouses').insert({ org_id: app!.org!.id, branch_id: working, code: f.code, name: f.name }); if (error) toast.error(friendlyError(error)); else { toast.success('Warehouse added'); setF({ code: '', name: '' }) } }}>Add warehouse</Button></div></div>}
          <Select className="hidden" aria-hidden options={[]} />
        </Card>
      )}
    </div>
  )
}
