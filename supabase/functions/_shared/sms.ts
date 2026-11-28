// SMS queue processor: claims a batch with SKIP LOCKED in SQL, sends through the provider, records the result.
// Retries with back-off and dead-lettering live in sms_mark_result().
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4'
import { HUBTEL, hubtelMode, sendSmsLive } from './hubtel.ts'
import { getSetting } from './supabase.ts'

interface QueueRow { id: string; org_id: string; to_phone: string; message: string; segments: number }

export async function processQueue(admin: SupabaseClient, limit = 50): Promise<{ sent: number; failed: number }> {
  const { data, error } = await admin.rpc('sms_claim_batch', { p_limit: limit })
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as QueueRow[]
  let sent = 0, failed = 0
  const modeCache = new Map<string, { mode: 'live' | 'mock'; sender: string; price: number }>()
  for (const r of rows) {
    let cfg = modeCache.get(r.org_id)
    if (!cfg) {
      const h = await getSetting<{ sender_id?: string }>(admin, r.org_id, 'hubtel', {})
      cfg = { mode: await hubtelMode(admin, r.org_id), sender: h.sender_id || HUBTEL.smsSender || 'InventoryPro', price: Number(await getSetting(admin, r.org_id, 'sms_cost_per_segment', 0.035)) }
      modeCache.set(r.org_id, cfg)
    }
    let ok = true, providerId = `mock-${crypto.randomUUID()}`, cost: number | null = Number((cfg.price * r.segments).toFixed(4)), err: string | null = null
    if (cfg.mode === 'live') {
      try {
        const res = await sendSmsLive(cfg.sender, r.to_phone, r.message)
        ok = res.ok; providerId = res.providerId; err = res.error; if (res.cost) cost = res.cost
      } catch (e) { ok = false; err = e instanceof Error ? e.message : String(e) }
    } else {
      console.log(`[mock sms] to ${r.to_phone}: ${r.message}`)
    }
    await admin.rpc('sms_mark_result', { p_id: r.id, p_ok: ok, p_provider_id: providerId, p_cost: ok ? cost : null, p_error: err })
    if (ok) sent++; else failed++
  }
  return { sent, failed }
}
