import { describe, expect, it } from 'vitest'
import { checkCredit, dueDate } from '../lib/credit'
import { toPesewas } from '../lib/money'

const base = { limit: toPesewas('5000'), balance: toPesewas('4500'), pending: 0n, newAmount: toPesewas('1000') }

describe('credit control (acceptance test 5)', () => {
  it('block mode blocks the invoice', () => expect(checkCredit({ ...base, mode: 'block' }).action).toBe('block'))
  it('warn mode routes to approval', () => expect(checkCredit({ ...base, mode: 'warn' }).action).toBe('approval'))
  it('within the limit is fine', () => expect(checkCredit({ ...base, newAmount: toPesewas('500'), mode: 'block' }).action).toBe('ok'))
  it('pending orders count towards the limit', () => expect(checkCredit({ ...base, newAmount: toPesewas('400'), pending: toPesewas('200'), mode: 'block' }).exceeds).toBe(true))
  it('walk-ins never get credit', () => expect(checkCredit({ ...base, balance: 0n, mode: 'warn', isWalkIn: true }).action).toBe('block'))
  it('overdue invoices can block new credit', () =>
    expect(checkCredit({ ...base, balance: 0n, mode: 'warn', maxOverdueDays: 45, blockWhenOverdueDays: 30 }).action).toBe('block'))
  it('available credit', () => expect(checkCredit({ ...base, newAmount: 0n, mode: 'block' }).available).toBe(toPesewas('500')))
  it('due dates from payment terms', () => {
    expect(dueDate('2026-01-31', 30)).toBe('2026-03-02')
    expect(dueDate('2026-03-01', 0)).toBe('2026-03-01')
  })
})
