// Hubtel posts the final payment status here. Protected by a shared secret in the URL (HUBTEL_CALLBACK_TOKEN);
// hubtel_apply_callback() is idempotent, so repeated callbacks never post a payment twice.
import { serve, json } from '../_shared/http.ts'
import { adminClient } from '../_shared/supabase.ts'
import { HUBTEL, parseCallback } from '../_shared/hubtel.ts'

serve(async (req, body) => {
  const token = new URL(req.url).searchParams.get('token') ?? ''
  if (!HUBTEL.callbackToken || token !== HUBTEL.callbackToken) return json({ error: 'forbidden' }, 403)
  const cb = parseCallback(body)
  if (!cb.reference) return json({ ok: false, error: 'missing ClientReference' }, 200)
  const { data, error } = await adminClient().rpc('hubtel_apply_callback', { p_client_reference: cb.reference, p_success: cb.success, p_amount: cb.amount, p_fees: cb.fees, p_hubtel_id: cb.hubtelId || null, p_payload: body })
  if (error) { console.error('callback', cb.reference, error.message); return json({ ok: false }, 200) }
  return json({ ok: true, result: data })
})
