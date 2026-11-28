/**
 * Ghana tax engine (client mirror of calc_document() in Postgres; the database is authoritative).
 * VAT Act, 2025 (Act 1151), effective 1 January 2026: VAT 15%, NHIL 2.5% and GETFund Levy 2.5%, all charged on the
 * same taxable value (no cascading, 20% effective). Rates are date-effective and come from the tax_rates table.
 */
import { divRound, mulQty, mulRate, rateToMicro, sum, toPesewas, type Pesewas } from '../money'

export type TaxClass = 'standard' | 'zero_rated' | 'exempt'

export interface TaxRate {
  code: string
  name: string
  rate: string // "0.15"
  effectiveFrom: string // ISO date
  effectiveTo?: string | null
  sortOrder?: number
}

export type TaxGroups = Record<TaxClass, string[]> // class → tax codes

export const DEFAULT_GH_RATES: TaxRate[] = [
  { code: 'NHIL', name: 'NHIL', rate: '0.025', effectiveFrom: '2026-01-01', sortOrder: 1 },
  { code: 'GETFUND', name: 'GETFund Levy', rate: '0.025', effectiveFrom: '2026-01-01', sortOrder: 2 },
  { code: 'VAT', name: 'VAT', rate: '0.15', effectiveFrom: '2026-01-01', sortOrder: 3 },
]
export const DEFAULT_GH_GROUPS: TaxGroups = { standard: ['VAT', 'NHIL', 'GETFUND'], zero_rated: [], exempt: [] }

export interface DocLineInput {
  qty: string | number
  unitPrice: string | number | Pesewas
  lineDiscount?: string | number | Pesewas
  taxClass: TaxClass
  priceIncludesTax?: boolean
}

export interface DocLineResult {
  gross: Pesewas
  net: Pesewas
  discountAlloc: Pesewas
  taxable: Pesewas
  taxClass: TaxClass
}

export interface TaxLine {
  code: string
  name: string
  rate: string
  taxable: Pesewas
  amount: Pesewas
}

export interface DocTotals {
  lines: DocLineResult[]
  subtotal: Pesewas
  lineDiscountTotal: Pesewas
  invoiceDiscount: Pesewas
  taxableTotal: Pesewas
  taxes: TaxLine[]
  taxTotal: Pesewas
  grandTotal: Pesewas
}

export function effectiveRates(rates: TaxRate[], groups: TaxGroups, taxClass: TaxClass, onDate: string): TaxRate[] {
  const codes = groups[taxClass] ?? []
  return rates
    .filter((r) => codes.includes(r.code) && r.effectiveFrom <= onDate && (!r.effectiveTo || onDate <= r.effectiveTo) && rateToMicro(r.rate) > 0n)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.code.localeCompare(b.code))
}

/** Sum of the rates for a class on a date, as micro-units (1e6 = 100%). */
export function rateSumMicro(rates: TaxRate[], groups: TaxGroups, taxClass: TaxClass, onDate: string): bigint {
  return effectiveRates(rates, groups, taxClass, onDate).reduce((a, r) => a + rateToMicro(r.rate), 0n)
}

/** Tax-inclusive back-calculation: taxable = gross ÷ (1 + Σ rates). */
export function backCalculate(gross: Pesewas, rateSum: bigint): Pesewas {
  return divRound(gross * 1_000_000n, 1_000_000n + rateSum)
}

export interface CalcOptions {
  date: string
  exempt?: boolean
  invoiceDiscount?: string | number | Pesewas
  rounding?: 'invoice' | 'line'
  rates?: TaxRate[]
  groups?: TaxGroups
}

export function calcDocument(lines: DocLineInput[], opts: CalcOptions): DocTotals {
  const rates = opts.rates ?? DEFAULT_GH_RATES
  const groups = opts.groups ?? DEFAULT_GH_GROUPS
  const invoiceDiscount = toPesewas(opts.invoiceDiscount ?? 0)
  if (invoiceDiscount < 0n) throw new Error('Invoice discount cannot be negative')

  // pass 1: ex-tax net per line
  const pass1 = lines.map((l, i) => {
    const unit = toPesewas(l.unitPrice)
    const disc = toPesewas(l.lineDiscount ?? 0)
    const gross = mulQty(unit, l.qty) - disc
    if (gross < 0n) throw new Error(`Line ${i + 1}: discount exceeds the line amount`)
    const net = l.priceIncludesTax ? backCalculate(gross, rateSumMicro(rates, groups, l.taxClass, opts.date)) : gross
    const taxClass: TaxClass = opts.exempt ? 'exempt' : l.taxClass
    return { gross, net, disc, taxClass }
  })
  const subtotal = sum(pass1.map((l) => l.net))
  if (invoiceDiscount > subtotal) throw new Error('Invoice discount exceeds the subtotal')

  // pass 2: spread the invoice discount pro rata; the last line takes the rounding remainder
  let allocated = 0n
  const results: DocLineResult[] = pass1.map((l, i) => {
    let alloc: Pesewas
    if (i === pass1.length - 1) alloc = invoiceDiscount - allocated
    else if (subtotal === 0n) alloc = 0n
    else alloc = divRound(invoiceDiscount * l.net, subtotal)
    allocated += alloc
    return { gross: l.gross, net: l.net, discountAlloc: alloc, taxable: l.net - alloc, taxClass: l.taxClass }
  })

  // taxes: grouped by tax code; rounded once per invoice (default) or per line
  const byCode = new Map<string, TaxLine & { sortOrder: number }>()
  for (const r of results) {
    for (const rate of effectiveRates(rates, groups, r.taxClass, opts.date)) {
      const cur = byCode.get(rate.code) ?? { code: rate.code, name: rate.name, rate: rate.rate, taxable: 0n, amount: 0n, sortOrder: rate.sortOrder ?? 0 }
      cur.taxable += r.taxable
      if (opts.rounding === 'line') cur.amount += mulRate(r.taxable, rate.rate)
      byCode.set(rate.code, cur)
    }
  }
  const taxes: TaxLine[] = [...byCode.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
    .map(({ sortOrder: _s, ...t }) => ({ ...t, amount: opts.rounding === 'line' ? t.amount : mulRate(t.taxable, t.rate) }))

  const taxableTotal = sum(results.map((r) => r.taxable))
  const taxTotal = sum(taxes.map((t) => t.amount))
  return {
    lines: results,
    subtotal,
    lineDiscountTotal: sum(pass1.map((l) => l.disc)),
    invoiceDiscount,
    taxableTotal,
    taxes,
    taxTotal,
    grandTotal: taxableTotal + taxTotal,
  }
}
