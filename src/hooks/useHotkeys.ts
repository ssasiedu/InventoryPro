import { useEffect, useRef } from 'react'

/** Binds keys like "F2", "F9", "Escape", "mod+k". Handlers receive the event so they can preventDefault. */
export function useHotkeys(map: Record<string, (e: KeyboardEvent) => void>, enabled = true): void {
  const ref = useRef(map)
  ref.current = map
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      const key = `${e.ctrlKey || e.metaKey ? 'mod+' : ''}${e.key.length === 1 ? e.key.toLowerCase() : e.key}`
      const h = ref.current[key]
      if (h) {
        e.preventDefault()
        h(e)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}
