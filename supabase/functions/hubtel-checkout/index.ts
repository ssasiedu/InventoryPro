// Creates a Hubtel Online Checkout (MoMo, card, bank) and returns the URL to redirect the customer to.
import { serve, json, HttpError } from '../_shared/http.ts'
import { adminClient, userClient } from '../_shared/supabase.ts'
import { hubtelMode, initiateCheckout } from '../_shared/hubtel.ts'
import { createTransaction, describe, mockSettle } from '../_shared/payments.ts'
import { getSetting } from '../_shared/supabase.ts'

serve(async (req, body) => {
  const admin = adminClient()
  const tx = await createTransaction(req, admin, userClient(req), 'checkout', body)
  const base = (await getSetting<string>(admin, tx.org_id, 'app_base_url', '')) || Deno.env.get('APP_BASE_URL') || req.headers.get('origin') || ''
  const back = body.token ? `${base}/portal/pay/${String(body.token)}` : tx.online_order_id ? `${base}/shop/orders` : `${base}/portal/invoices/${tx.invoice_id}`
  const mode = await hubtelMode(admin, tx.org_id)
  if (mode === 'mock') {
    await admin.rpc('hubtel_record_request', { p_client_reference: tx.client_reference, p_request: { mock: true }, p_response: { mock: true }, p_checkout_url: back, p_hubtel_id: null, p_error: null })
    await mockSettle(admin, { ...tx, phone: null })
    return json({ checkout_url: `${back}${back.includes('?') ? '&' : '?'}paid=1`, transaction_id: tx.id, mode })
  }
  const d = await describe(admin, tx)
  const r = await initiateCheckout({ reference: tx.client_reference, amount: Number(tx.amount), description: d.description, returnUrl: `${back}?paid=1`, cancelUrl: back })
  await admin.rpc('hubtel_record_request', { p_client_reference: tx.client_reference, p_request: r.request, p_response: r.response, p_checkout_url: r.url, p_hubtel_id: r.hubtelId, p_error: r.error })
  if (!r.ok || !r.url) throw new HttpError(502, r.error ?? 'Hubtel checkout could not be started')
  return json({ checkout_url: r.url, transaction_id: tx.id, mode })
})
