import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatAmount, formatMoney, sum, toPesewas } from '@/lib/money'
import { formatDateTime } from '@/lib/format'
import { Button, Card, DataTable, DocumentStatusPill, Modal, PageHeader, PrintDialog, type Column, type PrintDoc } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

const DENOMS = ['200', '100', '50', '20', '10', '5', '2', '1', '0.50', '0.20', '0.10']

/** Till sessions: open with a float, close with a counted amount by denomination, variance and Z-report. */
export function TillsPage() {
  const { branchId, app } = useSession()
  const working = useWorkingBranch()
  const qc = useQueryClient()
  const [closing, setClosing] = useState<Row | null>(null)
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [z, setZ] = useState<PrintDoc | null>(null)
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'till_sessions', select: '*, profiles(full_name)', search: ['doc_no'], branchCol: 'branch_id', branchId, defaultSort: { key: 'opened_at', dir: 'desc' } }), [branchId])
  const { data: branch } = useQuery({ queryKey: ['branch', working], enabled: !!working, queryFn: async () => (await supabase.from('branches').select('*').eq('id', working!).single()).data })
  const counted = sum(DENOMS.map((d) => toPesewas(d) * BigInt(Number(counts[d] || 0))))
  const zDoc = (t: Row): PrintDoc => {
    const zr = (t.z_report ?? {}) as Record<string, unknown>
    const by = (zr.by_method ?? {}) as Record<string, number>
    return {
      title: 'Z-Report', docNo: String(t.doc_no), date: String(t.opened_at).slice(0, 10),
      extraMeta: [{ label: 'Cashier', value: String((t.profiles as Row | null)?.full_name ?? '') }, { label: 'Opened', value: formatDateTime(t.opened_at as string) }, { label: 'Closed', value: formatDateTime(t.closed_at as string) }],
      company: { name: app?.org?.trading_name ?? '', tin: app?.org?.tin }, branch: branch ? { name: branch.name, address: branch.address, phone: branch.phone } : null,
      lines: [
        { description: 'Opening float', amount: String(t.opening_float) },
        ...Object.entries(by).map(([m, v]) => ({ description: `Receipts – ${m.replace('_', ' ')}`, amount: String(v) })),
        { description: `Invoices (${String(zr.invoices ?? 0)})`, amount: String(zr.sales_total ?? 0) },
        { description: 'Discounts given', amount: String(zr.discounts ?? 0) },
        { description: 'Cash refunds', amount: String(zr.refunds_cash ?? 0) },
        { description: 'Expected cash', amount: String(t.expected_cash ?? 0) },
        { description: 'Counted cash', amount: String(t.counted_cash ?? 0) },
      ],
      totals: { grandTotal: String(t.variance ?? 0) },
      footer: 'TOTAL above = variance (counted − expected).',
      signatures: ['Cashier', 'Supervisor'],
    }
  }
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Till', mobile: 'title' },
    { key: 'cashier', header: 'Cashier', cell: (r) => String((r.profiles as Row | null)?.full_name ?? ''), mobile: 'subtitle' },
    { key: 'opened_at', header: 'Opened', cell: (r) => formatDateTime(r.opened_at as string) },
    { key: 'closed_at', header: 'Closed', cell: (r) => formatDateTime(r.closed_at as string) },
    { key: 'opening_float', header: 'Float', align: 'right', cell: (r) => formatMoney(String(r.opening_float)) },
    { key: 'expected_cash', header: 'Expected', align: 'right', cell: (r) => (r.expected_cash !== null ? formatMoney(String(r.expected_cash)) : '') },
    { key: 'counted_cash', header: 'Counted', align: 'right', cell: (r) => (r.counted_cash !== null ? formatMoney(String(r.counted_cash)) : '') },
    { key: 'variance', header: 'Variance', align: 'right', mobile: 'meta', cell: (r) => (r.variance !== null ? <span className={Number(r.variance) !== 0 ? 'font-semibold text-red-700' : ''}>{formatMoney(String(r.variance))}</span> : '') },
    { key: 'status', header: 'Status', cell: (r) => <span className="flex items-center gap-2"><DocumentStatusPill status={r.status as string} />
      {r.status === 'open' ? <Button size="sm" onClick={(e) => { e.stopPropagation(); setCounts({}); setClosing(r) }}>Close</Button> : <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setZ(zDoc(r)) }}>Z-report</Button>}</span> },
  ]
  return (
    <div>
      <PageHeader title="Till sessions" />
      <DataTable<Row> id="tills" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Till sessions" />
      <Modal open={!!closing} onClose={() => setClosing(null)} title={`Close till ${String(closing?.doc_no ?? '')}`}
        footer={<Button onClick={async () => {
          try {
            const t = (await rpc('close_till', { p_id: closing!.id as string, p_denoms: Object.fromEntries(Object.entries(counts).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])) as never })) as unknown as Row
            toast.success(`Till closed. Variance ${formatMoney(String(t.variance))}`)
            setClosing(null)
            await qc.invalidateQueries({ queryKey: ['dt', 'tills'] })
            const { data } = await supabase.from('till_sessions').select('*, profiles(full_name)').eq('id', t.id as string).single()
            if (data) setZ(zDoc(data as unknown as Row))
          } catch (e) { toast.error((e as Error).message) }
        }}>Close till and print Z-report</Button>}>
        <Card title="Count cash by denomination">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {DENOMS.map((d) => (
              <label key={d} className="flex items-center gap-2 text-sm">
                <span className="w-16 text-right">GH₵ {d}</span> ×
                <input className="input h-10 w-20 text-right" inputMode="numeric" value={counts[d] ?? ''} onChange={(e) => setCounts((c) => ({ ...c, [d]: e.target.value.replace(/\D/g, '') }))} />
              </label>
            ))}
          </div>
          <div className="mt-3 text-right text-lg font-semibold">Counted: GH₵ {formatAmount(counted)}</div>
        </Card>
      </Modal>
      {z && <PrintDialog open onClose={() => setZ(null)} doc={z} docType="receipt" branchId={working} />}
    </div>
  )
}
