import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'

/** Subscribes to Postgres changes on a table (RLS still applies to what is delivered). */
export function useRealtime(table: string, filter: string | undefined, onChange: () => void, enabled = true): void {
  const cb = useRef(onChange)
  cb.current = onChange
  useEffect(() => {
    if (!enabled) return
    const channel = supabase
      .channel(`rt:${table}:${filter ?? 'all'}:${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, () => cb.current())
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [table, filter, enabled])
}
