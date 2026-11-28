import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { useRealtime } from '@/hooks/useRealtime'
import { useSession } from '@/stores/session'
import { formatDateTime } from '@/lib/format'

export function NotificationBell() {
  const { app } = useSession()
  const [open, setOpen] = useState(false)
  const qc = useQueryClient()
  const uid = app?.profile?.id
  const { data = [] } = useQuery({
    queryKey: ['notifications', uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(20)
      if (error) throw error
      return data
    },
  })
  useRealtime('notifications', uid ? `user_id=eq.${uid}` : undefined, () => qc.invalidateQueries({ queryKey: ['notifications'] }), !!uid)
  const unread = data.filter((n) => !n.read_at).length
  return (
    <div className="relative">
      <button aria-label={`Notifications, ${unread} unread`} className="relative rounded-brand p-2 hover:bg-muted min-h-touch min-w-touch" onClick={() => setOpen((o) => !o)}>
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute right-1 top-1 rounded-full bg-red-700 px-1.5 text-[10px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-80 rounded-brand border border-border bg-white shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            <button className="text-xs text-primary hover:underline" onClick={async () => { await rpc('mark_notifications_read', {}); await qc.invalidateQueries({ queryKey: ['notifications'] }) }}>Mark all read</button>
          </div>
          <ul className="max-h-96 overflow-auto">
            {data.length === 0 && <li className="p-4 text-sm text-fg-muted">You are all caught up.</li>}
            {data.map((n) => (
              <li key={n.id} className={n.read_at ? '' : 'bg-primary/5'}>
                <Link to={n.link ?? '/app/notifications'} className="block px-3 py-2 hover:bg-muted" onClick={async () => { setOpen(false); if (!n.read_at) await rpc('mark_notifications_read', { p_ids: [n.id] }) }}>
                  <div className="text-sm font-medium">{n.title}</div>
                  {n.body && <div className="text-xs text-fg-muted">{n.body}</div>}
                  <div className="text-[10px] text-fg-muted">{formatDateTime(n.created_at)}</div>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/app/notifications" className="block border-t border-border px-3 py-2 text-center text-sm text-primary" onClick={() => setOpen(false)}>All notifications</Link>
        </div>
      )}
    </div>
  )
}
