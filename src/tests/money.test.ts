import { describe, expect, it } from 'vitest'
import { divRound, formatAmount, formatMoney, mulQty, mulRate, percentOf, toDecimalString, toPesewas } from '../lib/money'

describe('money (integer pesewas)', () => {
  it('parses amounts without floating point error', () => {
    expect(toPesewas('1,200.50')).toBe(120050n)
    expect(toPesewas(0.1 + 0.2)).toBe(30n)
    expect(toPesewas('-12.345')).toBe(-1235n)
    expect(toPesewas('GH₵ 99.995')).toBe(10000n)
  })
  it('rounds half away from zero like Postgres', () => {
    expect(divRound(5n, 2n)).toBe(3n)
    expect(divRound(-5n, 2n)).toBe(-3n)
    expect(mulRate(toPesewas('24.125'), '1')).toBe(2413n)
    expect(mulRate(toPesewas('965.00'), '0.025')).toBe(2413n)
  })
  it('multiplies by quantities with 3 dp', () => {
    expect(mulQty(toPesewas('12.50'), '2.5')).toBe(3125n)
    expect(mulQty(toPesewas('0.33'), '3')).toBe(99n)
  })
  it('formats', () => {
    expect(formatAmount(120000n)).toBe('1,200.00')
    expect(formatMoney('1164')).toBe('GH₵ 1,164.00')
    expect(toDecimalString(-5n)).toBe('-0.05')
    expect(percentOf(3000n, 100000n)).toBe('3.00')
  })
  it('rejects garbage', () => {
    expect(() => toPesewas('12a')).toThrow()
  })
})
