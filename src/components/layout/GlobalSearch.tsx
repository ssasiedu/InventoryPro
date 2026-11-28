import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { rpc } from '@/lib/rpc'
import { useDebounce } from '@/hooks/useDebounce'
import { useHotkeys } from '@/hooks/useHotkeys'
import { Badge, Modal } from '@/components/ui'

/** Ctrl/Cmd + K: jump to any customer, product, invoice, serial, cheque, vehicle or employee. */
export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const dq = useDebounce(q, 200)
  const navigate = useNavigate()
  useHotkeys({ 'mod+k': () => setOpen(true) })
  const { data = [], isFetching } = useQuery({ queryKey: ['global-search', dq], queryFn: () => rpc('global_search', { p_q: dq, p_limit: 20 }), enabled: open && dq.trim().length >= 2 })
  const go = (link: string | null) => {
    if (!link) return
    setOpen(false)
    setQ('')
    navigate(link)
  }
  return (
    <>
      <button className="flex min-h-touch items-center gap-2 rounded-brand border border-border px-3 text-sm text-fg-muted hover:bg-muted" onClick={() => setOpen(true)} aria-label="Search everything (Ctrl+K)">
        <Search className="h-4 w-4" />
        <span className="hidden lg:inline">Search…</span>
        <kbd className="hidden rounded border border-border px-1 text-[10px] lg:inline">Ctrl K</kbd>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Search everything">
        <input autoFocus className="input" placeholder="Customer, product, invoice no., serial, cheque no., vehicle, employee…" value={q}
          onChange={(e) => { setQ(e.target.value); setActive(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, data.length - 1))
            if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
            if (e.key === 'Enter') go(data[active]?.link ?? null)
          }} />
        <ul className="mt-3 divide-y divide-border">
          {isFetching && <li className="py-2 text-sm text-fg-muted">Searching…</li>}
          {!isFetching && dq.length >= 2 && data.length === 0 && <li className="py-2 text-sm text-fg-muted">No matches.</li>}
          {data.map((r, i) => (
            <li key={`${r.kind}-${r.id}`}>
              <button className={`flex min-h-touch w-full items-center gap-3 px-2 py-2 text-left ${i === active ? 'bg-muted' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => go(r.link)}>
                <Badge tone="teal">{r.kind}</Badge>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.title}</span>
                  <span className="block truncate text-xs text-fg-muted">{r.subtitle}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  )
}
