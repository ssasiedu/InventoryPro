/**
 * Tier pricing from cost (client mirror of compute_tier_price / proposed_price in Postgres).
 *   markup  price = cost × (1 + markup%)
 *   margin  price = cost ÷ (1 − margin%)
 *   add-on  price = cost + amount
 */
import { divRound, parseDecimal, toPesewas, type Pesewas } from './money'

export type PriceMethod = 'markup' | 'margin' | 'addon' | 'manual'
export type RoundingRule = 'none' | 'nearest_0_10' | 'nearest_0_50' | 'nearest_1_00' | 'up_0_10' | 'up_0_50' | 'up_1_00'

/** cost is in GHS with up to 4 dp; returns pesewas. */
export function computeTierPrice(cost: string | number, method: PriceMethod, value: string | number, rounding: RoundingRule = 'none'): Pesewas | null {
  if (method === 'manual') return null
  const cost4 = parseDecimal(String(cost), 4) // 1e-4 GHS units
  const v4 = parseDecimal(String(value), 4)
  let price4: bigint
  if (method === 'markup') price4 = divRound(cost4 * (1_000_000n + v4), 1_000_000n)
  else if (method === 'margin') {
    if (v4 >= 1_000_000n) throw new Error('Margin must be below 100%')
    price4 = divRound(cost4 * 1_000_000n, 1_000_000n - v4)
  } else price4 = cost4 + v4
  return applyRounding4(price4, rounding)
}

/** Applies a rounding rule to an amount in 1e-4 units and returns pesewas. */
function applyRounding4(v4: bigint, rule: RoundingRule): Pesewas {
  const step: Record<RoundingRule, bigint> = {
    none: 100n, nearest_0_10: 1000n, nearest_0_50: 5000n, nearest_1_00: 10000n, up_0_10: 1000n, up_0_50: 5000n, up_1_00: 10000n,
  }
  const s = step[rule]
  let r: bigint
  if (rule.startsWith('up_')) r = ((v4 + s - 1n) / s) * s
  else r = divRound(v4, s) * s
  return r / 100n
}

export function applyRounding(amount: string | number | Pesewas, rule: RoundingRule): Pesewas {
  return applyRounding4(toPesewas(amount) * 100n, rule)
}

/** Adds tax for tax-inclusive tiers, then rounds. rateSum like "0.20". */
export function tierPriceWithTax(cost: string | number, method: PriceMethod, value: string | number, rounding: RoundingRule, taxInclusive: boolean, rateSum: string): Pesewas | null {
  const ex = computeTierPrice(cost, method, value, 'none')
  if (ex === null) return null
  if (!taxInclusive) return applyRounding(ex, rounding)
  const withTax = divRound(ex * (1_000_000n + parseDecimal(rateSum, 6)), 1_000_000n)
  return applyRounding(withTax, rounding)
}

/** Gross margin % on a tax-exclusive price: (price − cost) ÷ price. */
export function marginPct(price: Pesewas, cost: string | number): string {
  if (price === 0n) return '0.00'
  const cost2 = toPesewas(cost)
  const v = divRound((price - cost2) * 10000n, price)
  const neg = v < 0n
  const s = (neg ? -v : v).toString().padStart(3, '0')
  return `${neg ? '-' : ''}${s.slice(0, -2)}.${s.slice(-2)}`
}
