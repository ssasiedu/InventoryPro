/** Credit control (client mirror of check_credit; the database enforces it when posting). */
import type { Pesewas } from './money'

export type CreditMode = 'block' | 'warn'

export interface CreditInput {
  limit: Pesewas
  balance: Pesewas
  pending: Pesewas
  newAmount: Pesewas
  mode: CreditMode
  isWalkIn?: boolean
  maxOverdueDays?: number
  blockWhenOverdueDays?: number | null
}

export interface CreditResult {
  available: Pesewas
  used: Pesewas
  exceeds: boolean
  action: 'ok' | 'block' | 'approval'
  reason?: string
}

export function checkCredit(i: CreditInput): CreditResult {
  const used = i.balance + i.pending
  const available = i.limit - used
  if (i.newAmount <= 0n) return { available, used, exceeds: false, action: 'ok' }
  if (i.isWalkIn) return { available, used, exceeds: true, action: 'block', reason: 'Walk-in customers cannot buy on credit' }
  if (i.blockWhenOverdueDays != null && (i.maxOverdueDays ?? 0) > i.blockWhenOverdueDays) {
    return { available, used, exceeds: true, action: 'block', reason: `Invoices overdue by ${i.maxOverdueDays} days` }
  }
  const exceeds = used + i.newAmount > i.limit
  if (!exceeds) return { available, used, exceeds, action: 'ok' }
  return { available, used, exceeds, action: i.mode === 'block' ? 'block' : 'approval', reason: 'Credit limit exceeded' }
}

/** Due date from payment terms (days). Dates are ISO yyyy-mm-dd. */
export function dueDate(docDate: string, termDays: number): string {
  const d = new Date(`${docDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + termDays)
  return d.toISOString().slice(0, 10)
}
