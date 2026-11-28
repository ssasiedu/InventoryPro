import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useSession, useWorkingBranch } from '@/stores/session'
import { db } from '@/lib/supabase'
import { friendlyError } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { Button, ConfirmDialog, DataTable, Drawer, EmptyState, PageHeader } from '@/components/ui'
import { ResourceForm } from './ResourceForm'
import type { ResourceConfig, Row } from './types'

/** Generic list + create/edit drawer for master data, driven by a ResourceConfig. */
export function ResourcePage({ config }: { config: ResourceConfig }) {
  const { can, branchId, app } = useSession()
  const workingBranch = useWorkingBranch()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [editing, setEditing] = useState<Row | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const canEdit = !config.editPerm || can(config.editPerm)
  const fetcher = useMemo(
    () => tableFetcher<Row>({ from: config.from, select: config.select, search: config.search, branchCol: config.branchCol, branchId, base: config.base, filterMap: config.filterMap, defaultSort: config.defaultSort }),
    [config, branchId],
  )
  if (config.viewPerm && !can(config.viewPerm)) return <EmptyState title="No access" message="You do not have permission to view this list." />

  const save = async (values: Row) => {
    setSaving(true)
    try {
      const table = config.writeTable ?? config.from
      let payload = config.transform ? config.transform(values) : values
      if (editing?.id) {
        const { error } = await db.from(table).update(payload).eq('id', editing.id)
        if (error) throw error
      } else {
        payload = { ...(config.defaults?.() ?? {}), ...payload }
        if (!config.noOrg) payload.org_id = app?.org?.id
        if (config.branchField && !payload[config.branchField]) payload[config.branchField] = workingBranch
        const { error } = await db.from(table).insert(payload)
        if (error) throw error
      }
      toast.success(`${config.singular} saved`)
      setEditing(null)
      await qc.invalidateQueries({ queryKey: ['dt', config.key] })
    } catch (e) {
      toast.error(friendlyError(e as { message: string; code?: string }))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!editing?.id) return
    const { error } = await db.from(config.writeTable ?? config.from).delete().eq('id', editing.id)
    if (error) toast.error(friendlyError(error))
    else {
      toast.success(`${config.singular} deleted`)
      setEditing(null)
      setConfirmDelete(false)
      await qc.invalidateQueries({ queryKey: ['dt', config.key] })
    }
  }

  const openNew = () => (config.newLink ? navigate(config.newLink) : setEditing({}))
  return (
    <div>
      <PageHeader title={config.title} subtitle={config.description}
        actions={canEdit && (config.fields || config.newLink) ? <Button icon={<Plus className="h-4 w-4" />} onClick={openNew}>New {config.singular.toLowerCase()}</Button> : undefined} />
      <DataTable<Row>
        id={config.key}
        columns={config.columns}
        fetcher={fetcher}
        queryKey={[branchId]}
        filters={config.filters}
        exportName={config.title}
        defaultSort={config.defaultSort}
        toolbar={config.toolbar}
        emptyTitle={config.emptyTitle ?? `No ${config.title.toLowerCase()} yet`}
        emptyAction={canEdit && (config.fields || config.newLink) ? <Button onClick={openNew}>Create the first one</Button> : undefined}
        rowLink={config.rowLink}
        onRowClick={config.rowLink ? undefined : config.fields ? (r) => setEditing(r) : undefined}
      />
      {config.fields && editing && (
        <Drawer open={!!editing} onClose={() => setEditing(null)} title={editing.id ? `Edit ${config.singular.toLowerCase()}` : `New ${config.singular.toLowerCase()}`}
          footer={<>
            {editing.id && config.deletable && canEdit && <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirmDelete(true)}>Delete</Button>}
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            {canEdit && <Button type="submit" form={`form-${config.key}`} loading={saving}>Save</Button>}
          </>}>
          <ResourceForm formId={`form-${config.key}`} fields={config.fields} initial={editing} onSubmit={save} disabled={!canEdit} />
        </Drawer>
      )}
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={remove} danger title={`Delete ${config.singular.toLowerCase()}?`} message="This cannot be undone." confirmLabel="Delete" />
    </div>
  )
}
