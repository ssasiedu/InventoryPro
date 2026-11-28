/**
 * Exact money arithmetic in integer pesewas (bigint). No floating point is used for money anywhere in the UI.
 * Rounding is "half away from zero", the same as Postgres round(numeric).
 */
export type Pesewas = bigint

const TEN = 10n

/** Parses "1,200.50", "1200.5", 1200.5 or a bigint of pesewas into pesewas. Throws on invalid input. */
export function toPesewas(value: string | number | bigint | null | undefined): Pesewas {
  if (value === null || value === undefined || value === '') return 0n
  if (typeof value === 'bigint') return value
  return parseDecimal(typeof value === 'number' ? numberToPlainString(value) : value, 2)
}

/** Parses a decimal string into a bigint scaled by 10^scale, rounding half away from zero. */
export function parseDecimal(input: string, scale: number): bigint {
  const s = input.replace(/[,\s]/g, '').replace(/^GH₵|^GHS/i, '')
  if (!/^[-+]?\d*(\.\d*)?$/.test(s) || s === '' || s === '.' || s === '-' || s === '+') {
    throw new Error(`Invalid amount: "${input}"`)
  }
  const negative = s.startsWith('-')
  const [intPart = '0', fracPart = ''] = s.replace(/^[-+]/, '').split('.')
  const keep = fracPart.slice(0, scale).padEnd(scale, '0')
  const next = fracPart.charAt(scale)
  let v = BigInt(intPart || '0') * TEN ** BigInt(scale) + BigInt(keep || '0')
  if (next !== '' && Number(next) >= 5) v += 1n
  return negative ? -v : v
}

function numberToPlainString(n: number): string {
  if (!Number.isFinite(n)) throw new Error('Invalid amount')
  // toFixed(6) avoids exponent notation and float noise beyond 6 dp (we never need more)
  return n.toFixed(6)
}

/** Divides a by b, rounding half away from zero. */
export function divRound(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new Error('Division by zero')
  const negative = a < 0n !== b < 0n
  const absA = a < 0n ? -a : a
  const absB = b < 0n ? -b : b
  const q = absA / absB
  const r = absA % absB
  const rounded = r * 2n >= absB ? q + 1n : q
  return negative ? -rounded : rounded
}

/** Rate as a decimal string or number ("0.15" = 15%) scaled to 1e6 for exact multiplication. */
export function rateToMicro(rate: string | number): bigint {
  return parseDecimal(typeof rate === 'number' ? numberToPlainString(rate) : rate, 6)
}

/** amount × rate, rounded to the pesewa. */
export function mulRate(amount: Pesewas, rate: string | number): Pesewas {
  return divRound(amount * rateToMicro(rate), 1_000_000n)
}

/** unit price × quantity (quantity up to 3 dp), rounded to the pesewa. */
export function mulQty(unit: Pesewas, qty: string | number): Pesewas {
  const q = parseDecimal(typeof qty === 'number' ? numberToPlainString(qty) : qty, 3)
  return divRound(unit * q, 1000n)
}

export function sum(values: Pesewas[]): Pesewas {
  return values.reduce((a, b) => a + b, 0n)
}

export function minP(a: Pesewas, b: Pesewas): Pesewas {
  return a < b ? a : b
}
export function maxP(a: Pesewas, b: Pesewas): Pesewas {
  return a > b ? a : b
}

/** "1200.50" (plain, for inputs and API payloads). */
export function toDecimalString(p: Pesewas): string {
  const negative = p < 0n
  const abs = negative ? -p : p
  const whole = abs / 100n
  const frac = (abs % 100n).toString().padStart(2, '0')
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`
}

/** "1,200.50" */
export function formatAmount(p: Pesewas): string {
  const [whole, frac] = toDecimalString(p).replace('-', '').split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${p < 0n ? '-' : ''}${grouped}.${frac}`
}

/** "GH₵ 1,200.00" */
export function formatMoney(value: Pesewas | string | number | null | undefined, symbol = 'GH₵'): string {
  if (value === null || value === undefined || value === '') return '—'
  const p = toPesewas(value)
  return `${symbol} ${formatAmount(p)}`
}

/** Percentage of a base, e.g. pct(30.00, 1000.00) = "3.00". */
export function percentOf(part: Pesewas, base: Pesewas, dp = 2): string {
  if (base === 0n) return '0'
  const scaled = divRound(part * 100n * TEN ** BigInt(dp), base)
  const s = scaled.toString().padStart(dp + 1, '0')
  return `${s.slice(0, -dp)}.${s.slice(-dp)}`
}
