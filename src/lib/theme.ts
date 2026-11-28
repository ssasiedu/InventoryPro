/** Branding: theme colours live in CSS variables, so a Super Admin can rebrand without a rebuild. */
export interface Theme {
  primary: string
  secondary: string
  accent: string
  mode: 'light' | 'dark' | 'system'
  font: string
  radius: string
  density: 'compact' | 'comfortable'
  login_welcome?: string
  login_background?: string | null
}

export const DEFAULT_THEME: Theme = {
  primary: '#0f766e', secondary: '#1e293b', accent: '#f59e0b', mode: 'system', font: 'Inter', radius: '0.5rem', density: 'comfortable',
}

export const FONT_CHOICES = ['Inter', 'Roboto', 'Open Sans', 'Lato', 'Source Sans 3', 'Nunito Sans', 'system-ui']

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

/** WCAG contrast ratio between two colours. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(hexToRgb(a))
  const lb = luminance(hexToRgb(b))
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Picks white or near-black text so the pair meets WCAG AA (4.5:1) where possible. */
export function readableOn(bg: string): string {
  return contrastRatio(bg, '#ffffff') >= contrastRatio(bg, '#0f172a') ? '#ffffff' : '#0f172a'
}

export function themeContrastIssues(t: Theme): string[] {
  const issues: string[] = []
  for (const [name, c] of [['Primary', t.primary], ['Secondary', t.secondary], ['Accent', t.accent]] as const) {
    const ratio = contrastRatio(c, readableOn(c))
    if (ratio < 4.5) issues.push(`${name} colour gives text contrast ${ratio.toFixed(2)}:1 (AA needs 4.5:1)`)
  }
  if (contrastRatio(t.primary, '#ffffff') < 3) issues.push('Primary colour is too light to use for links and focus rings on white (needs 3:1)')
  return issues
}

const rgbVar = (hex: string) => hexToRgb(hex).join(' ')

export function applyTheme(t: Partial<Theme>): void {
  const theme = { ...DEFAULT_THEME, ...t }
  const root = document.documentElement
  root.style.setProperty('--primary', rgbVar(theme.primary))
  root.style.setProperty('--primary-fg', rgbVar(readableOn(theme.primary)))
  root.style.setProperty('--secondary', rgbVar(theme.secondary))
  root.style.setProperty('--secondary-fg', rgbVar(readableOn(theme.secondary)))
  root.style.setProperty('--accent', rgbVar(theme.accent))
  root.style.setProperty('--accent-fg', rgbVar(readableOn(theme.accent)))
  root.style.setProperty('--radius', theme.radius)
  root.style.setProperty('--font', theme.font === 'system-ui' ? 'system-ui' : `'${theme.font}'`)
  root.dataset.density = theme.density
  const dark = theme.mode === 'dark' || (theme.mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  root.classList.toggle('dark', dark)
}
