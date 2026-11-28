/**
 * Discount rules (client mirror of discount_limit_pct / validate_discount; the database enforces them on posting).
 * A user whose only discount right is the cashier group may give an invoice discount only to the Walk-in Customer
 * or a General-tier customer, up to cashier_discount_pct (default 3%) of the subtotal before tax.
 */
import { divRound, parseDecimal, type Pesewas } from './money'

export interface DiscountContext {
  unlimited: boolean
  cashierRight: boolean
  lineRight: boolean
  customerIsWalkIn: boolean
  customerTierCode: string
  cashierLimitPct: string | number // "3"
  userMaxPct: string | number // profile max_discount_pct
}

export function discountLimitPct(ctx: DiscountContext): string {
  if (ctx.unlimited) return '100'
  const cashier = ctx.cashierRight && (ctx.customerIsWalkIn || ctx.customerTierCode === 'GENERAL') ? parseDecimal(String(ctx.cashierLimitPct), 4) : 0n
  const user = parseDecimal(String(ctx.userMaxPct), 4)
  const v = cashier > user ? cashier : user
  const s = v.toString().padStart(5, '0')
  return `${s.slice(0, -4)}.${s.slice(-4)}`.replace(/\.?0+$/, '') || '0'
}

export type DiscountCheck =
  | { ok: true; pct: string; allowed: Pesewas }
  | { ok: false; pct: string; allowed: Pesewas; requiresOverride: boolean; message: string }

/** base = subtotal before any discount (ex-tax). */
export function validateDiscount(base: Pesewas, discount: Pesewas, limitPct: string, hasAnyRight: boolean): DiscountCheck {
  const allowed = divRound(base * parseDecimal(limitPct, 4), 1_000_000n)
  const pct = base === 0n ? '0.00' : formatPct(divRound(discount * 10000n, base))
  if (discount <= allowed) return { ok: true, pct, allowed }
  const limitZero = parseDecimal(limitPct, 4) === 0n
  return {
    ok: false,
    pct,
    allowed,
    requiresOverride: !limitZero || hasAnyRight,
    message: limitZero ? 'You are not allowed to give a discount to this customer' : `Discount ${pct}% exceeds your limit of ${limitPct}%; a manager override is required`,
  }
}

function formatPct(v100: bigint): string {
  const s = v100.toString().padStart(3, '0')
  return `${s.slice(0, -2)}.${s.slice(-2)}`
}
