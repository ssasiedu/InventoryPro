import { db } from './supabase'
import { ApiError, friendlyError } from './rpc'

export interface SortState {
  key: string
  dir: 'asc' | 'desc'
}

export interface FetchParams {
  page: number
  pageSize: number
  sort?: SortState
  search: string
  filters: Record<string, string>
}

export interface FetchResult<T> {
  rows: T[]
  count: number
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Q = any

export interface TableSource {
  from: string
  select?: string
  /** columns searched with ILIKE (trigram-indexed on large tables) */
  search?: string[]
  /** column used for branch scoping; the selected branch filters the list (RLS still enforces access) */
  branchCol?: string | null
  branchId?: string | null
  /** extra fixed filters */
  base?: (q: Q) => Q
  /** custom filter appliers keyed by filter key; default is equality */
  filterMap?: Record<string, (q: Q, value: string) => Q>
  defaultSort?: SortState
}

const clean = (s: string) => s.replace(/[,()*%\\]/g, ' ').trim()

/** Builds a server-side paged/sorted/filtered PostgREST query. */
export function tableFetcher<T>(src: TableSource): (p: FetchParams) => Promise<FetchResult<T>> {
  return async (p) => {
    let q: Q = db.from(src.from).select(src.select ?? '*', { count: 'exact' })
    if (src.branchCol && src.branchId) q = q.eq(src.branchCol, src.branchId)
    if (src.base) q = src.base(q)
    const term = clean(p.search)
    if (term && src.search?.length) q = q.or(src.search.map((c) => `${c}.ilike.%${term}%`).join(','))
    for (const [k, v] of Object.entries(p.filters)) {
      if (v === '' || v === undefined) continue
      const custom = src.filterMap?.[k]
      if (custom) q = custom(q, v)
      else if (k.endsWith('__from')) q = q.gte(k.replace('__from', ''), v)
      else if (k.endsWith('__to')) q = q.lte(k.replace('__to', ''), v)
      else if (v === 'true' || v === 'false') q = q.eq(k, v === 'true')
      else q = q.eq(k, v)
    }
    const sort = p.sort ?? src.defaultSort
    if (sort) q = q.order(sort.key, { ascending: sort.dir === 'asc', nullsFirst: false })
    q = q.range(p.page * p.pageSize, p.page * p.pageSize + p.pageSize - 1)
    const { data, error, count } = await q
    if (error) throw new ApiError(friendlyError(error), error.code)
    return { rows: (data ?? []) as T[], count: count ?? 0 }
  }
}

/** Search helper for Comboboxes over a table. */
export async function searchTable(from: string, cols: string[], q: string, select = '*', limit = 20, base?: (q: Q) => Q): Promise<Record<string, unknown>[]> {
  let query: Q = db.from(from).select(select).limit(limit)
  const term = clean(q)
  if (term) query = query.or(cols.map((c) => `${c}.ilike.%${term}%`).join(','))
  if (base) query = base(query)
  const { data, error } = await query
  if (error) throw new ApiError(friendlyError(error), error.code)
  return (data ?? []) as Record<string, unknown>[]
}
