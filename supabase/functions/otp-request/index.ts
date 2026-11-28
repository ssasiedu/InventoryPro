// Sends a one-time code by SMS for the customer, driver and staff portals.
// Rate limits, cooldown and hashing are enforced in otp_create(); the response never reveals whether a number is registered.
import { serve, json, HttpError, clientIp, requireString } from '../_shared/http.ts'
import { adminClient } from '../_shared/supabase.ts'
import { processQueue } from '../_shared/sms.ts'

const KINDS = ['customer', 'driver', 'employee']
serve(async (req, body) => {
  const phone = requireString(body.phone, 'phone')
  const kind = String(body.kind ?? 'customer')
  if (!KINDS.includes(kind)) throw new HttpError(400, 'Unknown portal')
  const admin = adminClient()
  const { data, error } = await admin.rpc('otp_create', { p_phone: phone, p_purpose: kind, p_ip: clientIp(req) })
  if (error) throw new HttpError(500, 'Could not send the code. Try again.')
  const r = data as { ok: boolean; error?: string; retry_after?: number; expires_in?: number; code?: string | null }
  if (!r.ok) return json({ error: r.error, retry_after: r.retry_after }, 429)
  try { await processQueue(admin, 10) } catch (e) { console.error('otp sms', e) }   // send now rather than wait for the cron tick
  return json({ ok: true, expires_in: r.expires_in, ...(r.code ? { debug_code: r.code } : {}) })
})
