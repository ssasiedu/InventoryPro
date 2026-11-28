import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { Button, Input } from '@/components/ui'

/** Forced on first login (profiles.must_change_password) and used by password-reset links. */
export function ChangePasswordPage() {
  const navigate = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const strong = pw.length >= 10 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw)
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form className="card w-full max-w-sm space-y-4 p-6" onSubmit={async (e) => {
        e.preventDefault()
        if (!strong) return toast.error('Use at least 10 characters with upper and lower case letters and a number')
        if (pw !== pw2) return toast.error('Passwords do not match')
        setBusy(true)
        const { error } = await supabase.auth.updateUser({ password: pw })
        if (error) { setBusy(false); return toast.error(error.message) }
        await rpc('mark_password_changed')
        toast.success('Password changed')
        navigate('/app')
      }}>
        <h1 className="text-lg font-semibold">Choose a new password</h1>
        <Input label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="10+ characters, upper and lower case, and a number" />
        <Input label="Repeat password" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        <Button type="submit" className="w-full" loading={busy}>Save password</Button>
      </form>
    </div>
  )
}
