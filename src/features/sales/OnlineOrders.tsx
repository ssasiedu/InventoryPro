import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { asPosting, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useRealtime } from '@/hooks/useRealtime'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDateTime } from '@/lib/format'
import { Button, Card, DataTable, DefinitionList, DocumentStatusPill, PageHeader, SkeletonRows, type Column } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

export function OnlineOrdersPage() {
  const { branchId } = useSession()
  const qc = useQueryClient()
  useRealtime('online_orders', branchId ? `branch_id=eq.${branchId}` : undefined, () => void qc.invalidateQueries({ queryKey: ['dt', 'online-orders'] }))
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'online_orders', select: '*, customers(display_name)', search: ['doc_no', 'contact_name', 'contact_phone'], branchCol: 'branch_id', branchId, defaultSort: { key: 'created_at', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Order', mobile: 'title' },
    { key: 'created_at', header: 'Placed', cell: (r) => formatDateTime(r.created_at as string) },
    { key: 'customer', header: 'Customer', cell: (r) => ((r.customers as Row | null)?.display_name as string) ?? '', mobile: 'subtitle' },
    { key: 'fulfilment', header: 'Fulfilment' },
    { key: 'pay_method', header: 'Payment', cell: (r) => (r.pay_method === 'online' ? `Online (paid ${formatMoney(String(r.paid_amount))})` : 'On delivery / pickup') },
    { key: 'grand_total', header: 'Total', align: 'right', cell: (r) => formatMoney(String(r.grand_total)), mobile: 'meta' },
    { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
  ]
  return (
    <div>
      <PageHeader title="Online orders" subtitle="New → Accepted → Picking → Ready / Out for delivery → Completed (invoiced)" />
      <DataTable<Row> id="online-orders" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Online orders" rowLink={(r) => `/app/sales/online-orders/${r.id as string}`}
        filters={[{ key: 'status', label: 'Status', type: 'select', options: ['new', 'accepted', 'picking', 'ready', 'out_for_delivery', 'completed', 'cancelled'].map((s) => ({ value: s, label: s.replace(/_/g, ' ') })) }]} />
    </div>
  )
}

const NEXT: Record<string, { to: string; label: string }[]> = {
  new: [{ to: 'accepted', label: 'Accept (reserve stock)' }],
  accepted: [{ to: 'picking', label: 'Start picking' }],
  picking: [{ to: 'ready', label: 'Ready for pickup' }, { to: 'out_for_delivery', label: 'Out for delivery' }],
  ready: [{ to: 'out_for_delivery', label: 'Out for delivery' }],
}

export function OnlineOrderDetail() {
  const { id } = useParams()
  const { can } = useSession()
  const qc = useQueryClient()
  const { data: o, refetch } = useQuery({
    queryKey: ['online-order', id],
    queryFn: async () => (await supabase.from('online_orders').select('*, customers(display_name, phone), online_order_lines(*, products(sku, name))').eq('id', id!).single()).data,
  })
  if (!o) return <SkeletonRows />
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      const r = asPosting(await fn())
      toast.success(r?.doc_no ? `${msg} ${r.doc_no}` : msg)
      await refetch()
      await qc.invalidateQueries({ queryKey: ['dt', 'online-orders'] })
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <div className="space-y-4">
      <PageHeader title={`Online order ${o.doc_no}`} crumbs={[{ label: 'Online orders', to: '/app/sales/online-orders' }, { label: o.doc_no ?? '' }]} status={<DocumentStatusPill status={o.status} />}
        actions={can('sales.online_orders') && <>
          {(NEXT[o.status] ?? []).map((n) => <Button key={n.to} variant="outline" onClick={() => act(() => rpc('online_order_set_status', { p_id: o.id, p_status: n.to as never }), `Order ${n.label.toLowerCase()}`)}>{n.label}</Button>)}
          {['picking', 'ready', 'out_for_delivery'].includes(o.status) && <Button onClick={() => act(() => rpc('convert_online_order', { p_id: o.id }), 'Invoiced')}>Complete & invoice</Button>}
          {!['completed', 'cancelled'].includes(o.status) && <Button variant="danger" onClick={() => { const r = window.prompt('Reason for cancelling'); if (r) void act(() => rpc('online_order_set_status', { p_id: o.id, p_status: 'cancelled', p_note: r }), 'Order cancelled') }}>Cancel</Button>}
        </>} />
      <Card>
        <DefinitionList columns={4} items={[
          { label: 'Customer', value: (o.customers as Row | null)?.display_name as string },
          { label: 'Contact', value: `${o.contact_name ?? ''} ${o.contact_phone ?? ''}` },
          { label: 'Fulfilment', value: o.fulfilment === 'delivery' ? `Delivery – ${o.delivery_address ?? ''}` : 'Pickup at branch' },
          { label: 'Payment', value: o.pay_method === 'online' ? `Online · paid ${formatMoney(String(o.paid_amount))}` : 'On delivery / pickup' },
        ]} />
      </Card>
      <Card title="Items" bodyClassName="p-0">
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Price</th><th className="px-3 py-2 text-right">Reserved</th></tr></thead>
          <tbody>{((o.online_order_lines as Row[]) ?? []).map((l) => { const p = l.products as Row; return <tr key={l.id as string} className="border-t border-border"><td className="px-3 py-2">{String(p?.sku)} – {String(p?.name)}</td><td className="num px-3">{String(l.qty)}</td><td className="num px-3">{formatMoney(String(l.unit_price))}</td><td className="num px-3">{String(l.reserved_qty)}</td></tr> })}</tbody></table>
        <div className="border-t border-border p-3 text-right text-sm">Subtotal {formatMoney(String(o.subtotal))} · Tax {formatMoney(String(o.tax_total))} · Delivery {formatMoney(String(o.delivery_charge))} · <b>Total {formatMoney(String(o.grand_total))}</b></div>
      </Card>
      <Card title="Status history">
        <ol className="space-y-1 text-sm">{((o.status_history as Row[]) ?? []).map((h, i) => <li key={i}><DocumentStatusPill status={h.status as string} /> {formatDateTime(h.at as string)} {h.note ? `– ${String(h.note)}` : ''}</li>)}</ol>
      </Card>
    </div>
  )
}
