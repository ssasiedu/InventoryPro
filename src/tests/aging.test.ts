import { describe, expect, it } from 'vitest'
import { agingSummary, bucketFor, daysBetween } from '../lib/aging'
import { toPesewas } from '../lib/money'

describe('aging buckets', () => {
  it('days between dates', () => expect(daysBetween('2026-01-01', '2026-03-01')).toBe(59))
  it('buckets', () => {
    expect(bucketFor('2026-03-10', '2026-03-01')).toBe('current')
    expect(bucketFor('2026-03-01', '2026-03-01')).toBe('current')
    expect(bucketFor('2026-02-28', '2026-03-01')).toBe('d1_30')
    expect(bucketFor('2026-01-30', '2026-03-01')).toBe('d1_30')
    expect(bucketFor('2026-01-29', '2026-03-01')).toBe('d31_60')
    expect(bucketFor('2025-12-01', '2026-03-01')).toBe('d61_90')
    expect(bucketFor('2025-11-01', '2026-03-01')).toBe('d90_plus')
  })
  it('summary', () => {
    const s = agingSummary(
      [
        { dueDate: '2026-03-05', balance: toPesewas('100') },
        { dueDate: '2026-02-15', balance: toPesewas('200') },
        { dueDate: '2025-10-01', balance: toPesewas('300') },
        { dueDate: '2025-10-01', balance: 0n },
      ],
      '2026-03-01',
    )
    expect(s.current).toBe(10000n)
    expect(s.d1_30).toBe(20000n)
    expect(s.d90_plus).toBe(30000n)
    expect(s.total).toBe(60000n)
  })
})
