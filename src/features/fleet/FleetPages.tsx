import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Plus, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { addDaysIso, formatDate, formatDateTime, startOfMonthIso, todayIso } from '@/lib/format'
import { signedUrl } from '@/lib/storage'
import { displayGhPhone } from '@/lib/phone'
import { Badge, Button, Card, DataTable, DefinitionList, DocumentStatusPill, Drawer, EmptyState, Input, Modal, PageHeader, PrintDialog, Select, SkeletonRows, StatCard, Tabs, Textarea, type Column } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import { AttachmentsPanel } from '@/features/_framework/Panels'
import { WorkOrderList } from './fleetDocs'
import { DirectSmsButton } from '@/features/sms/DirectSms'
import type { FieldSpec, Row } from '@/features/_framework/types'
import { ResourceForm } from '@/features/_framework/ResourceForm'

const VTYPES = ['truck', 'van', 'pickup', 'motorbike', 'car', 'other'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))
const expiring = (d: string | null | undefined, days = 30) => !!d && d <= addDaysIso(todayIso(), days)

export function FleetDashboard() {
  const working = useWorkingBranch()
  const navigate = useNavigate()
  const { data } = useQuery({
    queryKey: ['fleet-dash', working],
    queryFn: async () => {
      const b = <T,>(q: T) => (working ? (q as unknown as { eq: (a: string, v: string) => T }).eq('branch_id', working) : q)
      const [jobs, vehicles, drivers, issues, fuel] = await Promise.all([
        b(supabase.from('job_orders').select('id, doc_no, status, destination, scheduled_at, drivers(full_name)').in('status', ['assigned', 'accepted', 'in_transit', 'delivered']).order('scheduled_at')),
        b(supabase.from('vehicles').select('id, registration_no, status, insurance_expiry, roadworthy_expiry').eq('is_active', true)),
        b(supabase.from('drivers').select('id, full_name, licence_expiry, status').eq('status', 'active')),
        b(supabase.from('vehicle_issues').select('id, description, severity, vehicles(registration_no)').neq('status', 'resolved')),
        b(supabase.from('fuel_logs').select('id').eq('status', 'requested')),
      ])
      return { jobs: jobs.data ?? [], vehicles: vehicles.data ?? [], drivers: drivers.data ?? [], issues: issues.data ?? [], fuel: fuel.data ?? [] }
    },
  })
  if (!data) return <SkeletonRows />
  const alerts = [
    ...data.vehicles.filter((v) => expiring(v.insurance_expiry)).map((v) => `${v.registration_no}: insurance ${v.insurance_expiry! < todayIso() ? 'expired' : 'expires'} ${formatDate(v.insurance_expiry)}`),
    ...data.vehicles.filter((v) => expiring(v.roadworthy_expiry)).map((v) => `${v.registration_no}: roadworthy ${v.roadworthy_expiry! < todayIso() ? 'expired' : 'expires'} ${formatDate(v.roadworthy_expiry)}`),
    ...data.drivers.filter((d) => expiring(d.licence_expiry)).map((d) => `${d.full_name}: licence ${d.licence_expiry < todayIso() ? 'expired' : 'expires'} ${formatDate(d.licence_expiry)}`),
  ]
  return (
    <div className="space-y-4">
      <PageHeader title="Fleet" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/fleet/jobs/new')}>New job order</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Active jobs" value={String(data.jobs.filter((j) => j.status !== 'delivered').length)} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Delivered – awaiting verification" value={String(data.jobs.filter((j) => j.status === 'delivered').length)} tone={data.jobs.some((j) => j.status === 'delivered') ? 'warn' : 'default'} />
        <StatCard label="Vehicles available" value={`${data.vehicles.filter((v) => ['available', 'on_road'].includes(v.status)).length} / ${data.vehicles.length}`} />
        <StatCard label="Open vehicle issues" value={String(data.issues.length)} tone={data.issues.some((i) => i.severity === 'blocking') ? 'danger' : 'default'} />
        <StatCard label="Fuel requests" value={String(data.fuel.length)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Jobs in progress" bodyClassName="p-0">
          {data.jobs.length === 0 ? <EmptyState title="No active jobs" /> : <ul className="divide-y divide-border text-sm">{data.jobs.map((j) => <li key={j.id}><Link className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-muted" to={`/app/fleet/jobs/${j.id}`}><span>{j.doc_no} → {j.destination} · {(j.drivers as { full_name: string } | null)?.full_name ?? 'unassigned'}</span><DocumentStatusPill status={j.status} /></Link></li>)}</ul>}
        </Card>
        <Card title="Compliance alerts">
          {alerts.length === 0 && data.issues.length === 0 ? <EmptyState title="Nothing due" /> : <ul className="space-y-1 text-sm">{alerts.map((a) => <li key={a} className="flex items-center gap-2 text-amber-800"><AlertTriangle className="h-4 w-4" />{a}</li>)}
            {data.issues.map((i) => <li key={i.id} className="flex items-center gap-2"><Badge tone={i.severity === 'blocking' || i.severity === 'high' ? 'red' : 'amber'}>{i.severity}</Badge>{(i.vehicles as { registration_no: string } | null)?.registration_no}: {i.description}</li>)}</ul>}
        </Card>
      </div>
    </div>
  )
}

const vehicleFields: FieldSpec[] = [
        { name: 'registration_no', label: 'Registration number', type: 'text', required: true, placeholder: 'GR 1234-24' }, { name: 'vehicle_type', label: 'Type', type: 'select', required: true, options: VTYPES },
        { name: 'make', label: 'Make', type: 'text' }, { name: 'model', label: 'Model', type: 'text' }, { name: 'chassis_no', label: 'Chassis number', type: 'text' },
        { name: 'capacity_kg', label: 'Capacity (kg)', type: 'number' }, { name: 'capacity_m3', label: 'Capacity (m³)', type: 'number' }, { name: 'odometer_km', label: 'Odometer (km)', type: 'number' },
        { name: 'fuel_norm_km_per_l', label: 'Fuel norm (km per litre)', type: 'number' }, { name: 'insurance_expiry', label: 'Insurance expiry', type: 'date' }, { name: 'roadworthy_expiry', label: 'Roadworthy expiry', type: 'date' },
        { name: 'status', label: 'Status', type: 'select', options: ['available', 'on_road', 'on_job', 'in_maintenance', 'off_road'].map((s) => ({ value: s, label: s.replace('_', ' ') })), defaultValue: 'available' }, { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
      ]

export function VehiclesPage() {
  return (
    <ResourcePage config={{
      key: 'vehicles', title: 'Vehicles', singular: 'Vehicle', from: 'vehicles', search: ['registration_no', 'make', 'model', 'chassis_no'], branchCol: 'branch_id', branchField: 'branch_id', editPerm: 'fleet.edit', viewPerm: 'fleet.view',
      rowLink: (r) => `/app/fleet/vehicles/${r.id as string}`, defaultSort: { key: 'registration_no', dir: 'asc' },
      columns: [
        { key: 'registration_no', header: 'Registration', mobile: 'title', sortable: true }, { key: 'make', header: 'Make / model', cell: (r) => `${String(r.make ?? '')} ${String(r.model ?? '')}`, mobile: 'subtitle' },
        { key: 'vehicle_type', header: 'Type' }, { key: 'capacity_kg', header: 'Capacity (kg)', align: 'right' }, { key: 'odometer_km', header: 'Odometer', align: 'right' },
        { key: 'insurance_expiry', header: 'Insurance', cell: (r) => <span className={expiring(r.insurance_expiry as string) ? 'font-semibold text-red-700' : ''}>{formatDate(r.insurance_expiry as string)}</span> },
        { key: 'roadworthy_expiry', header: 'Roadworthy', cell: (r) => <span className={expiring(r.roadworthy_expiry as string) ? 'font-semibold text-red-700' : ''}>{formatDate(r.roadworthy_expiry as string)}</span> },
        { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' },
      ],
      fields: vehicleFields,
    }} />
  )
}

export function VehicleCard() {
  const { id } = useParams()
  const { can } = useSession()
  const qc = useQueryClient()
  const [tab, setTab] = useState('jobs')
  const [issueOpen, setIssueOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [issue, setIssue] = useState({ description: '', category: 'engine', severity: 'medium' })
  const { data: v } = useQuery({ queryKey: ['vehicle', id], queryFn: async () => (await supabase.from('vehicles').select('*').eq('id', id!).single()).data })
  const { data: docs = [] } = useQuery({ queryKey: ['vehicle-docs', id], queryFn: async () => (await supabase.from('vehicle_documents').select('*').eq('vehicle_id', id!).order('expires_on')).data ?? [] })
  const { data: issues = [] } = useQuery({ queryKey: ['vehicle-issues', id], queryFn: async () => (await supabase.from('vehicle_issues').select('*').eq('vehicle_id', id!).order('created_at', { ascending: false })).data ?? [] })
  const { data: jobs = [] } = useQuery({ queryKey: ['vehicle-jobs', id], queryFn: async () => (await supabase.from('job_orders').select('id, doc_no, destination, status, distance_km, scheduled_at').eq('vehicle_id', id!).order('scheduled_at', { ascending: false }).limit(50)).data ?? [] })
  const { data: fuel = [] } = useQuery({ queryKey: ['vehicle-fuel', id], queryFn: async () => (await supabase.from('fuel_logs').select('*').eq('vehicle_id', id!).order('filled_on', { ascending: false }).limit(50)).data ?? [] })
  const { data: schedules = [] } = useQuery({ queryKey: ['vehicle-sched', id], queryFn: async () => (await supabase.from('maintenance_schedules').select('*').eq('vehicle_id', id!)).data ?? [] })
  if (!v) return <SkeletonRows />
  return (
    <div className="space-y-4">
      <PageHeader title={v.registration_no} subtitle={`${v.make ?? ''} ${v.model ?? ''} · ${v.vehicle_type}`} crumbs={[{ label: 'Vehicles', to: '/app/fleet/vehicles' }, { label: v.registration_no }]} status={<DocumentStatusPill status={v.status} />}
        actions={can('fleet.edit') && <><Button variant="outline" onClick={() => setEditOpen(true)}>Edit</Button><Button variant="outline" onClick={() => setIssueOpen(true)}>Report issue</Button></>} />
      <Drawer open={editOpen} onClose={() => setEditOpen(false)} title="Edit vehicle" footer={<Button type="submit" form="vehicle-edit">Save</Button>}>
        <ResourceForm formId="vehicle-edit" fields={vehicleFields} initial={v as unknown as Row} onSubmit={async (vals) => { const { error } = await supabase.from('vehicles').update(vals as never).eq('id', v.id); if (error) return toast.error(friendlyError(error)); setEditOpen(false); toast.success('Saved'); await qc.invalidateQueries({ queryKey: ['vehicle', id] }) }} />
      </Drawer>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Odometer" value={`${Number(v.odometer_km ?? 0).toLocaleString()} km`} />
        <StatCard label="Insurance" value={formatDate(v.insurance_expiry)} tone={expiring(v.insurance_expiry) ? 'danger' : 'default'} />
        <StatCard label="Roadworthy" value={formatDate(v.roadworthy_expiry)} tone={expiring(v.roadworthy_expiry) ? 'danger' : 'default'} />
        <StatCard label="Fuel norm" value={v.fuel_norm_km_per_l ? `${String(v.fuel_norm_km_per_l)} km/l` : '—'} />
      </div>
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'jobs', label: 'Jobs' }, { id: 'fuel', label: 'Fuel' }, { id: 'issues', label: `Issues (${issues.filter((i) => i.status !== 'resolved').length})` }, { id: 'maintenance', label: 'Maintenance schedule' }, { id: 'docs', label: 'Documents' }, { id: 'files', label: 'Attachments' }]} />
      {tab === 'jobs' && <Card bodyClassName="p-0"><table className="w-full text-sm"><tbody>{jobs.map((j) => <tr key={j.id} className="border-t border-border"><td className="px-3 py-2"><Link className="text-primary" to={`/app/fleet/jobs/${j.id}`}>{j.doc_no}</Link></td><td className="px-3">{j.destination}</td><td className="px-3">{formatDate(j.scheduled_at)}</td><td className="px-3">{j.distance_km ? `${String(j.distance_km)} km` : ''}</td><td className="px-3"><DocumentStatusPill status={j.status} /></td></tr>)}</tbody></table></Card>}
      {tab === 'fuel' && <Card bodyClassName="p-0"><table className="w-full text-sm"><tbody>{fuel.map((f) => <tr key={f.id} className="border-t border-border"><td className="px-3 py-2">{formatDate(f.filled_on)}</td><td className="num px-3">{String(f.litres)} l</td><td className="num px-3">{formatMoney(String(f.amount ?? 0))}</td><td className="px-3">{f.odometer_km ? `${String(f.odometer_km)} km` : ''}</td><td className="px-3">{f.station}</td><td className="px-3"><DocumentStatusPill status={f.status} /></td></tr>)}</tbody></table></Card>}
      {tab === 'issues' && <Card bodyClassName="p-0">{issues.length === 0 ? <EmptyState title="No issues reported" /> : <ul className="divide-y divide-border text-sm">{issues.map((i) => <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2"><span><Badge tone={['high', 'blocking'].includes(i.severity) ? 'red' : 'amber'}>{i.severity}</Badge> {i.category}: {i.description}</span><span className="flex items-center gap-2">{formatDate(i.created_at)} <DocumentStatusPill status={i.status} />
        {i.status !== 'resolved' && can('fleet.maintenance') && !i.work_order_id && <Link to="/app/fleet/work-orders/new"><Button size="sm" variant="outline">Work order</Button></Link>}</span></li>)}</ul>}</Card>}
      {tab === 'maintenance' && <Card>{schedules.length === 0 ? <EmptyState title="No schedules" /> : <DefinitionList columns={2} items={schedules.map((s) => ({ label: s.name, value: `every ${s.interval_km ? `${String(s.interval_km)} km` : ''}${s.interval_km && s.interval_months ? ' or ' : ''}${s.interval_months ? `${String(s.interval_months)} months` : ''} · next due ${s.next_due_km ? `${String(s.next_due_km)} km` : ''} ${formatDate(s.next_due_on)}` }))} />}</Card>}
      {tab === 'docs' && <Card>{docs.length === 0 ? <EmptyState title="No documents" message="Add insurance, roadworthy and registration documents as attachments." /> : <ul className="text-sm">{docs.map((d) => <li key={d.id} className="flex justify-between py-1"><span>{d.doc_type} {d.doc_no}</span><span>expires {formatDate(d.expires_on)} {d.file_path && <Button size="sm" variant="ghost" onClick={async () => window.open(await signedUrl('attachments', d.file_path!), '_blank', 'noopener')}>Open</Button>}</span></li>)}</ul>}</Card>}
      {tab === 'files' && <AttachmentsPanel entityType="vehicle" entityId={v.id} branchId={v.branch_id} />}
      <Modal open={issueOpen} onClose={() => setIssueOpen(false)} title="Report vehicle issue" size="sm" footer={<Button onClick={async () => {
        try { await rpc('report_vehicle_issue', { p_vehicle: v.id, p_description: issue.description, p_category: issue.category, p_severity: issue.severity as 'medium' }); setIssueOpen(false); toast.success('Issue logged'); await qc.invalidateQueries({ queryKey: ['vehicle-issues', id] }); await qc.invalidateQueries({ queryKey: ['vehicle', id] }) } catch (e) { toast.error((e as Error).message) }
      }}>Save</Button>}>
        <div className="space-y-3"><Select label="Category" value={issue.category} onChange={(e) => setIssue({ ...issue, category: e.target.value })} options={['engine', 'tyres', 'brakes', 'electrical', 'body', 'other'].map((c) => ({ value: c, label: c }))} />
          <Select label="Severity" value={issue.severity} onChange={(e) => setIssue({ ...issue, severity: e.target.value })} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'blocking', label: 'Blocking – take off road' }]} />
          <Textarea label="Description" value={issue.description} onChange={(e) => setIssue({ ...issue, description: e.target.value })} /></div>
      </Modal>
    </div>
  )
}

export function DriversPage() {
  const vehicles = useQuery({ queryKey: ['vehicles-opts'], queryFn: async () => (await supabase.from('vehicles').select('id, registration_no').eq('is_active', true).order('registration_no')).data ?? [] })
  return (
    <ResourcePage config={{
      key: 'drivers', title: 'Drivers', singular: 'Driver', from: 'drivers', select: '*, vehicles!drivers_assigned_vehicle_id_fkey(registration_no)', search: ['full_name', 'phone', 'licence_no'], branchCol: 'branch_id', branchField: 'branch_id', editPerm: 'fleet.edit', viewPerm: 'fleet.view', defaultSort: { key: 'full_name', dir: 'asc' },
      columns: [
        { key: 'full_name', header: 'Name', mobile: 'title', sortable: true }, { key: 'phone', header: 'Phone', cell: (r) => displayGhPhone(r.phone as string), mobile: 'subtitle' }, { key: 'licence_no', header: 'Licence' }, { key: 'licence_class', header: 'Class' },
        { key: 'licence_expiry', header: 'Licence expiry', sortable: true, cell: (r) => <span className={expiring(r.licence_expiry as string) ? 'font-semibold text-red-700' : ''}>{formatDate(r.licence_expiry as string)}</span> },
        { key: 'vehicle', header: 'Vehicle', cell: (r) => String((r.vehicles as Row | null)?.registration_no ?? '—') }, { key: 'portal_enabled', header: 'Driver app', cell: (r) => (r.portal_enabled ? <Badge tone="green">Enabled</Badge> : '—') },
        { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' },
        { key: 'sms', header: '', cell: (r) => <span onClick={(e) => e.stopPropagation()}><DirectSmsButton phone={r.phone as string} relatedType="driver" relatedId={r.id as string} branchId={r.branch_id as string} defaultMessage={`Hello ${String(r.full_name)}, `} /></span> },
      ],
      fields: [
        { name: 'full_name', label: 'Full name', type: 'text', required: true }, { name: 'phone', label: 'Phone (OTP login)', type: 'phone', required: true }, { name: 'employee_id', label: 'Employee record', type: 'lookup', lookup: { table: 'employees', label: 'full_name', search: ['full_name', 'staff_no'] } },
        { name: 'licence_no', label: 'Licence number', type: 'text', required: true }, { name: 'licence_class', label: 'Licence class', type: 'text' }, { name: 'licence_issued_on', label: 'Licence issued', type: 'date' }, { name: 'licence_expiry', label: 'Licence expiry', type: 'date', required: true },
        { name: 'assigned_vehicle_id', label: 'Usual vehicle', type: 'select', options: (vehicles.data ?? []).map((v) => ({ value: v.id, label: v.registration_no })) },
        { name: 'emergency_contact_name', label: 'Emergency contact', type: 'text' }, { name: 'emergency_contact_phone', label: 'Emergency phone', type: 'phone' },
        { name: 'status', label: 'Status', type: 'select', defaultValue: 'active', options: ['active', 'suspended', 'inactive'].map((s) => ({ value: s, label: s })) }, { name: 'portal_enabled', label: 'Can use the driver app', type: 'checkbox', defaultValue: true },
      ],
    }} />
  )
}

export function RateCardsPage() {
  return (
    <ResourcePage config={{
      key: 'rate-cards', title: 'Rate cards', singular: 'Rate card', from: 'rate_cards', search: ['name', 'origin_zone', 'dest_zone'], branchCol: null, editPerm: 'fleet.edit', viewPerm: 'fleet.view', defaultSort: { key: 'name', dir: 'asc' },
      columns: [
        { key: 'name', header: 'Name', mobile: 'title' }, { key: 'job_type', header: 'Job type' }, { key: 'zones', header: 'Zones', cell: (r) => `${String(r.origin_zone ?? 'any')} → ${String(r.dest_zone ?? 'any')}`, mobile: 'subtitle' },
        { key: 'km', header: 'Distance', cell: (r) => (r.min_km || r.max_km ? `${String(r.min_km ?? 0)}–${String(r.max_km ?? '∞')} km` : 'any') }, { key: 'vehicle_type', header: 'Vehicle' },
        { key: 'driver_amount', header: 'Driver pay', align: 'right', cell: (r) => formatMoney(String(r.driver_amount)), mobile: 'meta' }, { key: 'customer_charge', header: 'Customer charge', align: 'right', cell: (r) => (r.customer_charge ? formatMoney(String(r.customer_charge)) : '—') },
        { key: 'effective', header: 'Effective', cell: (r) => `${formatDate(r.effective_from as string)}${r.effective_to ? ` – ${formatDate(r.effective_to as string)}` : ''}` }, { key: 'is_active', header: 'Active', cell: (r) => (r.is_active ? 'Yes' : 'No') },
      ],
      fields: [
        { name: 'name', label: 'Name', type: 'text', required: true, span: 2 }, { name: 'job_type', label: 'Job type', type: 'select', options: ['delivery', 'pickup', 'transfer', 'other'].map((j) => ({ value: j, label: j })) },
        { name: 'origin_zone', label: 'Origin zone', type: 'text' }, { name: 'dest_zone', label: 'Destination zone', type: 'text' }, { name: 'vehicle_type', label: 'Vehicle type', type: 'select', options: VTYPES },
        { name: 'min_km', label: 'From km', type: 'number' }, { name: 'max_km', label: 'To km', type: 'number' }, { name: 'driver_amount', label: 'Driver amount (GH₵)', type: 'money', required: true }, { name: 'customer_charge', label: 'Customer charge (GH₵)', type: 'money' },
        { name: 'effective_from', label: 'Effective from', type: 'date', defaultValue: todayIso() }, { name: 'effective_to', label: 'Effective to', type: 'date' }, { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
      ],
    }} />
  )
}

export function PayoutsPage() {
  const { branchId, can } = useSession()
  const working = useWorkingBranch()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(startOfMonthIso(todayIso()))
  const [to, setTo] = useState(todayIso())
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'driver_payouts', search: ['doc_no'], branchCol: 'branch_id', branchId, defaultSort: { key: 'period_end', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'doc_no', header: 'Payout', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, { key: 'period', header: 'Period', cell: (r) => `${formatDate(r.period_start as string)} – ${formatDate(r.period_end as string)}`, mobile: 'subtitle' },
    { key: 'gross_total', header: 'Gross', align: 'right', cell: (r) => formatMoney(String(r.gross_total)) }, { key: 'deductions_total', header: 'Deductions', align: 'right', cell: (r) => formatMoney(String(r.deductions_total)) },
    { key: 'net_total', header: 'Net', align: 'right', cell: (r) => formatMoney(String(r.net_total)), mobile: 'meta' }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
  ]
  return (
    <div>
      <PageHeader title="Driver payouts" subtitle="Verified jobs in the period, less advances and penalties. Approve, then pay." actions={can('fleet.payout.run') && working && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Run payout</Button>} />
      <DataTable<Row> id="payouts" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Driver payouts" rowLink={(r) => `/app/fleet/payouts/${r.id as string}`} />
      <Modal open={open} onClose={() => setOpen(false)} title="Run driver payout" size="sm" footer={<Button onClick={async () => { try { const id = (await rpc('run_driver_payout', { p_branch: working!, p_from: from, p_to: to })) as unknown as string; navigate(`/app/fleet/payouts/${id}`) } catch (e) { toast.error((e as Error).message) } }}>Calculate</Button>}>
        <div className="grid grid-cols-2 gap-3"><Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
      </Modal>
    </div>
  )
}

export function PayoutDetail() {
  const { id } = useParams()
  const { can, app } = useSession()
  const [payOpen, setPayOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [method, setMethod] = useState('momo')
  const [account, setAccount] = useState('')
  const { data: p, refetch } = useQuery({ queryKey: ['payout', id], queryFn: async () => (await supabase.from('driver_payouts').select('*, driver_payout_lines(*, drivers(full_name, phone))').eq('id', id!).single()).data })
  const { data: accounts = [] } = useQuery({ queryKey: ['pay-accounts'], queryFn: async () => (await supabase.from('bank_accounts').select('id, name, kind').eq('is_active', true)).data ?? [] })
  if (!p) return <SkeletonRows />
  const lines = (p.driver_payout_lines as Row[]) ?? []
  const act = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast.success(msg); await refetch() } catch (e) { toast.error((e as Error).message) } }
  return (
    <div className="space-y-4">
      <PageHeader title={`Payout ${p.doc_no ?? ''}`} subtitle={`${formatDate(p.period_start)} – ${formatDate(p.period_end)}`} crumbs={[{ label: 'Payouts', to: '/app/fleet/payouts' }, { label: p.doc_no ?? '' }]} status={<DocumentStatusPill status={p.status} />}
        actions={<>
          {p.status === 'draft' && can('fleet.payout.approve') && <Button onClick={() => void act(() => rpc('approve_driver_payout', { p_id: p.id }), 'Approved – Dr Driver Allowances / Cr Driver Payable')}>Approve</Button>}
          {p.status === 'approved' && can('fleet.payout.run') && <Button onClick={() => setPayOpen(true)}>Pay</Button>}
          <Button variant="outline" onClick={() => setPrintOpen(true)}>Print statement</Button>
          {p.status === 'draft' && can('fleet.payout.run') && <Button variant="danger" onClick={() => void act(() => rpc('cancel_document', { p_table: 'driver_payouts', p_id: p.id, p_reason: 'Recalculate' }), 'Payout cancelled – jobs released')}>Cancel</Button>}
        </>} />
      <div className="grid grid-cols-3 gap-3"><StatCard label="Gross" value={formatMoney(String(p.gross_total))} /><StatCard label="Deductions" value={formatMoney(String(p.deductions_total))} /><StatCard label="Net to pay" value={formatMoney(String(p.net_total))} /></div>
      <Card bodyClassName="p-0">
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Driver</th><th className="px-3 py-2 text-right">Jobs</th><th className="px-3 py-2 text-right">Gross</th><th className="px-3 py-2 text-right">Deductions</th><th className="px-3 py-2 text-right">Net</th></tr></thead>
          <tbody>{lines.map((l) => <tr key={l.id as string} className="border-t border-border"><td className="px-3 py-2">{String((l.drivers as Row | null)?.full_name ?? '')}<div className="text-xs text-fg-muted">{displayGhPhone((l.drivers as Row | null)?.phone as string)}</div></td><td className="num px-3">{String(l.jobs_count)}</td><td className="num px-3">{formatMoney(String(l.gross))}</td><td className="num px-3">{formatMoney(String(l.deductions))}</td><td className="num px-3 font-semibold">{formatMoney(String(l.net))}</td></tr>)}</tbody></table>
      </Card>
      {p.paid_at && <Card><DefinitionList columns={3} items={[{ label: 'Paid', value: formatDateTime(p.paid_at) }, { label: 'Method', value: p.paid_method }]} /></Card>}
      {printOpen && <PrintDialog open onClose={() => setPrintOpen(false)} docType="payout" branchId={p.branch_id} doc={{ title: 'Driver Payout Statement', docNo: p.doc_no ?? 'DRAFT', date: p.period_end, extraMeta: [{ label: 'Period', value: `${formatDate(p.period_start)} – ${formatDate(p.period_end)}` }],
        company: { name: app?.org?.trading_name ?? '', tin: app?.org?.tin }, lines: lines.map((l) => ({ description: `${String((l.drivers as Row | null)?.full_name ?? '')} – ${String(l.jobs_count)} job(s), gross ${formatMoney(String(l.gross))}, deductions ${formatMoney(String(l.deductions))}`, amount: String(l.net) })),
        totals: { subtotal: String(p.gross_total), discount: String(p.deductions_total), grandTotal: String(p.net_total) }, signatures: ['Prepared by', 'Approved by', 'Driver'] }} />}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Pay drivers" size="sm" footer={<Button disabled={!account} onClick={() => { setPayOpen(false); void act(() => rpc('pay_driver_payout', { p_id: p.id, p_method: method as 'momo', p_account: account }), 'Paid – drivers notified by SMS') }}>Record payment</Button>}>
        <div className="space-y-3"><Select label="Method" value={method} onChange={(e) => setMethod(e.target.value)} options={[{ value: 'momo', label: 'MoMo' }, { value: 'cash', label: 'Cash' }, { value: 'bank_transfer', label: 'Bank transfer' }]} />
          <Select label="Paid from" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="Choose account" options={accounts.map((a) => ({ value: a.id, label: a.name }))} /></div>
      </Modal>
    </div>
  )
}

export function FuelPage() {
  const { branchId, can, app } = useSession()
  const working = useWorkingBranch()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ vehicle_id: '', driver_id: '', litres: '', unit_price: '', station: '', odometer_km: '', filled_on: todayIso(), paid_from_id: '', notes: '' })
  const { data: vehicles = [] } = useQuery({ queryKey: ['vehicles-opts'], queryFn: async () => (await supabase.from('vehicles').select('id, registration_no').eq('is_active', true).order('registration_no')).data ?? [] })
  const { data: drivers = [] } = useQuery({ queryKey: ['drivers-opts'], queryFn: async () => (await supabase.from('drivers').select('id, full_name').eq('status', 'active').order('full_name')).data ?? [] })
  const { data: accounts = [] } = useQuery({ queryKey: ['pay-accounts'], queryFn: async () => (await supabase.from('bank_accounts').select('id, name, kind').eq('is_active', true)).data ?? [] })
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'fuel_logs', select: '*, vehicles(registration_no), drivers(full_name)', search: ['station', 'notes'], branchCol: 'branch_id', branchId, defaultSort: { key: 'filled_on', dir: 'desc' } }), [branchId])
  const decide = async (id: string, approve: boolean) => { try { await rpc('issue_fuel', { p_id: id, p_approve: approve }); toast.success(approve ? 'Fuel issued and expensed' : 'Request rejected'); await qc.invalidateQueries({ queryKey: ['dt', 'fuel'] }) } catch (e) { toast.error((e as Error).message) } }
  const cols: Column<Row>[] = [
    { key: 'filled_on', header: 'Date', sortable: true, cell: (r) => formatDate(r.filled_on as string) }, { key: 'vehicle', header: 'Vehicle', mobile: 'title', cell: (r) => String((r.vehicles as Row | null)?.registration_no ?? '') },
    { key: 'driver', header: 'Driver', cell: (r) => String((r.drivers as Row | null)?.full_name ?? ''), mobile: 'subtitle' }, { key: 'litres', header: 'Litres', align: 'right' }, { key: 'unit_price', header: 'Price/l', align: 'right', cell: (r) => formatMoney(String(r.unit_price)) },
    { key: 'amount', header: 'Amount', align: 'right', cell: (r) => formatMoney(String(r.amount ?? 0)), mobile: 'meta' }, { key: 'odometer_km', header: 'Odometer', align: 'right' }, { key: 'station', header: 'Station' },
    { key: 'status', header: 'Status', cell: (r) => <span className="flex items-center gap-1"><DocumentStatusPill status={r.status as string} />{r.status === 'requested' && can('fleet.edit') && <><Button size="sm" onClick={(e) => { e.stopPropagation(); void decide(r.id as string, true) }}>Issue</Button><Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); void decide(r.id as string, false) }}>Reject</Button></>}</span> },
  ]
  return (
    <div className="space-y-3">
      <PageHeader title="Fuel" subtitle="Requests are approved here; issued fuel posts to Fuel expense. Efficiency is compared with each vehicle’s norm in the fuel report."
        actions={<><Link to="/app/reports/fuel_efficiency"><Button variant="outline">Fuel efficiency report</Button></Link>{can('fleet.edit') && working && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Record fuel</Button>}</>} />
      <DataTable<Row> id="fuel" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Fuel log" filters={[{ key: 'status', label: 'Status', type: 'select', options: ['requested', 'issued', 'rejected'].map((s) => ({ value: s, label: s })) }]} />
      <Modal open={open} onClose={() => setOpen(false)} title="Record fuel request" footer={<Button onClick={async () => {
        const { error } = await supabase.from('fuel_logs').insert({ org_id: app!.org!.id, branch_id: working!, vehicle_id: f.vehicle_id, driver_id: f.driver_id || null, litres: Number(f.litres), unit_price: Number(f.unit_price), station: f.station, odometer_km: f.odometer_km ? Number(f.odometer_km) : null, filled_on: f.filled_on, paid_from_id: f.paid_from_id || null, notes: f.notes, status: 'requested' })
        if (error) return toast.error(friendlyError(error))
        setOpen(false); toast.success('Fuel request recorded'); await qc.invalidateQueries({ queryKey: ['dt', 'fuel'] })
      }}>Save</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Vehicle" value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })} options={vehicles.map((v) => ({ value: v.id, label: v.registration_no }))} />
          <Select label="Driver" value={f.driver_id} onChange={(e) => setF({ ...f, driver_id: e.target.value })} options={drivers.map((d) => ({ value: d.id, label: d.full_name }))} />
          <Input label="Litres" inputMode="decimal" value={f.litres} onChange={(e) => setF({ ...f, litres: e.target.value })} /><Input label="Price per litre" inputMode="decimal" value={f.unit_price} onChange={(e) => setF({ ...f, unit_price: e.target.value })} />
          <Input label="Odometer (km)" inputMode="numeric" value={f.odometer_km} onChange={(e) => setF({ ...f, odometer_km: e.target.value })} /><Input label="Station" value={f.station} onChange={(e) => setF({ ...f, station: e.target.value })} />
          <Input label="Date" type="date" value={f.filled_on} onChange={(e) => setF({ ...f, filled_on: e.target.value })} />
          <Select label="Paid from" value={f.paid_from_id} onChange={(e) => setF({ ...f, paid_from_id: e.target.value })} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
          <Textarea label="Notes" className="sm:col-span-2" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </div>
      </Modal>
    </div>
  )
}

export function MaintenancePage() {
  const [tab, setTab] = useState('orders')
  const navigate = useNavigate()
  const vehicles = useQuery({ queryKey: ['vehicles-opts'], queryFn: async () => (await supabase.from('vehicles').select('id, registration_no').eq('is_active', true).order('registration_no')).data ?? [] })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs active={tab} onChange={setTab} tabs={[{ id: 'orders', label: 'Work orders' }, { id: 'schedules', label: 'Service schedules' }, { id: 'issues', label: 'Reported issues' }]} />
        {tab === 'orders' && <Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/fleet/work-orders/new')}>New work order</Button>}
      </div>
      {tab === 'orders' && <WorkOrderList />}
      {tab === 'schedules' && <ResourcePage config={{
        key: 'maint-schedules', title: 'Service schedules', singular: 'Schedule', from: 'maintenance_schedules', select: '*, vehicles(registration_no)', search: ['name'], branchCol: 'branch_id', branchField: 'branch_id', editPerm: 'fleet.maintenance', defaultSort: { key: 'next_due_on', dir: 'asc' },
        columns: [{ key: 'vehicle', header: 'Vehicle', cell: (r) => String((r.vehicles as Row | null)?.registration_no ?? ''), mobile: 'subtitle' }, { key: 'name', header: 'Service', mobile: 'title' },
          { key: 'interval', header: 'Interval', cell: (r) => [r.interval_km ? `${String(r.interval_km)} km` : '', r.interval_months ? `${String(r.interval_months)} months` : ''].filter(Boolean).join(' or ') },
          { key: 'next_due_km', header: 'Next due (km)', align: 'right' }, { key: 'next_due_on', header: 'Next due', cell: (r) => <span className={expiring(r.next_due_on as string, 14) ? 'font-semibold text-red-700' : ''}>{formatDate(r.next_due_on as string)}</span>, mobile: 'meta' }],
        fields: [{ name: 'vehicle_id', label: 'Vehicle', type: 'select', required: true, options: (vehicles.data ?? []).map((v) => ({ value: v.id, label: v.registration_no })) }, { name: 'name', label: 'Service', type: 'text', required: true, placeholder: 'Oil change' },
          { name: 'interval_km', label: 'Every (km)', type: 'number' }, { name: 'interval_months', label: 'Every (months)', type: 'number' }, { name: 'last_service_km', label: 'Last service (km)', type: 'number' }, { name: 'last_service_on', label: 'Last service date', type: 'date' },
          { name: 'next_due_km', label: 'Next due (km)', type: 'number' }, { name: 'next_due_on', label: 'Next due date', type: 'date' }, { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true }],
      }} />}
      {tab === 'issues' && <ResourcePage config={{
        key: 'vehicle-issues', title: 'Vehicle issues', singular: 'Issue', from: 'vehicle_issues', select: '*, vehicles(registration_no), drivers!vehicle_issues_reported_by_driver_id_fkey(full_name)', search: ['description'], branchCol: 'branch_id', editPerm: 'fleet.maintenance', defaultSort: { key: 'created_at', dir: 'desc' },
        rowLink: (r) => `/app/fleet/vehicles/${r.vehicle_id as string}`,
        columns: [{ key: 'created_at', header: 'Reported', cell: (r) => formatDateTime(r.created_at as string) }, { key: 'vehicle', header: 'Vehicle', cell: (r) => String((r.vehicles as Row | null)?.registration_no ?? ''), mobile: 'subtitle' },
          { key: 'description', header: 'Issue', mobile: 'title' }, { key: 'category', header: 'Category' }, { key: 'severity', header: 'Severity', cell: (r) => <Badge tone={['high', 'blocking'].includes(r.severity as string) ? 'red' : 'amber'}>{String(r.severity)}</Badge> },
          { key: 'driver', header: 'By driver', cell: (r) => String((r.drivers as Row | null)?.full_name ?? '') }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' }],
        filters: [{ key: 'status', label: 'Status', type: 'select', options: ['open', 'in_repair', 'resolved'].map((s) => ({ value: s, label: s.replace('_', ' ') })) }],
      }} />}
    </div>
  )
}
