// Waybill link helpers.
//  action "upload": the driver opened the SMS link without signing in and uploads a POD signature/photo; the token
//                   is verified with job_for_driver() and the file is stored under <org>/<branch>/pod/<job>/ (private bucket).
//  action "resend": staff re-issue and SMS a fresh link (resend_waybill_link() checks fleet.edit).
import { serve, json, HttpError, requireString } from '../_shared/http.ts'
import { adminClient, requireCaller } from '../_shared/supabase.ts'

const MAX_BYTES = 6 * 1024 * 1024
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']

serve(async (req, body) => {
  const action = String(body.action ?? '')
  if (action === 'resend') {
    const c = await requireCaller(req)
    const { data, error } = await c.client.rpc('resend_waybill_link', { p_job: requireString(body.job_id, 'job_id') })
    if (error) throw new HttpError(400, error.message)
    return json(data)
  }
  if (action !== 'upload') throw new HttpError(400, 'Unknown action')
  const token = requireString(body.token, 'token')
  const type = String(body.content_type ?? 'application/octet-stream')
  if (!TYPES.includes(type)) throw new HttpError(400, 'Only photos and PDF files can be uploaded')
  const bytes = Uint8Array.from(atob(requireString(body.data, 'data')), (ch) => ch.charCodeAt(0))
  if (bytes.byteLength > MAX_BYTES) throw new HttpError(413, 'File is too large (max 6 MB)')
  const admin = adminClient()
  const { data: job, error } = await admin.rpc('job_for_driver', { p_job: null, p_token: token })
  if (error || !job) throw new HttpError(403, 'This waybill link has expired')
  const j = job as { id: string; org_id: string; branch_id: string; status: string }
  if (!['accepted', 'in_transit', 'delivered'].includes(j.status)) throw new HttpError(400, 'Start the trip first')
  const name = String(body.name ?? 'file').replace(/[^\w.-]+/g, '_').slice(0, 80)
  const path = `${j.org_id}/${j.branch_id}/pod/${j.id}/${Date.now()}-${name}`
  const up = await admin.storage.from('signatures').upload(path, bytes, { contentType: type, upsert: false })
  if (up.error) throw new HttpError(500, up.error.message)
  return json({ path })
})
