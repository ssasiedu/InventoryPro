import type { ReactNode } from 'react'
import { Inbox } from 'lucide-react'

export function EmptyState({ title, message, action, icon }: { title: string; message?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <div className="text-fg-muted">{icon ?? <Inbox className="h-10 w-10" aria-hidden />}</div>
      <h3 className="font-semibold">{title}</h3>
      {message && <p className="max-w-md text-sm text-fg-muted">{message}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
