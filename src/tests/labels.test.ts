import { describe, expect, it } from 'vitest'
import { code128Svg } from '../lib/labels'

describe('code128Svg', () => {
  it('draws start, data, checksum and stop symbols', () => {
    const svg = code128Svg('ABC-123')
    // start B + 7 chars + checksum + stop = 10 symbols; each has 3 bars except stop (4)
    expect((svg.match(/<rect /g) ?? []).length).toBe(9 * 3 + 4)
    expect(svg).toContain('>ABC-123<')
  })
  it('rejects non-printable characters', () => {
    expect(() => code128Svg('é')).toThrow()
  })
})
