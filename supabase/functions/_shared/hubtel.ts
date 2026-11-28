// Hubtel client (payments + SMS). Endpoints are overridable through env so they can follow Hubtel's documentation.
// Mock mode never calls Hubtel: payments succeed instantly (phones ending 0000 fail) and SMS are logged as sent.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4'
import { getSetting } from './supabase.ts'

const env = (k: string, d = '') => Deno.env.get(k) ?? d
export const HUBTEL = {
  receiveUrl: env('HUBTEL_RECEIVE_URL', 'https://rmp.hubtel.com/merchantaccount/merchants'),
  statusUrl: env('HUBTEL_STATUS_URL', 'https://api-txnstatus.hubtel.com/transactions'),
  checkoutUrl: env('HUBTEL_CHECKOUT_URL', 'https://payproxyapi.hubtel.com/items/initiate'),
  smsUrl: env('HUBTEL_SMS_URL', 'https://sms.hubtel.com/v1/messages/send'),
  clientId: env('HUBTEL_CLIENT_ID'), clientSecret: env('HUBTEL_CLIENT_SECRET'),
  posSalesId: env('HUBTEL_POS_SALES_ID') || env('HUBTEL_MERCHANT_ACCOUNT'), merchantAccount: env('HUBTEL_MERCHANT_ACCOUNT'),
  smsSender: env('HUBTEL_SMS_SENDER_ID'),
  smsClientId: env('HUBTEL_SMS_CLIENT_ID') || env('HUBTEL_CLIENT_ID'), smsClientSecret: env('HUBTEL_SMS_CLIENT_SECRET') || env('HUBTEL_CLIENT_SECRET'),
  callbackToken: env('HUBTEL_CALLBACK_TOKEN'),
}

/** Live only when the server is configured for live AND the organisation has switched live on in Settings. */
export async function hubtelMode(admin: SupabaseClient, orgId: string): Promise<'live' | 'mock'> {
  if (env('HUBTEL_MODE', 'mock') !== 'live' || !HUBTEL.clientId || !HUBTEL.clientSecret) return 'mock'
  const s = await getSetting<{ mode?: string }>(admin, orgId, 'hubtel', {})
  return s.mode === 'live' ? 'live' : 'mock'
}

const basic = (id: string, secret: string) => 'Basic ' + btoa(`${id}:${secret}`)

export function callbackUrl(): string {
  const base = env('HUBTEL_CALLBACK_URL') || `${env('SUPABASE_URL')}/functions/v1/hubtel-callback`
  return `${base}${base.includes('?') ? '&' : '?'}token=${encodeURIComponent(HUBTEL.callbackToken)}`
}

export async function receiveMoney(p: { reference: string; amount: number; phone: string; network: string; name: string; description: string }) {
  const body = { CustomerName: p.name.slice(0, 50), CustomerMsisdn: p.phone, CustomerEmail: '', Channel: p.network, Amount: p.amount, PrimaryCallbackUrl: callbackUrl(), Description: p.description.slice(0, 100), ClientReference: p.reference }
  const res = await fetch(`${HUBTEL.receiveUrl}/${HUBTEL.posSalesId}/receive/mobilemoney`, { method: 'POST', headers: { Authorization: basic(HUBTEL.clientId, HUBTEL.clientSecret), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  const ok = res.ok && ['0000', '0001'].includes(String(json.ResponseCode ?? json.responseCode))
  return { ok, request: body, response: json, hubtelId: json?.Data?.TransactionId ?? null, error: ok ? null : (json.Message ?? json.message ?? `Hubtel error ${res.status}`) }
}

export async function initiateCheckout(p: { reference: string; amount: number; description: string; returnUrl: string; cancelUrl: string }) {
  const body = { totalAmount: p.amount, description: p.description.slice(0, 100), callbackUrl: callbackUrl(), returnUrl: p.returnUrl, cancellationUrl: p.cancelUrl, merchantAccountNumber: HUBTEL.merchantAccount, clientReference: p.reference }
  const res = await fetch(HUBTEL.checkoutUrl, { method: 'POST', headers: { Authorization: basic(HUBTEL.clientId, HUBTEL.clientSecret), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  const ok = res.ok && String(json.responseCode ?? json.ResponseCode) === '0000'
  return { ok, request: body, response: json, url: json?.data?.checkoutUrl ?? null, hubtelId: json?.data?.checkoutId ?? null, error: ok ? null : (json.message ?? json.Message ?? `Hubtel error ${res.status}`) }
}

export async function checkStatus(reference: string) {
  const res = await fetch(`${HUBTEL.statusUrl}/${HUBTEL.posSalesId}/status?clientReference=${encodeURIComponent(reference)}`, { headers: { Authorization: basic(HUBTEL.clientId, HUBTEL.clientSecret) } })
  const json = await res.json().catch(() => ({}))
  const d = json?.data ?? json?.Data ?? {}
  const status = String(d.status ?? d.Status ?? '').toLowerCase()
  return { known: res.ok && !!status, paid: ['paid', 'success', 'successful'].includes(status), failed: ['failed', 'cancelled', 'expired', 'refunded'].includes(status),
           amount: Number(d.amount ?? d.Amount ?? 0), fees: Number(d.charges ?? d.Charges ?? 0), hubtelId: String(d.transactionId ?? d.TransactionId ?? ''), payload: json }
}

/** Normalises the two callback shapes (Direct Receive Money and Online Checkout). */
export function parseCallback(body: Record<string, unknown>) {
  const data = (body.Data ?? body.data ?? body) as Record<string, unknown>
  const code = String(body.ResponseCode ?? body.responseCode ?? data.ResponseCode ?? '')
  const status = String(data.Status ?? body.Status ?? body.status ?? '').toLowerCase()
  const success = code === '0000' || ['success', 'paid', 'successful'].includes(status)
  return {
    reference: String(data.ClientReference ?? data.clientReference ?? body.ClientReference ?? ''),
    success,
    amount: Number(data.Amount ?? data.amount ?? data.AmountAfterCharges ?? 0),
    fees: Number(data.Charges ?? data.charges ?? 0),
    hubtelId: String(data.TransactionId ?? data.transactionId ?? data.CheckoutId ?? data.checkoutId ?? ''),
  }
}

export async function sendSmsLive(from: string, to: string, content: string) {
  const res = await fetch(HUBTEL.smsUrl, { method: 'POST', headers: { Authorization: basic(HUBTEL.smsClientId, HUBTEL.smsClientSecret), 'Content-Type': 'application/json' }, body: JSON.stringify({ From: from.slice(0, 11), To: to, Content: content }) })
  const json = await res.json().catch(() => ({}))
  const ok = res.ok && (json.status === 0 || json.Status === 0 || json.status === '0' || !!(json.messageId ?? json.MessageId))
  return { ok, providerId: String(json.messageId ?? json.MessageId ?? ''), cost: Number(json.rate ?? json.Rate ?? 0) || null, error: ok ? null : String(json.message ?? json.Message ?? `SMS error ${res.status}`) }
}
