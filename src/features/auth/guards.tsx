import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/stores/session'
import { EmptyState, SkeletonRows } from '@/components/ui'

/** Staff area: signed in, active profile, 2FA for privileged roles. */
export function RequireStaff({ children }: { children: ReactNode }) {
  const { app, loading, authSession, setting } = useSession()
  const location = useLocation()
  const [mfaOk, setMfaOk] = useState<boolean | null>(null)
  const mfaRoles = setting<string[]>('mfa_required_roles', ['SUPER_ADMIN', 'DIRECTOR', 'ACCOUNTANT'])
  const needsMfa = !!app?.roles.some((r) => mfaRoles.includes(r))
  useEffect(() => {
    if (!authSession || !needsMfa) return setMfaOk(true)
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => setMfaOk(data?.currentLevel === 'aal2'))
  }, [authSession, needsMfa])
  if (loading || (authSession && mfaOk === null)) return <SkeletonRows rows={8} />
  if (!authSession) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  if (!app || app.kind !== 'staff') return <EmptyState title="No staff profile" message="Your account is not set up for the back office. Ask an administrator to add you, or use the portal." />
  if (!mfaOk) return <Navigate to="/mfa" replace />
  if (app.profile?.must_change_password) return <Navigate to="/change-password" replace />
  return <>{children}</>
}

/** Portal areas: an OTP session linked to the right identity. */
export function RequirePortal({ kind, loginPath, children }: { kind: 'customer' | 'driver' | 'employee'; loginPath: string; children: ReactNode }) {
  const { app, loading, authSession } = useSession()
  if (loading) return <SkeletonRows rows={6} />
  if (!authSession || !app) return <Navigate to={loginPath} replace />
  if (kind === 'employee' && (app.kind === 'employee' || (app.kind === 'staff' && app.profile?.employee_id))) return <>{children}</>
  if (app.kind !== kind) return <Navigate to={loginPath} replace />
  return <>{children}</>
}

/** Hides a screen from users without the permission (the database enforces it too). */
export function RequirePerm({ perm, children }: { perm: string | string[]; children: ReactNode }) {
  const { canAny } = useSession()
  const perms = Array.isArray(perm) ? perm : [perm]
  if (!canAny(...perms)) return <EmptyState title="No access" message="You do not have permission to open this screen." />
  return <>{children}</>
}
