// Sends a MoMo payment prompt to the customer's phone (Hubtel Direct Receive Money). The result arrives via hubtel-callback.
import { serve, json, HttpError } from '../_shared/http.ts'
import { adminClient, userClient } from '../_shared/supabase.ts'
import { hubtelMode, receiveMoney } from '../_shared/hubtel.ts'
import { createTransaction, describe, mockSettle } from '../_shared/payments.ts'

serve(async (req, body) => {
  const admin = adminClient()
  const tx = await createTransaction(req, admin, userClient(req), 'receive_money', body)
  const mode = await hubtelMode(admin, tx.org_id)
  if (mode === 'mock') {
    await admin.rpc('hubtel_record_request', { p_client_reference: tx.client_reference, p_request: { mock: true, ...body, token: undefined }, p_response: { mock: true }, p_checkout_url: null, p_hubtel_id: null, p_error: null })
    await mockSettle(admin, tx)
    return json({ transaction_id: tx.id, client_reference: tx.client_reference, mode })
  }
  const d = await describe(admin, tx)
  const r = await receiveMoney({ reference: tx.client_reference, amount: Number(tx.amount), phone: String(tx.phone), network: String(body.network), name: d.name, description: d.description })
  await admin.rpc('hubtel_record_request', { p_client_reference: tx.client_reference, p_request: r.request, p_response: r.response, p_checkout_url: null, p_hubtel_id: r.hubtelId, p_error: r.error })
  if (!r.ok) throw new HttpError(502, r.error ?? 'Hubtel did not accept the request')
  return json({ transaction_id: tx.id, client_reference: tx.client_reference, mode })
})
