/** Driver month-end payout (client mirror of run_driver_payout). Only verified jobs count; deductions are capped at gross. */
import { sum, type Pesewas } from './money'

export interface EarningLine {
  driverId: string
  kind: 'earning' | 'advance' | 'penalty' | 'adjustment'
  amount: Pesewas // earnings positive, deductions negative
  jobVerified?: boolean
}

export interface PayoutLine {
  driverId: string
  jobs: number
  gross: Pesewas
  deductions: Pesewas
  net: Pesewas
}

export function computePayout(lines: EarningLine[]): PayoutLine[] {
  const byDriver = new Map<string, EarningLine[]>()
  for (const l of lines) {
    if (l.kind === 'earning' && !l.jobVerified) continue
    byDriver.set(l.driverId, [...(byDriver.get(l.driverId) ?? []), l])
  }
  return [...byDriver.entries()].map(([driverId, ls]) => {
    const gross = sum(ls.filter((l) => l.amount > 0n).map((l) => l.amount))
    const rawDed = -sum(ls.filter((l) => l.amount < 0n).map((l) => l.amount))
    const deductions = rawDed > gross ? gross : rawDed
    return { driverId, jobs: ls.filter((l) => l.kind === 'earning').length, gross, deductions, net: gross - deductions }
  })
}
