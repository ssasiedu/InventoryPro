import { describe, expect, it } from 'vitest'
import { calcDocument, DEFAULT_GH_GROUPS, DEFAULT_GH_RATES } from '../lib/tax/engine'
import { formatAmount, toPesewas } from '../lib/money'

const on = '2026-03-01'
const byCode = (taxes: { code: string; amount: bigint }[]) => Object.fromEntries(taxes.map((t) => [t.code, formatAmount(t.amount)]))

describe('Ghana tax engine (VAT Act 2025, Act 1151)', () => {
  it('taxable 1,000.00 → NHIL 25.00 + GETFund 25.00 + VAT 150.00 = 1,200.00 (acceptance test 1)', () => {
    const r = calcDocument([{ qty: 10, unitPrice: '100.00', taxClass: 'standard' }], { date: on })
    expect(formatAmount(r.subtotal)).toBe('1,000.00')
    expect(byCode(r.taxes)).toEqual({ NHIL: '25.00', GETFUND: '25.00', VAT: '150.00' })
    expect(formatAmount(r.grandTotal)).toBe('1,200.00')
  })
  it('tax-inclusive 120.00 back-calculates to taxable 100.00 (acceptance test 2)', () => {
    const r = calcDocument([{ qty: 1, unitPrice: '120.00', taxClass: 'standard', priceIncludesTax: true }], { date: on })
    expect(formatAmount(r.taxableTotal)).toBe('100.00')
    expect(byCode(r.taxes)).toEqual({ NHIL: '2.50', GETFUND: '2.50', VAT: '15.00' })
    expect(formatAmount(r.grandTotal)).toBe('120.00')
  })
  it('exempt customers pay no tax (acceptance test 3)', () => {
    const r = calcDocument([{ qty: 2, unitPrice: '100.00', taxClass: 'standard' }], { date: on, exempt: true })
    expect(r.taxes).toEqual([])
    expect(formatAmount(r.grandTotal)).toBe('200.00')
  })
  it('zero-rated lines carry no tax but stay taxable supplies', () => {
    const r = calcDocument([{ qty: 1, unitPrice: '430.00', taxClass: 'zero_rated' }, { qty: 1, unitPrice: '100.00', taxClass: 'standard' }], { date: on })
    expect(formatAmount(r.taxTotal)).toBe('20.00')
    expect(formatAmount(r.grandTotal)).toBe('550.00')
  })
  it('discounts are applied before tax: 3% of 1,000 → 970 taxable, 194 tax, 1,164 total (acceptance test 4)', () => {
    const r = calcDocument([{ qty: 10, unitPrice: '100.00', taxClass: 'standard' }], { date: on, invoiceDiscount: '30.00' })
    expect(formatAmount(r.taxableTotal)).toBe('970.00')
    expect(formatAmount(r.taxTotal)).toBe('194.00')
    expect(formatAmount(r.grandTotal)).toBe('1,164.00')
  })
  it('spreads the invoice discount across lines without losing a pesewa', () => {
    const r = calcDocument(
      [{ qty: 1, unitPrice: '33.33', taxClass: 'standard' }, { qty: 1, unitPrice: '33.33', taxClass: 'standard' }, { qty: 1, unitPrice: '33.34', taxClass: 'exempt' }],
      { date: on, invoiceDiscount: '10.00' },
    )
    expect(formatAmount(r.lines.reduce((a, l) => a + l.discountAlloc, 0n))).toBe('10.00')
    expect(formatAmount(r.taxableTotal)).toBe('90.00')
  })
  it('rounds per invoice by default and per line when configured', () => {
    const lines = [{ qty: 1, unitPrice: '0.10', taxClass: 'standard' as const }, { qty: 1, unitPrice: '0.10', taxClass: 'standard' as const }]
    expect(formatAmount(calcDocument(lines, { date: on }).taxTotal)).toBe('0.05')
    expect(formatAmount(calcDocument(lines, { date: on, rounding: 'line' }).taxTotal)).toBe('0.04')
  })
  it('uses the rates effective on the document date (future rate changes never alter history)', () => {
    const rates = [...DEFAULT_GH_RATES.map((r) => ({ ...r, effectiveTo: '2026-12-31' })), { code: 'VAT', name: 'VAT', rate: '0.16', effectiveFrom: '2027-01-01', sortOrder: 3 }]
    const a = calcDocument([{ qty: 1, unitPrice: '100.00', taxClass: 'standard' }], { date: '2026-06-01', rates, groups: DEFAULT_GH_GROUPS })
    const b = calcDocument([{ qty: 1, unitPrice: '100.00', taxClass: 'standard' }], { date: '2027-02-01', rates, groups: DEFAULT_GH_GROUPS })
    expect(formatAmount(a.taxTotal)).toBe('20.00')
    expect(formatAmount(b.taxTotal)).toBe('16.00')
  })
  it('rejects a discount larger than the subtotal', () => {
    expect(() => calcDocument([{ qty: 1, unitPrice: '10.00', taxClass: 'standard' }], { date: on, invoiceDiscount: '11.00' })).toThrow()
  })
  it('handles large amounts exactly', () => {
    const r = calcDocument([{ qty: '1000', unitPrice: toPesewas('9999999.99'), taxClass: 'standard' }], { date: on })
    expect(formatAmount(r.grandTotal)).toBe('11,999,999,988.00')
  })
})
