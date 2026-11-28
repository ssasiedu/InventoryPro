import { describe, expect, it } from 'vitest'
import { discountLimitPct, validateDiscount, type DiscountContext } from '../lib/discount'
import { toPesewas } from '../lib/money'

const cashier: DiscountContext = { unlimited: false, cashierRight: true, lineRight: false, customerIsWalkIn: true, customerTierCode: 'GENERAL', cashierLimitPct: 3, userMaxPct: 0 }

describe('cashier discount rule (acceptance test 4)', () => {
  it('walk-in customer: 3% limit', () => expect(discountLimitPct(cashier)).toBe('3'))
  it('30.00 on 1,000.00 is allowed', () => expect(validateDiscount(toPesewas('1000'), toPesewas('30'), '3', true).ok).toBe(true))
  it('35.00 (3.5%) needs a manager override', () => {
    const r = validateDiscount(toPesewas('1000'), toPesewas('35'), '3', true)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.requiresOverride).toBe(true)
      expect(r.pct).toBe('3.50')
    }
  })
  it('Dealer-tier customer: the cashier discount control is disabled', () => {
    const limit = discountLimitPct({ ...cashier, customerIsWalkIn: false, customerTierCode: 'DEALER' })
    expect(limit).toBe('0')
    const r = validateDiscount(toPesewas('1000'), toPesewas('1'), limit, false)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.requiresOverride).toBe(false)
  })
  it('General-tier (non walk-in) customers also qualify', () => expect(discountLimitPct({ ...cashier, customerIsWalkIn: false })).toBe('3'))
  it('a sales rep limit applies to any tier', () => expect(discountLimitPct({ ...cashier, cashierRight: false, customerTierCode: 'DEALER', userMaxPct: '7.5' })).toBe('7.5'))
  it('the cashier limit is configurable', () => expect(discountLimitPct({ ...cashier, cashierLimitPct: 5 })).toBe('5'))
})
