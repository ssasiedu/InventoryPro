import type { ReactNode } from 'react'
import { cn } from './cn'

export interface TabDef {
  id: string
  label: string
  count?: number
}

export function Tabs({ tabs, active, onChange, className }: { tabs: TabDef[]; active: string; onChange: (id: string) => void; className?: string }) {
  return (
    <div role="tablist" className={cn('flex gap-1 overflow-x-auto border-b border-border', className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={active === t.id}
          className={cn('min-h-touch whitespace-nowrap border-b-2 px-3 text-sm', active === t.id ? 'border-primary font-semibold text-primary' : 'border-transparent text-fg-muted hover:text-fg')}
          onClick={() => onChange(t.id)}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1 rounded-full bg-muted px-2 text-xs">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function TabPanel({ when, children }: { when: boolean; children: ReactNode }) {
  return when ? <div role="tabpanel" className="pt-4">{children}</div> : null
}
