import { describe, expect, it } from 'vitest'
import { renderTemplate, smsSegments } from '../lib/sms'
import { displayGhPhone, normalizeGhPhone } from '../lib/phone'

describe('SMS helpers', () => {
  it('counts GSM-7 segments', () => {
    expect(smsSegments('Hello').segments).toBe(1)
    expect(smsSegments('a'.repeat(160)).segments).toBe(1)
    expect(smsSegments('a'.repeat(161)).segments).toBe(2)
    expect(smsSegments('€'.repeat(80)).length).toBe(160)
  })
  it('switches to UCS-2 for other characters', () => {
    const s = smsSegments('Ɛ' + 'a'.repeat(70))
    expect(s.encoding).toBe('UCS-2')
    expect(s.segments).toBe(2)
  })
  it('renders templates', () => expect(renderTemplate('Dear {{customer}}, GHS {{amount}} {{x}}', { customer: 'Ama', amount: '1,200.00' })).toBe('Dear Ama, GHS 1,200.00 '))
  it('normalises Ghana numbers', () => {
    expect(normalizeGhPhone('024 412 3456')).toBe('233244123456')
    expect(normalizeGhPhone('+233 24 412 3456')).toBe('233244123456')
    expect(normalizeGhPhone('00233244123456')).toBe('233244123456')
    expect(normalizeGhPhone('244123456')).toBe('233244123456')
    expect(normalizeGhPhone('12345')).toBeNull()
    expect(displayGhPhone('233244123456')).toBe('024 412 3456')
  })
})
