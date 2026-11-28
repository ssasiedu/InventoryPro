import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Printer, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useSession, useWorkingBranch } from '@/stores/session'
import { db } from '@/lib/supabase'
import { asPosting, friendlyError, rpc, type RpcName } from '@/lib/rpc'
import { tableFetcher, searchTable } from '@/lib/table'
import { formatMoney, mulQty, sum, toPesewas } from '@/lib/money'
import { formatDate } from '@/lib/format'
import { publicImageUrl } from '@/lib/storage'
import { Button, Card, Combobox, ConfirmDialog, DataTable, DocumentStatusPill, EmptyState, PageHeader, PrintDialog, Select, SkeletonRows, type Column, type FilterDef, type PrintDoc } from '@/components/ui'
import { ResourceForm, toApiValues } from './ResourceForm'
import type { FieldSpec, Q, Row } from './types'
import { AttachmentsPanel, CommentsPanel, AuditPanel } from './Panels'

export type LineFieldType = 'product' | 'bin' | 'account' | 'qty' | 'money' | 'cost' | 'number' | 'text' | 'select' | 'sign' | 'serials' | 'hidden'

export interface LineField {
  name: string
  label: string
  type: LineFieldType
  options?: { value: string; label: string }[]
  width?: string
  /** for bins: which header column gives the branch (default branch_id) */
  branchFrom?: string
  required?: boolean
  readOnlyWhen?: (doc: Row) => boolean
}

export interface DocAction {
  label: string
  rpc: RpcName
  args: (doc: Row) => Record<string, unknown>
  when: (doc: Row) => boolean
  perm?: string
  variant?: 'primary' | 'outline' | 'danger' | 'secondary'
  confirm?: string
  /** asks for a reason and passes it as this argument */
  reasonArg?: string
  success?: string
}

export interface DocConfig {
  key: string
  title: string
  singular: string
  basePath: string
  table: string
  linesTable?: string
  fk?: string
  listSelect?: string
  listColumns: Column<Row>[]
  listFilters?: FilterDef[]
  listBase?: (q: Q) => Q
  search?: string[]
  branchCol?: string
  /** branch-scope the list on these columns (OR), e.g. transfers visible to sending and receiving branch */
  branchOr?: string[]
  headerFields: FieldSpec[]
  lineFields?: LineField[]
  newDefaults?: (branchId: string | null) => Row
  editable: (doc: Row) => boolean
  actions: DocAction[]
  viewPerm?: string
  editPerm?: string
  totals?: (lines: Row[], doc: Row) => ReactNode
  validateLines?: (lines: Row[], doc: Row) => string | null
  print?: (doc: Row, lines: Row[]) => (Omit<PrintDoc, 'company'> & { company?: PrintDoc['company'] }) | null
  printDocType?: string
  extra?: (doc: Row, lines: Row[], reload: () => void) => ReactNode
  entityType?: string
  /** lines table has a line_no column (default true) */
  lineNo?: boolean
  /** values for line columns that the grid does not show (applied when empty) */
  lineDefaults?: (doc: Row) => Row
  statusOf?: (doc: Row) => string
  docNoOf?: (doc: Row) => string
}

const STATUS_FILTER: FilterDef = {
  key: 'status', label: 'Status', type: 'select',
  options: ['draft', 'validated', 'posted', 'cancelled'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })),
}

export function DocList({ config }: { config: DocConfig }) {
  const { branchId, can } = useSession()
  const navigate = useNavigate()
  const fetcher = useMemo(
    () => tableFetcher<Row>({
      from: config.table, select: config.listSelect, search: config.search ?? ['doc_no'],
      branchCol: config.branchOr ? null : config.branchCol ?? 'branch_id', branchId,
      base: (q) => {
        let x = config.listBase ? config.listBase(q) : q
        if (config.branchOr && branchId) x = x.or(config.branchOr.map((c) => `${c}.eq.${branchId}`).join(','))
        return x
      },
      defaultSort: { key: 'created_at', dir: 'desc' },
    }),
    [config, branchId],
  )
  if (config.viewPerm && !can(config.viewPerm)) return <EmptyState title="No access" />
  return (
    <div>
      <PageHeader title={config.title}
        actions={(!config.editPerm || can(config.editPerm)) && <Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${config.basePath}/new`)}>New {config.singular.toLowerCase()}</Button>} />
      <DataTable<Row> id={config.key} columns={config.listColumns} fetcher={fetcher} queryKey={[branchId]} filters={config.listFilters ?? [STATUS_FILTER]}
        exportName={config.title} rowLink={(r) => `${config.basePath}/${r.id as string}`}
        emptyAction={<Button onClick={() => navigate(`${config.basePath}/new`)}>New {config.singular.toLowerCase()}</Button>} />
    </div>
  )
}

/** Header + lines document screen with the standard status bar: Save draft / Validate / Post / Print / More. */
export function DocEditor({ config }: { config: DocConfig }) {
  const { id } = useParams()
  const isNew = id === 'new'
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { app, can, branchId } = useSession()
  const working = useWorkingBranch()
  const [lines, setLines] = useState<Row[]>([])
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [pending, setPending] = useState<DocAction | null>(null)
  const [printOpen, setPrintOpen] = useState(false)

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['doc', config.key, id],
    enabled: !isNew,
    queryFn: async () => {
      const { data: doc, error } = await db.from(config.table).select('*').eq('id', id).maybeSingle()
      if (error) throw error
      let ls: Row[] = []
      if (config.linesTable && config.fk) {
        const r = await db.from(config.linesTable).select('*').eq(config.fk, id).order(config.lineNo === false ? 'id' : 'line_no')
        ls = (r.data ?? []) as Row[]
      }
      return { doc: doc as Row | null, lines: ls }
    },
  })
  const doc: Row = useMemo(() => (isNew ? { ...(config.newDefaults?.(working) ?? {}), branch_id: working, status: 'draft' } : data?.doc ?? {}), [isNew, data, working, config])
  useEffect(() => {
    if (data?.lines) setLines(data.lines)
    else if (isNew) setLines([])
  }, [data, isNew])

  const editable = isNew || config.editable(doc)
  const canEdit = !config.editPerm || can(config.editPerm)
  const status = config.statusOf ? config.statusOf(doc) : String(doc.status ?? 'draft')
  const docNo = config.docNoOf ? config.docNoOf(doc) : (doc.doc_no as string) || (isNew ? 'New' : 'Draft')

  const saveDraft = async (header: Row) => {
    const err = config.validateLines?.(lines, doc)
    if (err) return toast.error(err)
    setSaving(true)
    try {
      let docId = id as string
      if (isNew) {
        const payload = { ...(config.newDefaults?.(working) ?? {}), ...header, org_id: app?.org?.id, branch_id: header.branch_id ?? working }
        const { data: created, error } = await db.from(config.table).insert(payload).select('id').single()
        if (error) throw error
        docId = (created as Row).id as string
      } else {
        const { error } = await db.from(config.table).update(header).eq('id', id)
        if (error) throw error
      }
      if (config.linesTable && config.fk && config.lineFields) {
        await db.from(config.linesTable).delete().eq(config.fk, docId)
        const rows = lines
          .filter((l) => config.lineFields!.some((f) => f.required && l[f.name]))
          .map((l, i) => {
            const r: Row = { org_id: app?.org?.id, [config.fk!]: docId, ...(config.lineNo === false ? {} : { line_no: i + 1 }) }
            for (const f of config.lineFields!) {
              const v = l[f.name]
              r[f.name] = v === '' || v === undefined ? (f.type === 'serials' ? [] : f.type === 'sign' ? 1 : null) : v
            }
            for (const [k, v] of Object.entries(config.lineDefaults?.({ ...doc, ...header, id: docId }) ?? {})) if (r[k] === null || r[k] === undefined) r[k] = v
            return r
          })
        if (rows.length) {
          const { error } = await db.from(config.linesTable).insert(rows)
          if (error) throw error
        }
      }
      toast.success('Draft saved')
      await qc.invalidateQueries({ queryKey: ['dt', config.key] })
      if (isNew) navigate(`${config.basePath}/${docId}`, { replace: true })
      else await refetch()
    } catch (e) {
      toast.error(friendlyError(e as { message: string; code?: string }))
    } finally {
      setSaving(false)
    }
  }

  const run = async (a: DocAction, reason?: string) => {
    setBusy(a.label)
    try {
      const args = { ...a.args(doc), ...(a.reasonArg ? { [a.reasonArg]: reason } : {}) }
      const res = asPosting(await rpc(a.rpc, args as never))
      if (res && typeof res === 'object' && res.status === 'approval_required') {
        toast.warning(`${res.message ?? 'Approval required'} – sent to an approver`)
      } else toast.success(a.success ?? `${a.label} done`)
      setPending(null)
      await refetch()
      await qc.invalidateQueries({ queryKey: ['dt', config.key] })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  if (!isNew && isLoading) return <SkeletonRows rows={10} />
  if (!isNew && !data?.doc) return <EmptyState title={`${config.singular} not found`} action={<Link to={config.basePath} className="text-primary">Back to list</Link>} />
  const printSpec = config.print?.(doc, lines) ?? null
  const printable: PrintDoc | null = printSpec ? { company: { name: app?.org?.trading_name ?? app?.org?.legal_name ?? '', tin: app?.org?.tin, logo: app?.org?.logo_light_path, phone: app?.org?.phone, address: app?.org?.registered_address, bank: app?.org?.bank_details, momo: app?.org?.momo_details }, ...printSpec } : null
  const formId = `doc-${config.key}`

  return (
    <div className="space-y-4 pb-24">
      <PageHeader title={`${config.singular} ${docNo}`} crumbs={[{ label: config.title, to: config.basePath }, { label: docNo }]} status={<DocumentStatusPill status={status} />} />
      <Card>
        <ResourceForm key={`${id}-${String(doc.updated_at ?? '')}`} formId={formId} fields={config.headerFields} initial={doc} disabled={!editable || !canEdit}
          onSubmit={(v) => saveDraft(v)} />
      </Card>

      {config.lineFields && (
        <Card title="Lines" actions={editable && canEdit && <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setLines((ls) => [...ls, {}])}>Add line</Button>} bodyClassName="p-0">
          <LinesGrid fields={config.lineFields.filter((f) => f.type !== 'hidden')} lines={lines} setLines={setLines} doc={doc} editable={editable && canEdit} branchFallback={branchId} />
          {config.totals && <div className="border-t border-border p-4">{config.totals(lines, doc)}</div>}
        </Card>
      )}

      {config.extra?.(doc, lines, () => void refetch())}

      {!isNew && (
        <div className="grid gap-4 lg:grid-cols-3">
          <AttachmentsPanel entityType={config.entityType ?? config.table} entityId={id as string} branchId={(doc.branch_id as string) ?? null} />
          <CommentsPanel entityType={config.entityType ?? config.table} entityId={id as string} branchId={(doc.branch_id as string) ?? null} />
          <AuditPanel table={config.table} recordId={id as string} />
        </div>
      )}

      {/* status bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white/95 px-4 py-3 backdrop-blur lg:left-64 dark:bg-slate-900/95 no-print">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-sm text-fg-muted">{doc.created_at ? `Created ${formatDate(doc.created_at as string)}` : 'Not saved yet'}</span>
          {editable && canEdit && <Button type="submit" form={formId} variant="outline" icon={<Save className="h-4 w-4" />} loading={saving}>Save draft</Button>}
          {!isNew && config.actions.filter((a) => a.when(doc) && (!a.perm || can(a.perm))).map((a) => (
            <Button key={a.label} variant={a.variant ?? 'primary'} loading={busy === a.label}
              onClick={() => (a.confirm || a.reasonArg ? setPending(a) : run(a))}>{a.label}</Button>
          ))}
          {printable && !isNew && <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => setPrintOpen(true)}>Print</Button>}
        </div>
      </div>
      {pending && (
        <ConfirmDialog open onClose={() => setPending(null)} title={pending.label} message={pending.confirm ?? `${pending.label} ${config.singular.toLowerCase()} ${docNo}?`}
          requireReason={!!pending.reasonArg} danger={pending.variant === 'danger'} loading={busy === pending.label} confirmLabel={pending.label}
          onConfirm={(reason) => run(pending, reason)} />
      )}
      {printable && <PrintDialog open={printOpen} onClose={() => setPrintOpen(false)} doc={printable} docType={config.printDocType ?? config.key} branchId={(doc.branch_id as string) ?? null} />}
    </div>
  )
}

function LinesGrid({ fields, lines, setLines, doc, editable, branchFallback }: { fields: LineField[]; lines: Row[]; setLines: (f: (l: Row[]) => Row[]) => void; doc: Row; editable: boolean; branchFallback: string | null }) {
  const set = (i: number, patch: Row) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  if (lines.length === 0) return <EmptyState title="No lines yet" message={editable ? 'Add a line to start.' : undefined} />
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-muted text-left text-xs uppercase text-fg-muted">
          <tr>
            <th className="w-8 px-2 py-2">#</th>
            {fields.map((f) => <th key={f.name} className={`px-2 py-2 ${['qty', 'money', 'cost', 'number'].includes(f.type) ? 'text-right' : ''}`} style={{ width: f.width }}>{f.label}</th>)}
            {editable && <th className="w-10" />}
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} className="border-t border-border align-top">
              <td className="px-2 py-2 text-fg-muted">{i + 1}</td>
              {fields.map((f) => (
                <td key={f.name} className="px-2 py-1">
                  <LineCell field={f} line={l} doc={doc} editable={editable && !(f.readOnlyWhen?.(doc) ?? false)} branchFallback={branchFallback} onChange={(patch) => set(i, patch)} />
                </td>
              ))}
              {editable && (
                <td className="px-1 py-1">
                  <Button variant="ghost" size="sm" aria-label={`Remove line ${i + 1}`} icon={<Trash2 className="h-4 w-4" />} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LineCell({ field: f, line, doc, editable, onChange, branchFallback }: { field: LineField; line: Row; doc: Row; editable: boolean; onChange: (p: Row) => void; branchFallback: string | null }) {
  const branch = (doc[f.branchFrom ?? 'branch_id'] as string) ?? branchFallback
  const v = line[f.name]
  const bins = useQuery({
    queryKey: ['bins', branch],
    enabled: f.type === 'bin' && !!branch,
    staleTime: 300_000,
    queryFn: async () => {
      const { data } = await db.from('bins').select('id, code, description, bin_type').eq('branch_id', branch).eq('is_active', true).order('code')
      return (data ?? []) as Row[]
    },
  })
  if (f.type === 'product') {
    return (
      <ProductPicker value={(v as string) ?? null} label={(line.__product_label as string) ?? undefined} disabled={!editable}
        onPick={(p) => onChange({ [f.name]: p?.id ?? null, __product_label: p ? `${p.sku} – ${p.name}` : undefined, ...(p && 'unit_cost' in line === false ? { unit_cost: p.last_cost ?? p.avg_cost } : {}), ...(p ? { tax_class: p.tax_class, description: line.description ?? p.name } : {}) })} />
    )
  }
  if (f.type === 'account') {
    return (
      <Combobox value={(v as string) ?? null} disabled={!editable} queryKey="accounts-postable" placeholder="Account"
        onChange={(val) => onChange({ [f.name]: val })}
        search={async (q) => (await searchTable('accounts', ['code', 'name'], q, 'id, code, name', 25, (x) => x.eq('is_postable', true).eq('is_active', true).order('code')))
          .map((a) => ({ value: String(a.id), label: `${String(a.code)} ${String(a.name)}` }))} />
    )
  }
  if (f.type === 'bin') {
    return <Select aria-label={f.label} disabled={!editable} value={(v as string) ?? ''} placeholder="—" onChange={(e) => onChange({ [f.name]: e.target.value || null })}
      options={(bins.data ?? []).map((b) => ({ value: String(b.id), label: `${String(b.code)} · ${String(b.description ?? b.bin_type)}` }))} />
  }
  if (f.type === 'select' || f.type === 'sign') {
    const options = f.type === 'sign' ? [{ value: '1', label: '+ Add' }, { value: '-1', label: '− Remove' }] : f.options ?? []
    return <Select aria-label={f.label} disabled={!editable} value={v === undefined || v === null ? (f.type === 'sign' ? '1' : '') : String(v)} options={options}
      onChange={(e) => onChange({ [f.name]: f.type === 'sign' ? Number(e.target.value) : e.target.value })} />
  }
  if (f.type === 'serials') {
    const arr = (v as string[] | undefined) ?? []
    return <input aria-label={f.label} className="input" disabled={!editable} placeholder="Comma-separated" value={arr.join(', ')}
      onChange={(e) => onChange({ [f.name]: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
  }
  const numeric = ['qty', 'money', 'cost', 'number'].includes(f.type)
  return <input aria-label={f.label} className={`input ${numeric ? 'text-right tabular-nums' : ''}`} inputMode={numeric ? 'decimal' : undefined} disabled={!editable}
    value={v === null || v === undefined ? '' : String(v)} onChange={(e) => onChange({ [f.name]: e.target.value })} />
}

export interface ProductPick {
  id: string
  sku: string
  name: string
  avg_cost: number
  last_cost: number | null
  tax_class: string
  is_serial_tracked: boolean
  thumb_path: string | null
  general_price?: number | null
}

export function ProductPicker({ value, label, onPick, disabled, autoFocus }: { value: string | null; label?: string; onPick: (p: ProductPick | null) => void; disabled?: boolean; autoFocus?: boolean }) {
  const lbl = useQuery({
    queryKey: ['product-label', value],
    enabled: !!value && !label,
    staleTime: 300_000,
    queryFn: async () => {
      const { data } = await db.from('products').select('sku, name').eq('id', value).maybeSingle()
      return data ? `${(data as Row).sku as string} – ${(data as Row).name as string}` : ''
    },
  })
  return (
    <Combobox value={value} valueLabel={label ?? lbl.data} disabled={disabled} autoFocus={autoFocus} queryKey="product-picker" placeholder="Name, SKU or barcode"
      onChange={(_, item) => onPick((item?.data as unknown as ProductPick) ?? null)}
      search={async (q) => {
        const barcode = /^\d{8,14}$/.test(q.trim())
        let rows: Row[]
        if (barcode) {
          const { data } = await db.from('product_barcodes').select('products(*)').eq('barcode', q.trim()).limit(1)
          rows = ((data ?? []) as Row[]).map((r) => r.products as Row).filter(Boolean)
        } else {
          rows = await searchTable('v_product_list', ['name', 'sku', 'brand'], q, '*', 20, (x) => x.eq('is_active', true).order('name'))
        }
        return rows.map((p) => ({
          value: String(p.id), label: `${String(p.sku)} – ${String(p.name)}`, sublabel: p.general_price ? `General ${formatMoney(String(p.general_price))}` : String(p.category_name ?? ''),
          image: publicImageUrl(p.thumb_path as string | null), data: p,
        }))
      }} />
  )
}

/** Totals for cost-based lines (PO, GRN, bills): Σ qty × cost. */
export function costTotal(lines: Row[], qtyKey = 'qty', costKey = 'unit_cost') {
  return sum(lines.map((l) => (l[qtyKey] && l[costKey] ? mulQty(toPesewas(String(l[costKey])), String(l[qtyKey])) : 0n)))
}

export { toApiValues }
