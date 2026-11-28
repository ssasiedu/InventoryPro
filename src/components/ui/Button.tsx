import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from './cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'accent'
type Size = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
}

const variants: Record<Variant, string> = {
  primary: 'bg-primary text-primary-fg hover:opacity-90',
  secondary: 'bg-secondary text-secondary-fg hover:opacity-90',
  accent: 'bg-accent text-accent-fg hover:opacity-90',
  outline: 'border border-border bg-white text-fg hover:bg-muted dark:bg-slate-900',
  ghost: 'text-fg hover:bg-muted',
  danger: 'bg-red-700 text-white hover:bg-red-800',
}
const sizes: Record<Size, string> = { sm: 'h-9 px-3 text-sm', md: 'min-h-touch px-4 text-sm', lg: 'min-h-[52px] px-6 text-base' }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn('inline-flex items-center justify-center gap-2 rounded-brand font-medium transition disabled:cursor-not-allowed disabled:opacity-50', variants[variant], sizes[size], className)}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})
