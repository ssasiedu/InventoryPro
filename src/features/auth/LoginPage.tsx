import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { Button, Input } from '@/components/ui'

export function LoginPage() {
  const { app, loading, setting } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'login' | 'reset'>('login')
  if (!loading && app?.kind === 'staff') return <Navigate to={params.get('next') ?? '/app'} replace />
  const theme = setting<{ login_welcome?: string; login_background?: string | null }>('theme', {})

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/change-password` })
        if (error) throw error
        toast.success('Check your email for a reset link')
        setMode('login')
        return
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      const info = (await rpc('record_login', { p_agent: navigator.userAgent, p_method: 'password' })) as { must_change_password?: boolean; is_active?: boolean }
      if (info?.is_active === false) {
        await supabase.auth.signOut()
        throw new Error('Your account is disabled. Contact your administrator.')
      }
      // 2FA for Super Admin, Director and Accountant
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') return navigate('/mfa')
      if (info?.must_change_password) return navigate('/change-password')
      navigate(params.get('next') ?? '/app')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-cover bg-center p-4" style={theme.login_background ? { backgroundImage: `url(${theme.login_background})` } : undefined}>
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6 shadow-xl">
        <div>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-brand bg-primary font-bold text-primary-fg">IP</div>
          <h1 className="text-xl font-semibold">{theme.login_welcome ?? 'Welcome back'}</h1>
          <p className="text-sm text-fg-muted">{params.get('expired') ? 'Your session timed out. Please sign in again.' : 'Sign in to InventoryPro'}</p>
        </div>
        <Input label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode === 'login' && <Input label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
        <Button type="submit" className="w-full" loading={busy}>{mode === 'login' ? 'Sign in' : 'Send reset link'}</Button>
        <div className="flex justify-between text-sm">
          <button type="button" className="text-primary hover:underline" onClick={() => setMode(mode === 'login' ? 'reset' : 'login')}>{mode === 'login' ? 'Forgot password?' : 'Back to sign in'}</button>
          <a href="/portal" className="text-primary hover:underline">Customer portal</a>
        </div>
      </form>
    </div>
  )
}
