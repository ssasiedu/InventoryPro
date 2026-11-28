import { en, type Messages } from './en'

const catalogs: Record<string, Messages> = { en }
let active: Messages = en

export function setLanguage(lang: string): void {
  active = catalogs[lang] ?? en
}

/** t('actions.save') → "Save". Falls back to the key's last segment if missing. */
export function t(key: string): string {
  const v = key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), active)
  return typeof v === 'string' ? v : key.split('.').pop() ?? key
}
