import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { Button, Input } from '@/components/ui'

/** TOTP two-factor authentication (Supabase Auth MFA): enrol on first use, then verify at each sign-in. */
export function MfaPage() {
  const navigate = useNavigate()
  const [factorId, setFactorId] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.auth.mfa.listFactors()
      const verified = data?.totp.find((f) => f.status === 'verified')
      if (verified) return setFactorId(verified.id)
      const { data: enrol, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'InventoryPro' })
      if (error) return toast.error(error.message)
      setFactorId(enrol.id)
      setQr(enrol.totp.qr_code)
      setSecret(enrol.totp.secret)
    })()
  }, [])

  const verify = async () => {
    if (!factorId) return
    setBusy(true)
    const { data: ch, error: e1 } = await supabase.auth.mfa.challenge({ factorId })
    if (e1) { setBusy(false); return toast.error(e1.message) }
    const { error } = await supabase.auth.mfa.verify({ factorId, challengeId: ch.id, code })
    setBusy(false)
    if (error) return toast.error('That code is not valid. Try the latest code from your authenticator app.')
    navigate('/app')
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm space-y-4 p-6">
        <h1 className="text-lg font-semibold">Two-step verification</h1>
        {qr ? (
          <>
            <p className="text-sm">Scan this code with Google Authenticator, Microsoft Authenticator or Authy, then enter the 6-digit code.</p>
            <img src={qr} alt="Authenticator QR code" className="mx-auto h-48 w-48" />
            {secret && <p className="break-all text-center text-xs text-fg-muted">Or enter this key: {secret}</p>}
          </>
        ) : (
          <p className="text-sm">Enter the 6-digit code from your authenticator app.</p>
        )}
        <Input label="Code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        <Button className="w-full" loading={busy} disabled={code.length !== 6} onClick={verify}>Verify</Button>
      </div>
    </div>
  )
}
