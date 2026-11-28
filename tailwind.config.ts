import type { Config } from 'tailwindcss'

// Brand colours come from CSS variables (set at runtime from Settings → Branding), so a rebrand needs no rebuild.
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: v('primary'), fg: v('primary-fg') },
        secondary: { DEFAULT: v('secondary'), fg: v('secondary-fg') },
        accent: { DEFAULT: v('accent'), fg: v('accent-fg') },
        surface: v('surface'),
        muted: v('muted'),
        border: v('border'),
        fg: v('fg'),
        'fg-muted': v('fg-muted'),
      },
      borderRadius: { brand: 'var(--radius)' },
      fontFamily: { sans: ['var(--font)', 'system-ui', 'sans-serif'] },
      minHeight: { touch: '44px' },
      minWidth: { touch: '44px' },
    },
  },
  plugins: [],
} satisfies Config
