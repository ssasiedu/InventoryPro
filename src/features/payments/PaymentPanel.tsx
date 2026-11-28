import { Plus, Trash2 } from 'lucide-react'
import { formatAmount, maxP, sum, toPesewas, type Pesewas } from '@/lib/money'
import { Button, Select } from '@/components/ui'

export interface PaymentRow {
  method: 'cash' | 'momo' | 'card' | 'bank_transfer'
  amount: string
  tendered?: string
  reference?: string
}

export const METHOD_LABELS: Record<PaymentRow['method'], string> = { cash: 'Cash', momo: 'MoMo (manual reference)', card: 'Card', bank_transfer: 'Bank transfer' }

export function paymentTotals(rows: PaymentRow[], due: Pesewas) {
  const amounts = rows.map((r) => { try { return toPesewas(r.amount || '0') } catch { return 0n } })
  const paid = sum(amounts)
  const cashTendered = sum(rows.map((r, i) => (r.method === 'cash' ? (r.tendered ? toPesewas(r.tendered) : amounts[i]) : 0n)))
  const cashAmount = sum(rows.map((r, i) => (r.method === 'cash' ? amounts[i] : 0n)))
  const change = maxP(cashTendered - cashAmount, 0n) + maxP(paid - due, 0n)
  return { paid, change, balance: maxP(due - paid, 0n) }
}

/** Split payments by method with amount tendered and change due. */
export function PaymentPanel({ rows, setRows, due, disabled, onMomo }: { rows: PaymentRow[]; setRows: (r: PaymentRow[]) => void; due: Pesewas; disabled?: boolean; onMomo?: () => void }) {
  const t = paymentTotals(rows, due)
  const set = (i: number, patch: Partial<PaymentRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-12 items-end gap-2">
          <Select className="col-span-4" aria-label="Method" value={r.method} disabled={disabled} onChange={(e) => set(i, { method: e.target.value as PaymentRow['method'] })}
            options={Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label }))} />
          <input aria-label="Amount" className="input col-span-3 text-right tabular-nums" inputMode="decimal" placeholder="Amount" disabled={disabled} value={r.amount} onChange={(e) => set(i, { amount: e.target.value })} />
          {r.method === 'cash' ? (
            <input aria-label="Tendered" className="input col-span-3 text-right tabular-nums" inputMode="decimal" placeholder="Tendered" disabled={disabled} value={r.tendered ?? ''} onChange={(e) => set(i, { tendered: e.target.value })} />
          ) : (
            <input aria-label="Reference" className="input col-span-3" placeholder="Reference" disabled={disabled} value={r.reference ?? ''} onChange={(e) => set(i, { reference: e.target.value })} />
          )}
          <Button className="col-span-2" variant="ghost" aria-label="Remove payment" disabled={disabled || rows.length === 1} icon={<Trash2 className="h-4 w-4" />} onClick={() => setRows(rows.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={disabled} icon={<Plus className="h-4 w-4" />} onClick={() => setRows([...rows, { method: 'cash', amount: formatAmount(t.balance).replace(/,/g, '') }])}>Split payment</Button>
        {onMomo && <Button size="sm" variant="accent" disabled={disabled} onClick={onMomo}>MoMo prompt (Hubtel)</Button>}
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setRows([{ method: 'cash', amount: formatAmount(due).replace(/,/g, '') }])}>Exact cash</Button>
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-brand bg-muted p-3 text-sm">
        <div><dt className="text-xs text-fg-muted">Paying</dt><dd className="font-semibold tabular-nums">GH₵ {formatAmount(t.paid)}</dd></div>
        <div><dt className="text-xs text-fg-muted">Change due</dt><dd className="text-lg font-bold tabular-nums text-green-800">GH₵ {formatAmount(t.change)}</dd></div>
        <div><dt className="text-xs text-fg-muted">Left on account</dt><dd className="font-semibold tabular-nums">GH₵ {formatAmount(t.balance)}</dd></div>
      </dl>
    </div>
  )
}
