import { useQuery } from '@tanstack/react-query'
import { db } from '@/lib/supabase'
import type { LookupSpec, Row } from './types'

/** Resolves the display label of a lookup value (cached). */
export function useLookupLabel(spec: LookupSpec, value: string | null, fallback?: string): string | undefined {
  const { data } = useQuery({
    queryKey: ['lookup-label', spec.table, value],
    enabled: !!value && !fallback,
    staleTime: 300_000,
    queryFn: async () => {
      const { data } = await db.from(spec.table).select(spec.select ?? '*').eq(spec.value ?? 'id', value).maybeSingle()
      const r = (data ?? {}) as Row
      return typeof spec.label === 'function' ? spec.label(r) : String(r[spec.label] ?? '')
    },
  })
  return fallback ?? data
}

/** Loads all options of a small master table (units, categories, tiers …) for <Select>. */
export function useOptions(table: string, label: string, opts: { value?: string; order?: string; filter?: (q: ReturnType<typeof db.from>) => unknown } = {}) {
  return useQuery({
    queryKey: ['options', table, label],
    staleTime: 300_000,
    queryFn: async () => {
      const { data, error } = await db.from(table).select('*').order(opts.order ?? label)
      if (error) throw error
      return ((data ?? []) as Row[]).map((r) => ({ value: String(r[opts.value ?? 'id']), label: String(r[label] ?? '') }))
    },
  })
}
