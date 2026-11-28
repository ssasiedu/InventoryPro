// Runs the background jobs on demand: from pg_cron/external schedulers (service role, job "all" or a name),
// or from the app by staff who hold the job's permission (e.g. "Run due now" on recurring journals).
import { serve, json, HttpError } from '../_shared/http.ts'
import { adminClient, hasPerm, isServiceCall, requireCaller } from '../_shared/supabase.ts'
import { processQueue } from '../_shared/sms.ts'

const JOBS: Record<string, { fn?: string; perm: string }> = {
  cheque_due_alerts: { fn: 'run_cheque_due_alerts', perm: 'cheques.manage' },
  birthday_sms: { fn: 'run_birthday_sms', perm: 'sms.campaigns' },
  payment_reminders: { fn: 'run_payment_reminders', perm: 'sms.campaigns' },
  expiry_alerts: { fn: 'run_expiry_alerts', perm: 'fleet.edit' },
  attendance_close: { fn: 'auto_close_attendance', perm: 'hr.attendance.correct' },
  recurring_journals: { fn: 'run_recurring_journals', perm: 'finance.post' },
  auto_reversals: { fn: 'run_auto_reversals', perm: 'finance.post' },
  crm_reminders: { fn: 'run_crm_reminders', perm: 'crm.edit' },
  ticket_escalation: { fn: 'escalate_overdue_tickets', perm: 'tickets.respond' },
  scheduled_campaigns: { fn: 'run_scheduled_campaigns', perm: 'sms.campaigns' },
  sms_queue: { perm: 'sms.send' },
}
const DAILY = ['cheque_due_alerts', 'birthday_sms', 'payment_reminders', 'expiry_alerts', 'recurring_journals', 'auto_reversals']
const FREQUENT = ['crm_reminders', 'ticket_escalation', 'scheduled_campaigns', 'sms_queue']

serve(async (req, body) => {
  const job = String(body.job ?? '')
  const names = job === 'all' ? [...DAILY, ...FREQUENT] : job === 'daily' ? DAILY : job === 'frequent' ? FREQUENT : [job]
  if (!names.every((n) => JOBS[n])) throw new HttpError(400, `Unknown job ${job}`)
  if (!isServiceCall(req)) {
    if (names.length !== 1) throw new HttpError(403, 'Only the scheduler can run all jobs')
    const c = await requireCaller(req)
    if (!hasPerm(c, JOBS[names[0]].perm)) throw new HttpError(403, 'You do not have permission to run this job')
  }
  const admin = adminClient()
  const results: Record<string, unknown> = {}
  for (const n of names) {
    try {
      if (n === 'sms_queue') results[n] = await processQueue(admin, 100)
      else { const { data, error } = await admin.rpc(JOBS[n].fn!); if (error) throw new Error(error.message); results[n] = data }
    } catch (e) { results[n] = { error: e instanceof Error ? e.message : String(e) } }
  }
  return json(job === names[0] ? (results[job] as object ?? {}) : results)
})
