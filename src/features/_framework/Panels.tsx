import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/stores/session'
import { signedUrl, storagePath, uploadFile } from '@/lib/storage'
import { formatDateTime } from '@/lib/format'
import { Button, Card, FileUpload } from '@/components/ui'

/** Files and photos on any record (private bucket, signed URLs). */
export function AttachmentsPanel({ entityType, entityId, branchId }: { entityType: string; entityId: string; branchId: string | null }) {
  const bucket = 'attachments'
  const { app } = useSession()
  const qc = useQueryClient()
  const key = ['attachments', entityType, entityId]
  const { data = [] } = useQuery({
    queryKey: key,
    queryFn: async () => (await supabase.from('attachments').select('*').eq('entity_type', entityType).eq('entity_id', entityId).order('created_at')).data ?? [],
  })
  return (
    <Card title={`Attachments (${data.length})`} actions={
      <FileUpload multiple label="Add" onFiles={async (files) => {
        if (!app?.org) return
        for (const f of files) {
          const path = storagePath(app.org.id, branchId, entityType, f.name)
          await uploadFile(bucket, path, f)
          const { error } = await supabase.from('attachments').insert({ org_id: app.org.id, branch_id: branchId, entity_type: entityType, entity_id: entityId, bucket, path, file_name: f.name, mime_type: f.type, size_bytes: f.size })
          if (error) toast.error(error.message)
        }
        await qc.invalidateQueries({ queryKey: key })
      }} />
    }>
      {data.length === 0 ? <p className="text-sm text-fg-muted">No files yet.</p> : (
        <ul className="space-y-1 text-sm">
          {data.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{a.file_name}</span>
              <Button variant="ghost" size="sm" aria-label={`Download ${a.file_name}`} icon={<Download className="h-4 w-4" />}
                onClick={async () => window.open(await signedUrl(a.bucket as 'attachments', a.path), '_blank', 'noopener')} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Activity feed with comments and @mentions. */
export function CommentsPanel({ entityType, entityId, branchId }: { entityType: string; entityId: string; branchId: string | null }) {
  const { app } = useSession()
  const qc = useQueryClient()
  const [body, setBody] = useState('')
  const key = ['comments', entityType, entityId]
  const { data = [] } = useQuery({
    queryKey: key,
    queryFn: async () => (await supabase.from('comments').select('*').eq('entity_type', entityType).eq('entity_id', entityId).order('created_at')).data ?? [],
  })
  const { data: people = [] } = useQuery({ queryKey: ['profiles-mini'], staleTime: 600_000, queryFn: async () => (await supabase.from('profiles').select('id, full_name').eq('is_active', true)).data ?? [] })
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.full_name ?? 'Someone'
  const post = async () => {
    if (!body.trim() || !app?.org || !app.profile) return
    const mentions = people.filter((p) => body.includes(`@${p.full_name.split(' ')[0]}`)).map((p) => p.id)
    const { error } = await supabase.from('comments').insert({ org_id: app.org.id, branch_id: branchId, entity_type: entityType, entity_id: entityId, body: body.trim(), mentions, created_by: app.profile.id })
    if (error) return toast.error(error.message)
    setBody('')
    await qc.invalidateQueries({ queryKey: key })
  }
  return (
    <Card title="Comments">
      <ul className="mb-3 max-h-56 space-y-2 overflow-auto text-sm">
        {data.length === 0 && <li className="text-fg-muted">No comments yet. Type @Name to mention a colleague.</li>}
        {data.map((c) => (
          <li key={c.id}>
            <span className="font-medium">{nameOf(c.created_by)}</span> <span className="text-xs text-fg-muted">{formatDateTime(c.created_at)}</span>
            <div className="whitespace-pre-wrap">{c.body}</div>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className="input" aria-label="Add a comment" placeholder="Add a comment… @Akua" value={body} onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void post()} />
        <Button onClick={post}>Post</Button>
      </div>
    </Card>
  )
}

/** Who changed what, with before/after values. */
export function AuditPanel({ table, recordId }: { table: string; recordId: string }) {
  const { can } = useSession()
  const { data = [] } = useQuery({
    queryKey: ['audit', table, recordId],
    enabled: can('audit.view'),
    queryFn: async () => (await supabase.from('audit_log').select('*').eq('table_name', table).eq('record_id', recordId).order('at', { ascending: false }).limit(30)).data ?? [],
  })
  if (!can('audit.view')) return null
  return (
    <Card title="Audit log">
      <ul className="max-h-64 space-y-2 overflow-auto text-xs">
        {data.length === 0 && <li className="text-fg-muted">No changes recorded.</li>}
        {data.map((a) => (
          <li key={a.id}>
            <span className="font-semibold">{a.action}</span> · {formatDateTime(a.at)}
            {a.changed_fields && <div className="text-fg-muted">Changed: {a.changed_fields.join(', ')}</div>}
          </li>
        ))}
      </ul>
    </Card>
  )
}
