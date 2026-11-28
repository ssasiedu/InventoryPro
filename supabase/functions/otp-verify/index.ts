// Verifies the code and returns a normal Supabase session for a portal user (one auth user per phone and portal).
// The user's password is random and rotated on every login, so the only way in is the SMS code.
import { serve, json, HttpError, requireString } from '../_shared/http.ts'
import { adminClient, anonClient } from '../_shared/supabase.ts'

const randomPassword = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))

serve(async (_req, body) => {
  const phoneIn = requireString(body.phone, 'phone')
  const code = requireString(body.code, 'code')
  const kind = String(body.kind ?? 'customer') as 'customer' | 'driver' | 'employee'
  const admin = adminClient()
  const { data: chk, error } = await admin.rpc('otp_check', { p_phone: phoneIn, p_purpose: kind, p_code: code })
  if (error) throw new HttpError(500, 'Could not check the code')
  const c = chk as { ok: boolean; error?: string; phone?: string; org_id?: string }
  if (!c.ok) throw new HttpError(401, c.error ?? 'Incorrect code')
  const phone = c.phone!
  const { data: ids } = await admin.rpc('portal_identities_for_phone', { p_phone: phone })
  const list = ((ids as Record<string, Record<string, string>[]>)[kind === 'employee' ? 'employees' : kind === 'driver' ? 'drivers' : 'customers'] ?? []).filter((x) => x.org_id === c.org_id)
  if (!list.length) throw new HttpError(403, 'This number is not registered for this portal')
  const pick = list[0]   // a phone linked to several customer accounts signs in to the first; see docs/ASSUMPTIONS.md

  const email = `${kind}-${phone.replace(/\D/g, '')}@portal.invalid`
  const password = randomPassword()
  const { data: existing } = await admin.from('portal_identities').select('user_id').eq('kind', kind).eq('phone', phone).eq('org_id', c.org_id!).maybeSingle()
  let userId = existing?.user_id as string | undefined
  if (!userId) {
    const { data: created, error: e1 } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { portal: kind, phone } })
    if (e1 || !created.user) {
      // the auth user may exist from an earlier, interrupted sign-in
      const { data: page } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
      userId = page?.users.find((u: { email?: string }) => u.email === email)?.id
      if (!userId) throw new HttpError(500, 'Could not create the portal account')
    } else userId = created.user.id
  }
  const { error: e2 } = await admin.auth.admin.updateUserById(userId, { password })
  if (e2) throw new HttpError(500, 'Could not prepare the session')
  const row = { user_id: userId, org_id: c.org_id, kind, phone, customer_id: pick.customer_id ?? null, contact_id: pick.contact_id ?? null, driver_id: pick.driver_id ?? null, employee_id: pick.employee_id ?? null }
  const { error: e3 } = await admin.from('portal_identities').upsert(row, { onConflict: 'user_id' })
  if (e3) throw new HttpError(500, e3.message)
  const { data: s, error: e4 } = await anonClient().auth.signInWithPassword({ email, password })
  if (e4 || !s.session) throw new HttpError(500, 'Could not start the session')
  await admin.from('login_history').insert({ org_id: c.org_id, user_id: userId, method: 'otp', success: true }).then(() => undefined, () => undefined)
  return json({ access_token: s.session.access_token, refresh_token: s.session.refresh_token, expires_in: s.session.expires_in, name: pick.name })
})
