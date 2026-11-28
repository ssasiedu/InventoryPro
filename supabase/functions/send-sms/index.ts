// Sends queued SMS. Called every minute by pg_cron (service role) and by staff with sms.send ("send test" buttons).
import { serve, json, HttpError } from '../_shared/http.ts'
import { adminClient, hasPerm, isServiceCall, requireCaller } from '../_shared/supabase.ts'
import { processQueue } from '../_shared/sms.ts'

serve(async (req, body) => {
  if (!isServiceCall(req)) {
    const c = await requireCaller(req)
    if (!hasPerm(c, 'sms.send')) throw new HttpError(403, 'You do not have permission to send SMS')
  }
  const batch = Math.min(Number(body.batch ?? 50) || 50, 200)
  return json(await processQueue(adminClient(), batch))
})
