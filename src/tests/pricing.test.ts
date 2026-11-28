import { describe, expect, it } from 'vitest'
import { applyRounding, computeTierPrice, marginPct, tierPriceWithTax } from '../lib/pricing'
import { formatAmount } from '../lib/money'

const f = (p: bigint | null) => (p === null ? null : formatAmount(p))

describe('tier pricing from cost (acceptance test 6)', () => {
  it('Dealer markup 15% on 100.00 → 115.00', () => expect(f(computeTierPrice('100', 'markup', 15))).toBe('115.00'))
  it('Platinum margin 20% on 100.00 → 125.00', () => expect(f(computeTierPrice('100', 'margin', 20))).toBe('125.00'))
  it('fixed add-on', () => expect(f(computeTierPrice('100', 'addon', '7.50'))).toBe('107.50'))
  it('manual tiers have no computed price', () => expect(computeTierPrice('100', 'manual', 0)).toBeNull())
  it('rounding rules', () => {
    expect(f(applyRounding('115.23', 'nearest_0_50'))).toBe('115.00')
    expect(f(applyRounding('115.26', 'nearest_0_50'))).toBe('115.50')
    expect(f(applyRounding('115.01', 'up_1_00'))).toBe('116.00')
    expect(f(applyRounding('115.04', 'nearest_0_10'))).toBe('115.00')
    expect(f(applyRounding('115.05', 'nearest_0_10'))).toBe('115.10')
    expect(f(applyRounding('115.00', 'up_0_50'))).toBe('115.00')
    expect(f(computeTierPrice('92', 'markup', 6, 'nearest_0_10'))).toBe('97.50')
  })
  it('tax-inclusive tier adds 20% before rounding', () => {
    expect(f(tierPriceWithTax('100', 'markup', 0, 'none', true, '0.20'))).toBe('120.00')
    expect(f(tierPriceWithTax('83.33', 'markup', 0, 'nearest_1_00', true, '0.20'))).toBe('100.00')
  })
  it('margin percent on a price', () => expect(marginPct(12500n, '100')).toBe('20.00'))
  it('margin must stay below 100%', () => expect(() => computeTierPrice('100', 'margin', 100)).toThrow())
})
