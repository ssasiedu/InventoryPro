import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { MapPin, Send } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { searchTable } from '@/lib/table'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, formatDateTime, todayIso } from '@/lib/format'
import { signedUrl } from '@/lib/storage'
import { displayGhPhone } from '@/lib/phone'
import { Badge, Button, Card, Combobox, DefinitionList, DocumentStatusPill } from '@/components/ui'
import { DocEditor, DocList, type DocConfig } from '@/features/_framework/DocEditor'
import type { Row } from '@/features/_framework/types'

const JOB_TYPES = [{ value: 'delivery', label: 'Delivery to customer' }, { value: 'pickup', label: 'Pickup from vendor' }, { value: 'transfer', label: 'Inter-branch transfer' }, { value: 'other', label: 'Other' }]

function useJobConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'jobs', title: 'Job orders', singular: 'Job order', basePath: '/app/fleet/jobs', table: 'job_orders', linesTable: 'job_order_items', fk: 'job_id', lineNo: false,
    listSelect: '*, drivers(full_name), vehicles(registration_no), customers(display_name)', search: ['doc_no', 'destination', 'origin', 'contact_name'], branchCol: 'branch_id', viewPerm: 'fleet.view', editPerm: 'fleet.edit', entityType: 'job_order',
    listColumns: [
      { key: 'doc_no', header: 'Job', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, { key: 'job_type', header: 'Type', cell: (r) => <Badge>{String(r.job_type)}</Badge> },
      { key: 'route', header: 'Route', cell: (r) => `${String(r.origin ?? '')} → ${String(r.destination ?? '')}`, mobile: 'subtitle' }, { key: 'scheduled_at', header: 'Scheduled', sortable: true, cell: (r) => formatDateTime(r.scheduled_at as string) },
      { key: 'driver', header: 'Driver', cell: (r) => String((r.drivers as Row | null)?.full_name ?? '—') }, { key: 'vehicle', header: 'Vehicle', cell: (r) => String((r.vehicles as Row | null)?.registration_no ?? '—') },
      { key: 'driver_amount', header: 'Driver pay', align: 'right', cell: (r) => formatMoney(String(r.driver_amount ?? 0)) }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' },
    ],
    listFilters: [{ key: 'status', label: 'Status', type: 'select', options: ['draft', 'assigned', 'accepted', 'in_transit', 'delivered', 'verified', 'cancelled'].map((s) => ({ value: s, label: s.replace('_', ' ') })) }, { key: 'job_type', label: 'Type', type: 'select', options: JOB_TYPES }],
    headerFields: [
      { name: 'job_type', label: 'Job type', type: 'select', required: true, options: JOB_TYPES }, { name: 'scheduled_at', label: 'Scheduled date', type: 'date' },
      { name: 'customer_id', label: 'Customer', type: 'lookup', lookup: { table: 'customers', label: 'display_name', search: ['display_name', 'code', 'phone'] } },
      { name: 'origin', label: 'Origin', type: 'text', required: true }, { name: 'destination', label: 'Destination', type: 'text', required: true },
      { name: 'origin_zone', label: 'Origin zone', type: 'text' }, { name: 'dest_zone', label: 'Destination zone', type: 'text' }, { name: 'distance_km', label: 'Distance (km)', type: 'number' },
      { name: 'contact_name', label: 'Contact at destination', type: 'text' }, { name: 'contact_phone', label: 'Contact phone', type: 'phone' },
      { name: 'invoice_id', label: 'Invoice', type: 'lookup', lookup: { table: 'sales_invoices', label: (r) => String(r.doc_no ?? ''), search: ['doc_no'], base: (q) => q.eq('status', 'posted'), branchCol: 'branch_id' } },
      { name: 'fuel_allocated_l', label: 'Fuel allocated (litres)', type: 'qty' },
      { name: 'driver_amount', label: 'Driver amount (blank = rate card)', type: 'money', perm: 'fleet.rate_override' }, { name: 'override_reason', label: 'Reason for overriding the rate card', type: 'text', perm: 'fleet.rate_override', showIf: (v) => Boolean(v.driver_amount) },
      { name: 'customer_charge', label: 'Charge to customer', type: 'money' }, { name: 'instructions', label: 'Instructions for the driver', type: 'textarea', span: 3 },
    ],
    lineFields: [{ name: 'product_id', label: 'Product', type: 'product', width: 'min-w-[220px]' }, { name: 'description', label: 'Description', type: 'text', required: true }, { name: 'qty', label: 'Qty', type: 'qty', required: true }],
    newDefaults: () => ({ job_type: 'delivery', scheduled_at: todayIso() }),
    editable: (d) => ['draft', 'assigned'].includes((d.status as string) ?? 'draft'),
    actions: [
      { label: 'Verify delivery', rpc: 'verify_job', args: (d) => ({ p_job: d.id }), when: (d) => d.status === 'delivered', perm: 'fleet.jobs.verify', success: 'Verified – driver earning recorded for the next payout' },
      { label: 'Cancel', rpc: 'cancel_document', args: (d) => ({ p_table: 'job_orders', p_id: d.id }), reasonArg: 'p_reason', when: (d) => ['draft', 'assigned', 'accepted'].includes(d.status as string), variant: 'danger', confirm: 'Cancel this job?' },
    ],
    extra: (doc, _l, reload) => <JobPanel doc={doc} reload={reload} />,
    print: (d, lines) => ({ title: 'Waybill / Job Order', docNo: String(d.doc_no ?? ''), date: String(d.scheduled_at ?? '').slice(0, 10), party: { label: 'Deliver to', name: `${String(d.contact_name ?? '')} ${String(d.contact_phone ?? '')}`, address: String(d.destination ?? '') }, extraMeta: [{ label: 'From', value: String(d.origin ?? '') }], lines: lines.map((l) => ({ description: String(l.description), qty: String(l.qty), amount: '' })), totals: { grandTotal: '' }, signatures: ['Driver', 'Received by (name & signature)'] }),
    printDocType: 'waybill',
  }), [])
}

function JobPanel({ doc, reload }: { doc: Row; reload: () => void }) {
  const { can } = useSession()
  const [driver, setDriver] = useState<string | null>((doc.driver_id as string) ?? null)
  const [vehicle, setVehicle] = useState<string | null>((doc.vehicle_id as string) ?? null)
  const [busy, setBusy] = useState(false)
  const { data: pod } = useQuery({ queryKey: ['pod', doc.id], enabled: !!doc.id && ['delivered', 'verified'].includes(doc.status as string), queryFn: async () => (await supabase.from('proof_of_delivery').select('*').eq('job_id', doc.id as string).maybeSingle()).data })
  const { data: waybills = [] } = useQuery({ queryKey: ['waybills', doc.id], enabled: !!doc.id, queryFn: async () => (await supabase.from('waybills').select('id, doc_no, token_expires_at, opened_at, driver_accepted_at, signed_pdf_path').eq('job_id', doc.id as string).order('created_at')).data ?? [] })
  if (!doc.id) return null
  const status = doc.status as string
  const openFile = async (bucket: 'signatures' | 'attachments', path: string) => window.open(await signedUrl(bucket, path), '_blank', 'noopener')
  return (
    <div className="space-y-4">
      {['draft', 'assigned'].includes(status) && can('fleet.edit') && (
        <Card title={status === 'draft' ? 'Assign driver and vehicle' : 'Re-assign'}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Combobox label="Driver" value={driver} onChange={setDriver} queryKey="drivers-active" search={async (q) => (await searchTable('drivers', ['full_name', 'phone', 'licence_no'], q, 'id, full_name, phone, licence_expiry', 20, (x) => x.eq('status', 'active'))).map((d) => ({ value: String(d.id), label: String(d.full_name), sublabel: `licence to ${formatDate(d.licence_expiry as string)}` }))} />
            <Combobox label="Vehicle" value={vehicle} onChange={setVehicle} queryKey="vehicles-active" search={async (q) => (await searchTable('vehicles', ['registration_no', 'make', 'model'], q, 'id, registration_no, make, status', 20, (x) => x.eq('is_active', true))).map((v) => ({ value: String(v.id), label: String(v.registration_no), sublabel: String(v.status).replace('_', ' ') }))} />
            <div className="flex items-end"><Button loading={busy} disabled={!driver} onClick={async () => {
              setBusy(true)
              try { await rpc('assign_job', { p_job: doc.id as string, p_driver: driver!, p_vehicle: vehicle as string }); toast.success('Assigned – the driver gets the waybill link by SMS'); reload() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
            }}>Assign and send waybill</Button></div>
          </div>
          <p className="mt-2 text-xs text-fg-muted">Drivers with an expired licence and vehicles that are off-road or out of insurance/roadworthy cannot be assigned. The rate card amount is fixed once the driver accepts.</p>
        </Card>
      )}
      <Card title="Progress" actions={['assigned', 'accepted', 'in_transit'].includes(status) && can('fleet.edit') && <Button size="sm" variant="outline" icon={<Send className="h-4 w-4" />} onClick={async () => { try { await rpc('resend_waybill_link', { p_job: doc.id as string }); toast.success('Waybill link sent again') } catch (e) { toast.error((e as Error).message) } }}>Resend waybill link</Button>}>
        <DefinitionList columns={4} items={[
          { label: 'Assigned', value: formatDateTime(doc.assigned_at as string) }, { label: 'Accepted', value: formatDateTime(doc.accepted_at as string) },
          { label: 'Started', value: formatDateTime(doc.started_at as string) }, { label: 'Delivered', value: formatDateTime(doc.delivered_at as string) },
          { label: 'Verified', value: formatDateTime(doc.verified_at as string) }, { label: 'Rate', value: doc.amount_overridden ? `${formatMoney(String(doc.driver_amount))} (override: ${String(doc.override_reason ?? '')})` : formatMoney(String(doc.driver_amount ?? 0)) },
          { label: 'Transfer', value: doc.transfer_id ? <Link className="text-primary" to={`/app/inventory/transfers/${String(doc.transfer_id)}`}>Open transfer</Link> : null },
          { label: 'Invoice', value: doc.invoice_id ? <Link className="text-primary" to={`/app/sales/invoices/${String(doc.invoice_id)}`}>Open invoice</Link> : null },
        ]} />
        {waybills.length > 0 && <ul className="mt-3 text-xs text-fg-muted">{waybills.map((w) => <li key={w.id}>Waybill {w.doc_no} · link expires {formatDateTime(w.token_expires_at)}{w.opened_at ? ` · opened ${formatDateTime(w.opened_at)}` : ''}{w.signed_pdf_path && <Button size="sm" variant="ghost" onClick={() => void openFile('signatures', w.signed_pdf_path!)}>Signed copy</Button>}</li>)}</ul>}
      </Card>
      {pod && (
        <Card title="Proof of delivery">
          <DefinitionList columns={3} items={[{ label: 'Received by', value: `${pod.recipient_name} ${displayGhPhone(pod.recipient_phone)}` }, { label: 'Captured', value: formatDateTime(pod.captured_at) },
            { label: 'Location', value: pod.gps_lat ? <a className="text-primary" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${pod.gps_lat},${pod.gps_lng}`}><MapPin className="mr-1 inline h-3 w-3" />{Number(pod.gps_lat).toFixed(5)}, {Number(pod.gps_lng).toFixed(5)}</a> : 'Not captured' },
            { label: 'Notes', value: pod.notes }]} />
          <div className="mt-3 flex flex-wrap gap-2">
            {pod.signature_path && <Button size="sm" variant="outline" onClick={() => void openFile('signatures', pod.signature_path!)}>View signature</Button>}
            {(pod.photo_paths ?? []).map((p, i) => <Button key={p} size="sm" variant="outline" onClick={() => void openFile('signatures', p)}>Photo {i + 1}</Button>)}
          </div>
        </Card>
      )}
    </div>
  )
}
export function JobList() { return <DocList config={useJobConfig()} /> }
export function JobEditor() { return <DocEditor config={useJobConfig()} /> }

function useWorkOrderConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'work-orders', title: 'Work orders', singular: 'Work order', basePath: '/app/fleet/work-orders', table: 'work_orders', linesTable: 'work_order_lines', fk: 'work_order_id', lineNo: false,
    listSelect: '*, vehicles(registration_no)', search: ['doc_no', 'description'], branchCol: 'branch_id', viewPerm: 'fleet.view', editPerm: 'fleet.maintenance',
    listColumns: [{ key: 'doc_no', header: 'Work order', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, { key: 'vehicle', header: 'Vehicle', cell: (r) => String((r.vehicles as Row | null)?.registration_no ?? ''), mobile: 'subtitle' },
      { key: 'description', header: 'Work' }, { key: 'start_date', header: 'Start', cell: (r) => formatDate(r.start_date as string) }, { key: 'downtime_days', header: 'Downtime (days)', align: 'right' },
      { key: 'total_cost', header: 'Cost', align: 'right', cell: (r) => formatMoney(String(r.total_cost ?? 0)), mobile: 'meta' }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> }],
    listFilters: [{ key: 'status', label: 'Status', type: 'select', options: ['open', 'in_progress', 'completed', 'cancelled'].map((s) => ({ value: s, label: s.replace('_', ' ') })) }],
    headerFields: [
      { name: 'vehicle_id', label: 'Vehicle', type: 'lookup', required: true, lookup: { table: 'vehicles', label: 'registration_no', search: ['registration_no'] } },
      { name: 'vendor_id', label: 'Garage / vendor', type: 'lookup', lookup: { table: 'vendors', label: 'name', search: ['name'] } },
      { name: 'start_date', label: 'Start date', type: 'date', required: true }, { name: 'odometer_km', label: 'Odometer (km)', type: 'number' },
      { name: 'schedule_id', label: 'Maintenance schedule', type: 'lookup', lookup: { table: 'maintenance_schedules', label: 'name', search: ['name'] } }, { name: 'description', label: 'Description of work', type: 'textarea', span: 3, required: true },
    ],
    lineFields: [{ name: 'kind', label: 'Part / labour', type: 'select', required: true, options: [{ value: 'part', label: 'Part' }, { value: 'labour', label: 'Labour' }] }, { name: 'description', label: 'Description', type: 'text', required: true }, { name: 'qty', label: 'Qty', type: 'qty', required: true }, { name: 'unit_cost', label: 'Unit cost', type: 'money', required: true }],
    newDefaults: () => ({ start_date: todayIso(), status: 'open' }),
    editable: (d) => ['open', 'in_progress', undefined].includes(d.status as string | undefined),
    statusOf: (d) => String(d.status ?? 'open'),
    actions: [{ label: 'Start work (vehicle goes in maintenance)', rpc: 'start_work_order', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'open', variant: 'outline', perm: 'fleet.maintenance', success: 'Vehicle marked in maintenance' }],
    extra: (doc, _l, reload) => (doc.id && doc.status === 'in_progress' ? <CompleteWo doc={doc} reload={reload} /> : null),
  }), [])
}
function CompleteWo({ doc, reload }: { doc: Row; reload: () => void }) {
  const [end, setEnd] = useState(todayIso())
  const [km, setKm] = useState('')
  return (
    <Card title="Complete the work order">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">End date <input type="date" className="input h-10" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <label className="text-sm">Odometer (km) <input className="input h-10 w-32" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} /></label>
        <Button onClick={async () => { try { await rpc('complete_work_order', { p_id: doc.id as string, p_end: end, p_odometer: (km ? Number(km) : null) as number }); toast.success('Completed – vehicle back on road; cost posted to Vehicle Maintenance'); reload() } catch (e) { toast.error((e as Error).message) } }}>Complete</Button>
      </div>
    </Card>
  )
}
export function WorkOrderEditor() { return <DocEditor config={useWorkOrderConfig()} /> }
export function WorkOrderList() { return <DocList config={useWorkOrderConfig()} /> }
