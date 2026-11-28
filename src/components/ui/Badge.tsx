import type { ReactNode } from 'react'
import { t } from '@/lib/i18n'
import { cn } from './cn'

type Tone = 'gray' | 'green' | 'blue' | 'amber' | 'red' | 'purple' | 'teal'
const tones: Record<Tone, string> = {
  gray: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  green: 'bg-green-100 text-green-900',
  blue: 'bg-blue-100 text-blue-900',
  amber: 'bg-amber-100 text-amber-900',
  red: 'bg-red-100 text-red-900',
  purple: 'bg-purple-100 text-purple-900',
  teal: 'bg-teal-100 text-teal-900',
}

export function Badge({ tone = 'gray', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone], className)}>{children}</span>
}

const statusTone: Record<string, Tone> = {
  draft: 'gray', validated: 'blue', posted: 'green', cancelled: 'red', pending: 'amber', approved: 'green', rejected: 'red',
  received: 'amber', deposited: 'blue', cleared: 'green', bounced: 'red', replaced: 'purple', dispatched: 'blue', partially_received: 'amber',
  open: 'blue', closed: 'gray', in_progress: 'blue', awaiting_customer: 'amber', resolved: 'green', new: 'purple', accepted: 'blue', picking: 'blue',
  ready: 'teal', out_for_delivery: 'teal', completed: 'green', assigned: 'blue', in_transit: 'teal', delivered: 'teal', verified: 'green',
  on_road: 'green', available: 'green', off_road: 'red', in_maintenance: 'amber', on_job: 'blue', sent: 'blue', queued: 'gray', failed: 'red',
  dead: 'red', success: 'green', issued: 'blue', presented: 'amber', returned: 'red', locked: 'red', soft_closed: 'amber', voided: 'red',
  overdue: 'red', partially_paid: 'amber', paid: 'green', unpaid: 'amber', delivered_sms: 'green', expired: 'gray',
}

/** Status-coloured pill used in every list and document header. */
export function DocumentStatusPill({ status, className }: { status: string | null | undefined; className?: string }) {
  if (!status) return null
  return <Badge tone={statusTone[status] ?? 'gray'} className={className}>{t(`status.${status}`) === status ? status.replace(/_/g, ' ') : t(`status.${status}`)}</Badge>
}
