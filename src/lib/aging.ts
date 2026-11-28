/** Receivable/payable aging buckets: Current, 1–30, 31–60, 61–90, 90+ days past due. */
import type { Pesewas } from './money'

export type AgingBucket = 'current' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90_plus'
export const AGING_LABELS: Record<AgingBucket, string> = {
  current: 'Current', d1_30: '1–30', d31_60: '31–60', d61_90: '61–90', d90_plus: '90+',
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10))
  const b = Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10))
  return Math.round((b - a) / 86_400_000)
}

export function bucketFor(dueDateIso: string, asOfIso: string): AgingBucket {
  const overdue = daysBetween(dueDateIso, asOfIso)
  if (overdue <= 0) return 'current'
  if (overdue <= 30) return 'd1_30'
  if (overdue <= 60) return 'd31_60'
  if (overdue <= 90) return 'd61_90'
  return 'd90_plus'
}

export function agingSummary(items: { dueDate: string; balance: Pesewas }[], asOfIso: string): Record<AgingBucket, Pesewas> & { total: Pesewas } {
  const out = { current: 0n, d1_30: 0n, d31_60: 0n, d61_90: 0n, d90_plus: 0n, total: 0n }
  for (const it of items) {
    if (it.balance <= 0n) continue
    out[bucketFor(it.dueDate, asOfIso)] += it.balance
    out.total += it.balance
  }
  return out
}
