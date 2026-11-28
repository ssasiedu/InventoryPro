// Inbound webhooks from the SMS provider: delivery reports and replies (STOP / UNSUBSCRIBE opts the number out).
// URL: /functions/v1/sms-worker?token=HUBTEL_CALLBACK_TOKEN  (configure as the delivery-report and inbound URL in Hubtel).
import { serve, json } from '../_shared/http.ts'
import { adminClient } from '../_shared/supabase.ts'
import { HUBTEL } from '../_shared/hubtel.ts'

serve(async (req, body) => {
  const url = new URL(req.url)
  if (!HUBTEL.callbackToken || url.searchParams.get('token') !== HUBTEL.callbackToken) return json({ error: 'forbidden' }, 403)
  const q = Object.fromEntries(url.searchParams)
  const b = { ...q, ...body } as Record<string, unknown>
  const admin = adminClient()
  const text = String(b.Content ?? b.content ?? b.Message ?? b.message ?? '').trim()
  const from = String(b.From ?? b.from ?? b.Sender ?? b.sender ?? '')
  if (text && from) {
    if (/^(stop|unsubscribe|stopall|end|cancel)\b/i.test(text)) await admin.rpc('sms_opt_out', { p_phone: from })
    return json({ ok: true, kind: 'inbound' })
  }
  const id = String(b.MessageId ?? b.messageId ?? b.Id ?? b.id ?? '')
  if (!id) return json({ ok: false, error: 'unrecognised payload' })
  const status = String(b.Status ?? b.status ?? b.DeliveryStatus ?? '').toLowerCase()
  await admin.rpc('sms_delivery_report', { p_provider_id: id, p_delivered: ['delivered', 'success', 'sent'].includes(status), p_payload: b })
  return json({ ok: true, kind: 'delivery_report' })
})
