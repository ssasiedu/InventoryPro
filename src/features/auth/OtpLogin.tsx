import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { callEdge } from '@/lib/rpc'
import { normalizeGhPhone } from '@/lib/phone'
import { Button, Input } from '@/components/ui'

/**
 * Phone + 6-digit SMS code login for the customer, driver and staff portals.
 * otp-request / otp-verify (Edge Functions) enforce a 5-minute expiry, 5 attempts, a resend cooldown and rate limits,
 * and return a normal Supabase session.
 */
export function OtpLogin({ kind, title, onDone }: { kind: 'customer' | 'driver' | 'employee'; title: string; onDone: () => void }) {
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'phone' | 'code'>('phone')
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const request = async () => {
    if (!normalizeGhPhone(phone)) return toast.error('Enter a valid Ghana mobile number')
    setBusy(true)
    try {
      await callEdge('otp-request', { phone, kind }, { anonymous: true })
      setStep('code')
      setCooldown(60)
      toast.success('We sent a 6-digit code by SMS')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const verify = async () => {
    setBusy(true)
    try {
      const res = await callEdge<{ access_token: string; refresh_token: string }>('otp-verify', { phone, code, kind }, { anonymous: true })
      const { error } = await supabase.auth.setSession({ access_token: res.access_token, refresh_token: res.refresh_token })
      if (error) throw error
      onDone()
    } catch (e) {
      toast.error((e as Error).message)
      setCode('')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="card mx-auto w-full max-w-sm space-y-4 p-6">
      <h1 className="text-lg font-semibold">{title}</h1>
      {step === 'phone' ? (
        <>
          <Input label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="024 412 3456" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Button className="w-full" loading={busy} onClick={request}>Send code</Button>
        </>
      ) : (
        <>
          <Input label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} hint="The code expires in 5 minutes." />
          <Button className="w-full" loading={busy} disabled={code.length !== 6} onClick={verify}>Sign in</Button>
          <Button variant="ghost" className="w-full" disabled={cooldown > 0} onClick={request}>{cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}</Button>
        </>
      )}
    </div>
  )
}
