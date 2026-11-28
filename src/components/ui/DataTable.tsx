import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, RefreshCw, Search } from 'lucide-react'
import { useDebounce } from '@/hooks/useDebounce'
import { exportRows, type ExportFormat } from '@/lib/export'
import type { FetchParams, FetchResult, SortState } from '@/lib/table'
import { Button } from './Button'
import { Select, type Option } from './Select'
import { EmptyState } from './EmptyState'
import { SkeletonRows } from './Skeleton'
import { cn } from './cn'

export interface Column<T> {
  key: string
  header: string
  cell?: (row: T) => ReactNode
  /** plain text used for CSV/XLSX/PDF export */
  exportValue?: (row: T) => string
  sortable?: boolean
  align?: 'left' | 'right' | 'center'
  hiddenByDefault?: boolean
  /** how the column shows on phones (tables collapse to cards below 768 px) */
  mobile?: 'title' | 'subtitle' | 'meta' | 'hide'
  className?: string
}

export interface FilterDef {
  key: string
  label: string
  type: 'select' | 'text' | 'date'
  options?: Option[]
}

interface DataTableProps<T> {
  id: string
  columns: Column<T>[]
  fetcher: (p: FetchParams) => Promise<FetchResult<T>>
  queryKey?: unknown[]
  filters?: FilterDef[]
  initialFilters?: Record<string, string>
  searchPlaceholder?: string
  rowLink?: (row: T) => string | null
  onRowClick?: (row: T) => void
  rowKey?: (row: T) => string
  toolbar?: ReactNode
  exportName?: string
  pageSize?: number
  emptyTitle?: string
  emptyAction?: ReactNode
  defaultSort?: SortState
  footer?: (rows: T[]) => ReactNode
}

function valueOf<T>(row: T, key: string): unknown {
  return key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), row)
}

/** Server-side paged table with sorting, filters, a column chooser, export of the current filter, and mobile cards. */
export function DataTable<T>({ id, columns, fetcher, queryKey = [], filters = [], initialFilters = {}, searchPlaceholder, rowLink, onRowClick, rowKey,
  toolbar, exportName, pageSize = 25, emptyTitle = 'Nothing here yet', emptyAction, defaultSort, footer }: DataTableProps<T>) {
  const navigate = useNavigate()
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<SortState | undefined>(defaultSort)
  const [filterValues, setFilterValues] = useState<Record<string, string>>(initialFilters)
  const [chooser, setChooser] = useState(false)
  const [exporting, setExporting] = useState(false)
  const storageKey = `dt:${id}:cols`
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) ?? 'null') ?? columns.filter((c) => c.hiddenByDefault).map((c) => c.key)
    } catch {
      return []
    }
  })
  useEffect(() => localStorage.setItem(storageKey, JSON.stringify(hidden)), [hidden, storageKey])
  const dsearch = useDebounce(search, 300)
  useEffect(() => setPage(0), [dsearch, filterValues, ...queryKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const params: FetchParams = { page, pageSize, sort, search: dsearch, filters: filterValues }
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['dt', id, params, ...queryKey],
    queryFn: () => fetcher(params),
    placeholderData: keepPreviousData,
  })
  const visible = useMemo(() => columns.filter((c) => !hidden.includes(c.key)), [columns, hidden])
  const pages = Math.max(1, Math.ceil((data?.count ?? 0) / pageSize))

  const doExport = async (format: ExportFormat) => {
    setExporting(true)
    try {
      const all = await fetcher({ ...params, page: 0, pageSize: 10000 })
      const cols = visible.map((c) => ({
        key: c.key,
        header: c.header,
        format: (_: unknown, r: Record<string, unknown>) => (c.exportValue ? c.exportValue(r as T) : String(valueOf(r, c.key) ?? '')),
      }))
      const filterText = Object.entries(filterValues).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ')
      exportRows(all.rows as Record<string, unknown>[], cols, format, exportName ?? id, [filterText, dsearch && `search: ${dsearch}`].filter(Boolean).join(' · '))
    } finally {
      setExporting(false)
    }
  }

  const go = (row: T) => {
    if (onRowClick) return onRowClick(row)
    const link = rowLink?.(row)
    if (link) navigate(link)
  }
  const keyOf = (row: T, i: number) => rowKey?.(row) ?? String(valueOf(row, 'id') ?? i)
  const render = (c: Column<T>, row: T) => (c.cell ? c.cell(row) : String(valueOf(row, c.key) ?? ''))

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-end gap-2 border-b border-border p-3 no-print">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-fg-muted" aria-hidden />
          <input aria-label="Search" className="input pl-10" placeholder={searchPlaceholder ?? 'Search…'} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {filters.map((f) =>
          f.type === 'select' ? (
            <Select key={f.key} aria-label={f.label} className="w-40" options={f.options ?? []} placeholder={f.label} value={filterValues[f.key] ?? ''}
              onChange={(e) => setFilterValues((v) => ({ ...v, [f.key]: e.target.value }))} />
          ) : (
            <div key={f.key} className="w-40">
              <label className="label">{f.label}</label>
              <input className="input" type={f.type === 'date' ? 'date' : 'text'} value={filterValues[f.key] ?? ''} onChange={(e) => setFilterValues((v) => ({ ...v, [f.key]: e.target.value }))} />
            </div>
          ),
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {toolbar}
          <Button variant="outline" aria-label="Refresh" icon={<RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />} onClick={() => refetch()} />
          <div className="relative">
            <Button variant="outline" icon={<Columns3 className="h-4 w-4" />} onClick={() => setChooser((o) => !o)} aria-expanded={chooser}>Columns</Button>
            {chooser && (
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-brand border border-border bg-white p-2 shadow-lg dark:bg-slate-900">
                {columns.map((c) => (
                  <label key={c.key} className="flex min-h-[36px] items-center gap-2 px-2 text-sm">
                    <input type="checkbox" checked={!hidden.includes(c.key)} onChange={(e) => setHidden((h) => (e.target.checked ? h.filter((k) => k !== c.key) : [...h, c.key]))} />
                    {c.header}
                  </label>
                ))}
              </div>
            )}
          </div>
          <ExportMenu onExport={doExport} busy={exporting} />
        </div>
      </div>

      {error ? (
        <div role="alert" className="p-4 text-sm text-red-700">{(error as Error).message}</div>
      ) : isLoading ? (
        <SkeletonRows />
      ) : (data?.rows.length ?? 0) === 0 ? (
        <EmptyState title={emptyTitle} message={dsearch ? `No results for “${dsearch}”.` : undefined} action={emptyAction} />
      ) : (
        <>
          {/* desktop / tablet */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase text-fg-muted">
                <tr>
                  {visible.map((c) => (
                    <th key={c.key} scope="col" className={cn('px-3 py-2 font-medium', c.align === 'right' && 'text-right', c.className)}
                      aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                      {c.sortable ? (
                        <button className="inline-flex items-center gap-1 uppercase" onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 'asc' ? 'desc' : 'asc' }))}>
                          {c.header}
                          {sort?.key === c.key && (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                        </button>
                      ) : c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data?.rows.map((row, i) => (
                  <tr key={keyOf(row, i)} className={cn('table-row border-t border-border', (rowLink || onRowClick) && 'cursor-pointer hover:bg-muted/60')} onClick={() => go(row)}>
                    {visible.map((c) => (
                      <td key={c.key} className={cn('px-3 py-1.5', c.align === 'right' && 'num', c.className)}>{render(c, row)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {footer && data && <tfoot className="border-t-2 border-border bg-muted/50 font-semibold">{footer(data.rows)}</tfoot>}
            </table>
          </div>
          {/* phones: cards */}
          <ul className="divide-y divide-border md:hidden">
            {data?.rows.map((row, i) => {
              const title = visible.find((c) => c.mobile === 'title') ?? visible[0]
              const subs = visible.filter((c) => c.mobile === 'subtitle')
              const meta = visible.find((c) => c.mobile === 'meta') ?? visible.find((c) => c.align === 'right')
              return (
                <li key={keyOf(row, i)} className="flex min-h-touch items-center justify-between gap-3 px-3 py-3" onClick={() => go(row)}>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{title && render(title, row)}</div>
                    <div className="truncate text-xs text-fg-muted">{(subs.length ? subs : visible.slice(1, 3)).filter((c) => c !== meta).map((c, j) => <span key={c.key}>{j > 0 && ' · '}{render(c, row)}</span>)}</div>
                  </div>
                  {meta && <div className="shrink-0 text-right text-sm">{render(meta, row)}</div>}
                </li>
              )
            })}
          </ul>
        </>
      )}

      <div className="flex items-center justify-between border-t border-border px-3 py-2 text-sm no-print">
        <span className="text-fg-muted">{data ? `${data.count.toLocaleString()} record${data.count === 1 ? '' : 's'}` : ''}</span>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" aria-label="Previous page" disabled={page === 0} onClick={() => setPage((p) => p - 1)} icon={<ChevronLeft className="h-4 w-4" />} />
          <span>Page {page + 1} of {pages}</span>
          <Button variant="ghost" size="sm" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)} icon={<ChevronRight className="h-4 w-4" />} />
        </div>
      </div>
    </div>
  )
}

export function ExportMenu({ onExport, busy }: { onExport: (f: ExportFormat) => void; busy?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <Button variant="outline" loading={busy} icon={<Download className="h-4 w-4" />} onClick={() => setOpen((o) => !o)} aria-expanded={open}>Export</Button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-36 rounded-brand border border-border bg-white p-1 shadow-lg dark:bg-slate-900">
          {(['csv', 'xlsx', 'pdf'] as const).map((f) => (
            <button key={f} className="block min-h-[40px] w-full rounded px-3 text-left text-sm hover:bg-muted" onClick={() => { setOpen(false); onExport(f) }}>{f.toUpperCase()}</button>
          ))}
        </div>
      )}
    </div>
  )
}
