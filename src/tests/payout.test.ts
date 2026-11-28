import { describe, expect, it } from 'vitest'
import { computePayout } from '../lib/payout'
import { toPesewas } from '../lib/money'

describe('driver payouts (acceptance test 13)', () => {
  it('3 verified jobs at 50.00 → 150.00; unverified excluded', () => {
    const fifty = toPesewas('50')
    const r = computePayout([
      { driverId: 'd1', kind: 'earning', amount: fifty, jobVerified: true },
      { driverId: 'd1', kind: 'earning', amount: fifty, jobVerified: true },
      { driverId: 'd1', kind: 'earning', amount: fifty, jobVerified: true },
      { driverId: 'd1', kind: 'earning', amount: fifty, jobVerified: false },
    ])
    expect(r).toEqual([{ driverId: 'd1', jobs: 3, gross: 15000n, deductions: 0n, net: 15000n }])
  })
  it('advances and penalties are deducted, capped at gross', () => {
    const r = computePayout([
      { driverId: 'd2', kind: 'earning', amount: toPesewas('100'), jobVerified: true },
      { driverId: 'd2', kind: 'advance', amount: toPesewas('-30') },
      { driverId: 'd3', kind: 'earning', amount: toPesewas('40'), jobVerified: true },
      { driverId: 'd3', kind: 'penalty', amount: toPesewas('-60') },
    ])
    expect(r.find((x) => x.driverId === 'd2')?.net).toBe(7000n)
    expect(r.find((x) => x.driverId === 'd3')?.net).toBe(0n)
  })
})
