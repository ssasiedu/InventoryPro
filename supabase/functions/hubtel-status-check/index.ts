// Two uses: (1) pg_cron every 5 minutes re-checks pending transactions with Hubtel (missed callbacks);
// (2) the app polls one transaction's status while the customer approves the MoMo prompt.
import { serve, json, HttpError } from '../_shared/http.ts'
import { adminClient, isServiceCall, userClient } from '../_shared/supabase.ts'
import { checkStatus, hubtelMode } from '../_shared/hubtel.ts'

serve(async (req, body) => {
  const admin = adminClient()
  if (isServiceCall(req) && !body.transaction_id) {
    const { data, error } = await admin.rpc('hubtel_pending_for_check', { p_minutes: 3, p_limit: 50 })
    if (error) throw new HttpError(500, error.message)
    let settled = 0
    for (const tx of (data ?? []) as { client_reference: string; org_id: string; created_at: string }[]) {
      if ((await hubtelMode(admin, tx.org_id)) === 'mock') continue
      const s = await checkStatus(tx.client_reference)
      const old = Date.now() - new Date(tx.created_at).getTime() > 30 * 60_000
      if (s.paid || s.failed || old) {
        await admin.rpc('hubtel_apply_callback', { p_client_reference: tx.client_reference, p_success: s.paid, p_amount: s.amount, p_fees: s.fees, p_hubtel_id: s.hubtelId || null, p_payload: { status_check: s.payload, expired: old && !s.paid && !s.failed } })
        settled++
      }
    }
    return json({ checked: (data ?? []).length, settled })
  }
  const id = String(body.transaction_id ?? '')
  if (!id) throw new HttpError(400, 'transaction_id is required')
  let tx: { status: string; client_reference: string; org_id: string; invoice_id: string | null } | null = null
  if (body.token) {
    const { data } = await admin.from('hubtel_transactions').select('status, client_reference, org_id, invoice_id, sales_invoices!inner(public_token)').eq('id', id).eq('sales_invoices.public_token', String(body.token)).maybeSingle()
    tx = data as typeof tx
  } else {
    const { data } = await userClient(req).from('hubtel_transactions').select('status, client_reference, org_id, invoice_id').eq('id', id).maybeSingle()
    tx = data
  }
  if (!tx) throw new HttpError(404, 'Payment not found')
  if (tx.status === 'pending' && (await hubtelMode(admin, tx.org_id)) === 'live') {
    const s = await checkStatus(tx.client_reference)
    if (s.paid || s.failed) {
      await admin.rpc('hubtel_apply_callback', { p_client_reference: tx.client_reference, p_success: s.paid, p_amount: s.amount, p_fees: s.fees, p_hubtel_id: s.hubtelId || null, p_payload: { status_check: s.payload } })
      return json({ status: s.paid ? 'success' : 'failed' })
    }
  }
  return json({ status: tx.status })
})
