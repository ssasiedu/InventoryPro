// Starts a Hubtel payment for an invoice or online order, either for a signed-in user (RLS + permission checks
// inside hubtel_create_transaction) or for the public invoice token (hubtel_create_public, service role).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4'
import { HttpError } from './http.ts'
import { bearer } from './supabase.ts'

export interface TxRow { id: string; org_id: string; client_reference: string; amount: number; phone: string | null; invoice_id: string | null; online_order_id: string | null; customer_id: string | null; status: string }

export async function createTransaction(req: Request, admin: SupabaseClient, user: SupabaseClient, kind: 'checkout' | 'receive_money', body: Record<string, unknown>): Promise<TxRow> {
  const amount = Number(body.amount)
  if (!(amount > 0)) throw new HttpError(400, 'Enter an amount')
  const phone = body.phone ? String(body.phone) : null
  const network = body.network ? String(body.network) : null
  if (kind === 'receive_money' && (!phone || !network)) throw new HttpError(400, 'Enter the MoMo number and network')
  if (body.token) {
    const { data, error } = await admin.rpc('hubtel_create_public', { p_token: String(body.token), p_kind: kind, p_amount: amount, p_phone: phone, p_network: network })
    if (error) throw new HttpError(400, error.message)
    return data as TxRow
  }
  if (!bearer(req)) throw new HttpError(401, 'Please sign in')
  const { data, error } = await user.rpc('hubtel_create_transaction', { p_kind: kind, p_invoice: body.invoice_id ?? null, p_order: body.order_id ?? null, p_amount: amount, p_phone: phone, p_network: network })
  if (error) throw new HttpError(400, error.message)
  return data as TxRow
}

export async function describe(admin: SupabaseClient, tx: TxRow): Promise<{ name: string; description: string }> {
  const { data: c } = tx.customer_id ? await admin.from('customers').select('display_name').eq('id', tx.customer_id).maybeSingle() : { data: null }
  let ref = ''
  if (tx.invoice_id) ref = (await admin.from('sales_invoices').select('doc_no').eq('id', tx.invoice_id).maybeSingle()).data?.doc_no ?? 'invoice'
  else if (tx.online_order_id) ref = (await admin.from('online_orders').select('doc_no').eq('id', tx.online_order_id).maybeSingle()).data?.doc_no ?? 'order'
  return { name: c?.display_name ?? 'Customer', description: `Payment for ${ref || 'invoice'}` }
}

/** Mock mode: behave like a successful (or, for numbers ending 0000, failed) Hubtel callback straight away. */
export async function mockSettle(admin: SupabaseClient, tx: TxRow) {
  const fail = (tx.phone ?? '').endsWith('0000')
  const fees = Number((tx.amount * 0.01).toFixed(2))
  const { error } = await admin.rpc('hubtel_apply_callback', { p_client_reference: tx.client_reference, p_success: !fail, p_amount: tx.amount, p_fees: fail ? 0 : fees, p_hubtel_id: `MOCK-${tx.client_reference}`, p_payload: { mock: true } })
  if (error) throw new Error(error.message)
}
