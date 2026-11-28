import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, X } from 'lucide-react'
import { useDebounce } from '@/hooks/useDebounce'
import { Field } from './Input'
import { cn } from './cn'

export interface ComboItem {
  value: string
  label: string
  sublabel?: string
  image?: string
  data?: Record<string, unknown>
}

interface ComboboxProps {
  label?: string
  value: string | null
  valueLabel?: string
  onChange: (value: string | null, item: ComboItem | null) => void
  /** server-side search (fast, trigram-indexed) */
  search: (q: string) => Promise<ComboItem[]>
  placeholder?: string
  error?: string
  disabled?: boolean
  required?: boolean
  queryKey: string
  renderItem?: (item: ComboItem) => ReactNode
  autoFocus?: boolean
  className?: string
}

export function Combobox({ label, value, valueLabel, onChange, search, placeholder, error, disabled, required, queryKey, renderItem, autoFocus, className }: ComboboxProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const dq = useDebounce(q, 200)
  const box = useRef<HTMLDivElement>(null)
  const { data: items = [], isFetching } = useQuery({ queryKey: ['combo', queryKey, dq], queryFn: () => search(dq), enabled: open })

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const pick = (it: ComboItem) => {
    onChange(it.value, it)
    setOpen(false)
    setQ('')
  }

  return (
    <Field label={label} error={error} htmlFor={id} required={required} className={className}>
      <div ref={box} className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          autoFocus={autoFocus}
          disabled={disabled}
          className={cn('input pr-16', error && 'border-red-600')}
          placeholder={valueLabel || placeholder || 'Search…'}
          value={open ? q : valueLabel ?? ''}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, items.length - 1))
            else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
            else if (e.key === 'Enter' && items[active]) {
              e.preventDefault()
              pick(items[active])
            } else if (e.key === 'Escape') setOpen(false)
          }}
        />
        <div className="absolute inset-y-0 right-2 flex items-center gap-1">
          {value && !disabled && (
            <button type="button" aria-label="Clear" className="rounded p-1 hover:bg-muted" onClick={() => onChange(null, null)}>
              <X className="h-4 w-4" />
            </button>
          )}
          <ChevronDown className="h-4 w-4 text-fg-muted" aria-hidden />
        </div>
        {open && (
          <ul id={`${id}-list`} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-brand border border-border bg-white shadow-lg dark:bg-slate-900">
            {isFetching && items.length === 0 && <li className="px-3 py-2 text-sm text-fg-muted">Searching…</li>}
            {!isFetching && items.length === 0 && <li className="px-3 py-2 text-sm text-fg-muted">No matches</li>}
            {items.map((it, i) => (
              <li
                key={it.value}
                role="option"
                aria-selected={i === active}
                className={cn('flex min-h-touch cursor-pointer items-center gap-3 px-3 py-2 text-sm', i === active ? 'bg-muted' : '')}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(it)
                }}
              >
                {renderItem ? renderItem(it) : (
                  <>
                    {it.image && <img src={it.image} alt="" loading="lazy" className="h-9 w-9 rounded object-cover" />}
                    <div className="min-w-0">
                      <div className="truncate font-medium">{it.label}</div>
                      {it.sublabel && <div className="truncate text-xs text-fg-muted">{it.sublabel}</div>}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Field>
  )
}
