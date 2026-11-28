import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { applyTheme, type Theme } from '@/lib/theme'
import { setLocaleSettings } from '@/lib/format'
import type { Tables } from '@/types/database'

export interface BranchRef {
  id: string
  code: string
  name: string
  is_default: boolean
  is_manager: boolean
}

export interface AppSession {
  kind: 'staff' | 'customer' | 'driver' | 'employee' | 'none'
  profile: Tables<'profiles'> | null
  portal: Tables<'portal_identities'> | null
  org: Tables<'organizations'> | null
  permissions: string[]
  roles: string[]
  branches: BranchRef[]
  all_branches: boolean
  settings: Record<string, unknown>
  has_pin: boolean
}

interface SessionContextValue {
  authSession: Session | null
  app: AppSession | null
  loading: boolean
  can: (perm: string) => boolean
  canAny: (...perms: string[]) => boolean
  /** null = consolidated (all branches) for all-branch users */
  branchId: string | null
  branch: BranchRef | null
  setBranchId: (id: string | null) => Promise<void>
  setting: <T = unknown>(key: string, fallback: T) => T
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [authSession, setAuthSession] = useState<Session | null>(null)
  const [app, setApp] = useState<AppSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [branchId, setBranchIdState] = useState<string | null>(null)

  const load = useCallback(async (s: Session | null) => {
    setAuthSession(s)
    if (!s) {
      setApp(null)
      setLoading(false)
      return
    }
    try {
      const data = (await rpc('my_session')) as unknown as AppSession
      setApp(data)
      const theme = data.settings?.theme as Partial<Theme> | undefined
      if (theme) applyTheme(theme)
      const loc = data.settings?.localisation as { timezone?: string; date_format?: string; currency_symbol?: string } | undefined
      if (loc) setLocaleSettings({ timezone: loc.timezone, dateFormat: loc.date_format, currencySymbol: loc.currency_symbol })
      const preferred = data.profile?.selected_branch_id ?? data.profile?.default_branch_id ?? null
      const allowed = data.branches.map((b) => b.id)
      if (preferred && allowed.includes(preferred)) setBranchIdState(preferred)
      else if (data.all_branches && data.profile && data.profile.selected_branch_id === null) setBranchIdState(null)
      else setBranchIdState(data.branches.find((b) => b.is_default)?.id ?? data.branches[0]?.id ?? null)
    } catch {
      setApp(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      if (_event === 'TOKEN_REFRESHED') {
        setAuthSession(s)
        return
      }
      void load(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [load])

  const perms = useMemo(() => new Set(app?.permissions ?? []), [app])
  const can = useCallback((p: string) => perms.has('admin.all') || perms.has(p), [perms])
  const canAny = useCallback((...ps: string[]) => ps.some((p) => can(p)), [can])

  const setBranchId = useCallback(
    async (id: string | null) => {
      await rpc('set_selected_branch', { p_branch: id as string })
      setBranchIdState(id)
    },
    [],
  )

  const setting = useCallback(<T,>(key: string, fallback: T): T => {
    const v = app?.settings?.[key]
    return v === undefined || v === null ? fallback : (v as T)
  }, [app])

  const value: SessionContextValue = {
    authSession,
    app,
    loading,
    can,
    canAny,
    branchId,
    branch: app?.branches.find((b) => b.id === branchId) ?? null,
    setBranchId,
    setting,
    refresh: () => load(authSession),
    signOut: async () => {
      await supabase.auth.signOut()
      setApp(null)
    },
  }
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}

/** The branch a new document should be created in: the selected branch, or the user's default in consolidated view. */
export function useWorkingBranch(): string | null {
  const { branchId, app } = useSession()
  return branchId ?? app?.profile?.default_branch_id ?? app?.branches[0]?.id ?? null
}
