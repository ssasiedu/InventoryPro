import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from './cn'

export function StatCard({ label, value, hint, icon, tone, to, className }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: 'default' | 'warn' | 'danger' | 'good'; to?: string; className?: string }) {
  const ring = { default: '', warn: 'border-amber-300', danger: 'border-red-300', good: 'border-green-300' }[tone ?? 'default']
  const body = (
    <div className={cn('card flex items-start gap-3 p-4', ring, to && 'hover:shadow-md', className)}>
      {icon && <div className="rounded-brand bg-muted p-2 text-primary">{icon}</div>}
      <div className="min-w-0">
        <div className="text-xs text-fg-muted">{label}</div>
        <div className="truncate text-lg font-semibold tabular-nums">{value}</div>
        {hint && <div className="text-xs text-fg-muted">{hint}</div>}
      </div>
    </div>
  )
  return to ? <Link to={to}>{body}</Link> : body
}
