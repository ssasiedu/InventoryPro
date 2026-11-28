/** Date and number formatting for Ghana (Africa/Accra, DD/MM/YYYY by default; both configurable). */
export interface LocaleSettings {
  timezone: string
  dateFormat: string // DD/MM/YYYY | MM/DD/YYYY | YYYY-MM-DD
  currencySymbol: string
}

export const DEFAULT_LOCALE: LocaleSettings = { timezone: 'Africa/Accra', dateFormat: 'DD/MM/YYYY', currencySymbol: 'GH₵' }
let current: LocaleSettings = { ...DEFAULT_LOCALE }

export function setLocaleSettings(s: Partial<LocaleSettings>): void {
  current = { ...current, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v)) }
}
export function getLocaleSettings(): LocaleSettings {
  return current
}

function parts(d: Date, tz: string) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d)
    .reduce<Record<string, string>>((acc, x) => ({ ...acc, [x.type]: x.value }), {})
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute }
}

function toDate(v: string | Date): Date {
  if (v instanceof Date) return v
  // plain ISO dates are calendar dates, not instants
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : new Date(v)
}

export function formatDate(v: string | Date | null | undefined, s: LocaleSettings = current): string {
  if (!v) return ''
  const { y, m, d } = parts(toDate(v), s.timezone)
  return s.dateFormat.replace('DD', d).replace('MM', m).replace('YYYY', y)
}

export function formatDateTime(v: string | Date | null | undefined, s: LocaleSettings = current): string {
  if (!v) return ''
  const { h, min } = parts(toDate(v), s.timezone)
  return `${formatDate(v, s)} ${h}:${min}`
}

/** Today in the company timezone, as yyyy-mm-dd. */
export function todayIso(s: LocaleSettings = current): string {
  const { y, m, d } = parts(new Date(), s.timezone)
  return `${y}-${m}-${d}`
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function startOfMonthIso(iso: string): string {
  return `${iso.slice(0, 8)}01`
}

/** Quantity with up to 3 dp, trailing zeros removed. */
export function formatQty(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return ''
  const n = typeof v === 'number' ? v : Number(v)
  return n.toLocaleString('en-GB', { maximumFractionDigits: 3 })
}

export function titleCase(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}
