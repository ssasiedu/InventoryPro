import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession } from '@/stores/session'
import { formatDate, formatDateTime, startOfMonthIso, todayIso } from '@/lib/format'
import { displayGhPhone } from '@/lib/phone'
import { signedUrl, uploadFile } from '@/lib/storage'
import { Badge, Button, Card, DataTable, DefinitionList, DocumentStatusPill, Drawer, EmptyState, FileUpload, Input, Modal, PageHeader, SkeletonRows, Tabs, Textarea, type Column } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import { ResourceForm } from '@/features/_framework/ResourceForm'
import { AuditPanel } from '@/features/_framework/Panels'
import { DirectSmsButton } from '@/features/sms/DirectSms'
import { useOptions } from '@/features/_framework/lookup'
import type { FieldSpec, Row } from '@/features/_framework/types'

function employeeFields(shifts: { value: string; label: string }[]): FieldSpec[] {
  const o = (xs: string[]) => xs.map((x) => ({ value: x, label: x.replace('_', ' ').replace(/^./, (c) => c.toUpperCase()) }))
  return [
    { name: 'staff_id', label: 'Staff ID', type: 'text', required: true, section: 'Personal' }, { name: 'first_name', label: 'First name', type: 'text', required: true }, { name: 'last_name', label: 'Last name', type: 'text', required: true },
    { name: 'other_names', label: 'Other names', type: 'text' }, { name: 'date_of_birth', label: 'Date of birth', type: 'date' }, { name: 'gender', label: 'Gender', type: 'select', options: o(['male', 'female', 'other']) },
    { name: 'phone', label: 'Phone (OTP login)', type: 'phone' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'address', label: 'Address', type: 'text' },
    { name: 'ghana_card_no', label: 'Ghana Card number', type: 'text', perm: 'hr.edit' }, { name: 'ssnit_no', label: 'SSNIT number', type: 'text', perm: 'hr.edit' },
    { name: 'emergency_contact_name', label: 'Emergency contact', type: 'text' }, { name: 'emergency_contact_phone', label: 'Emergency phone', type: 'phone' },
    { name: 'next_of_kin_name', label: 'Next of kin', type: 'text' }, { name: 'next_of_kin_phone', label: 'Next of kin phone', type: 'phone' }, { name: 'next_of_kin_relation', label: 'Relationship', type: 'text' },
    { name: 'department', label: 'Department', type: 'text', section: 'Employment' }, { name: 'job_title', label: 'Job title', type: 'text' },
    { name: 'manager_id', label: 'Manager', type: 'lookup', lookup: { table: 'employees', label: 'full_name', search: ['full_name', 'staff_id'] } },
    { name: 'employment_type', label: 'Employment type', type: 'select', options: o(['permanent', 'contract', 'casual', 'intern', 'national_service']) },
    { name: 'start_date', label: 'Start date', type: 'date' }, { name: 'end_date', label: 'End date', type: 'date' }, { name: 'shift_id', label: 'Shift', type: 'select', options: shifts },
    { name: 'salary_basis', label: 'Salary basis', type: 'select', options: o(['monthly', 'daily', 'hourly']) },
    { name: 'bank_name', label: 'Bank', type: 'text', perm: 'hr.edit' }, { name: 'bank_account_no', label: 'Bank account', type: 'text', perm: 'hr.edit' }, { name: 'momo_number', label: 'MoMo number', type: 'phone' },
    { name: 'status', label: 'Status', type: 'select', defaultValue: 'active', options: o(['active', 'on_leave', 'terminated']) }, { name: 'portal_enabled', label: 'Can use the staff app', type: 'checkbox', defaultValue: true }, { name: 'sms_opt_in', label: 'Receives SMS', type: 'checkbox', defaultValue: true },
  ]
}

export function EmployeesPage() {
  const shifts = useOptions('shifts', 'name', { order: 'name' })
  return (
    <ResourcePage config={{
      key: 'employees', title: 'Employees', singular: 'Employee', from: 'employees', select: 'id, staff_id, full_name, department, job_title, phone, status, branch_id, photo_path, start_date, employment_type', search: ['full_name', 'staff_id', 'phone'],
      branchCol: 'branch_id', branchField: 'branch_id', editPerm: 'hr.edit', viewPerm: 'hr.view', rowLink: (r) => `/app/hr/employees/${r.id as string}`, defaultSort: { key: 'full_name', dir: 'asc' }, importEntity: 'employees',
      filters: [{ key: 'status', label: 'Status', type: 'select', options: ['active', 'on_leave', 'terminated'].map((s) => ({ value: s, label: s.replace('_', ' ') })) }, { key: 'department', label: 'Department', type: 'text' }],
      columns: [
        { key: 'photo', header: '', cell: (r) => <span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-semibold">{String(r.full_name ?? '').split(' ').map((x) => x[0]).slice(0, 2).join('')}</span> },
        { key: 'staff_id', header: 'Staff ID', sortable: true }, { key: 'full_name', header: 'Name', sortable: true, mobile: 'title' }, { key: 'department', header: 'Department' },
        { key: 'job_title', header: 'Job title', mobile: 'subtitle' }, { key: 'phone', header: 'Phone', cell: (r) => displayGhPhone(r.phone as string) }, { key: 'employment_type', header: 'Type', hiddenByDefault: true },
        { key: 'start_date', header: 'Started', cell: (r) => formatDate(r.start_date as string), hiddenByDefault: true }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} />, mobile: 'meta' },
      ],
      fields: employeeFields(shifts.data ?? []),
    }} />
  )
}

export function EmployeeCard() {
  const { id } = useParams()
  const { can } = useSession()
  const qc = useQueryClient()
  const [tab, setTab] = useState('profile')
  const [edit, setEdit] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [docType, setDocType] = useState('')
  const [docExp, setDocExp] = useState('')
  const shifts = useOptions('shifts', 'name', { order: 'name' })
  const { data: e } = useQuery({ queryKey: ['employee', id], queryFn: async () => (await supabase.from('employees').select('*, shifts(name, start_time, end_time)').eq('id', id!).single()).data })
  const { data: att = [] } = useQuery({ queryKey: ['emp-att', id], enabled: tab === 'attendance', queryFn: async () => (await supabase.from('attendance_logs').select('*').eq('employee_id', id!).gte('work_date', startOfMonthIso(todayIso())).order('work_date', { ascending: false })).data ?? [] })
  const { data: leave = [] } = useQuery({ queryKey: ['emp-leave', id], enabled: tab === 'leave', queryFn: async () => (await supabase.from('leave_requests').select('*').eq('employee_id', id!).order('from_date', { ascending: false })).data ?? [] })
  const { data: docs = [] } = useQuery({ queryKey: ['emp-docs', id], enabled: tab === 'documents', queryFn: async () => (await supabase.from('employee_documents').select('*').eq('employee_id', id!).order('created_at', { ascending: false })).data ?? [] })
  const { data: photo } = useQuery({ queryKey: ['emp-photo', e?.photo_path], enabled: !!e?.photo_path, queryFn: async () => signedUrl('employee-docs', e!.photo_path!) })
  const { data: hist = [] } = useQuery({ queryKey: ['emp-hist', id], enabled: tab === 'history', queryFn: async () => (await supabase.from('employee_history').select('*').eq('employee_id', id!).order('at', { ascending: false })).data ?? [] })
  if (!e) return <SkeletonRows />
  return (
    <div className="space-y-4">
      <PageHeader title={e.full_name ?? ''} subtitle={`${e.staff_id} · ${e.job_title ?? ''} · ${e.department ?? ''}`} crumbs={[{ label: 'Employees', to: '/app/hr/employees' }, { label: e.full_name ?? '' }]} status={<DocumentStatusPill status={e.status} />}
        actions={can('hr.edit') && <>{e.phone && <DirectSmsButton phone={e.phone} relatedType="employee" relatedId={e.id} branchId={e.branch_id} defaultMessage={`Hello ${e.first_name}, `} />}<Button variant="outline" icon={<KeyRound className="h-4 w-4" />} onClick={() => setPinOpen(true)}>Set kiosk PIN</Button><Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>Edit</Button></>} />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'profile', label: 'Profile' }, { id: 'attendance', label: 'Attendance (this month)' }, { id: 'leave', label: 'Leave' }, { id: 'documents', label: 'Documents' }, { id: 'history', label: 'History' }, { id: 'audit', label: 'Audit' }]} />
      {tab === 'profile' && <Card><div className="flex gap-6">{photo && <img src={photo} alt="" className="hidden h-28 w-28 rounded-full object-cover sm:block" />}<DefinitionList columns={3} items={[
        { label: 'Phone', value: displayGhPhone(e.phone) }, { label: 'Email', value: e.email }, { label: 'Address', value: e.address }, { label: 'Date of birth', value: formatDate(e.date_of_birth) },
        { label: 'Ghana Card', value: e.ghana_card_no }, { label: 'SSNIT', value: e.ssnit_no }, { label: 'Employment', value: `${e.employment_type ?? ''} since ${formatDate(e.start_date)}` },
        { label: 'Shift', value: e.shifts ? `${(e.shifts as Row).name as string} ${(e.shifts as Row).start_time as string}–${(e.shifts as Row).end_time as string}` : '—' },
        { label: 'Emergency contact', value: `${e.emergency_contact_name ?? ''} ${displayGhPhone(e.emergency_contact_phone)}` }, { label: 'Next of kin', value: `${e.next_of_kin_name ?? ''} (${e.next_of_kin_relation ?? ''}) ${displayGhPhone(e.next_of_kin_phone)}` },
        { label: 'Bank / MoMo', value: [e.bank_name, e.bank_account_no, e.momo_number].filter(Boolean).join(' · ') }, { label: 'Kiosk PIN', value: e.portal_enabled ? 'Staff app enabled' : 'No staff app' },
      ]} /></div></Card>}
      {tab === 'attendance' && <Card bodyClassName="p-0">{att.length === 0 ? <EmptyState title="No attendance this month" /> : <table className="w-full text-sm"><tbody>{att.map((a) => <tr key={a.id} className="border-t border-border"><td className="px-3 py-2">{formatDate(a.work_date)}</td><td className="px-3">{formatDateTime(a.check_in_at)}</td><td className="px-3">{formatDateTime(a.check_out_at)}</td>
        <td className="px-3">{a.is_late && <Badge tone="amber">Late {a.late_minutes}m</Badge>} {a.out_of_geofence && <Badge tone="red">Outside geofence</Badge>} {a.missed_checkout && <Badge>Missed check-out</Badge>} {a.corrected && <Badge tone="purple">Corrected</Badge>}</td></tr>)}</tbody></table>}</Card>}
      {tab === 'leave' && <Card bodyClassName="p-0">{leave.length === 0 ? <EmptyState title="No leave requests" /> : <table className="w-full text-sm"><tbody>{leave.map((l) => <tr key={l.id} className="border-t border-border"><td className="px-3 py-2">{l.leave_type}</td><td className="px-3">{formatDate(l.from_date)} – {formatDate(l.to_date)}</td><td className="num px-3">{String(l.days)} days</td><td className="px-3"><DocumentStatusPill status={l.status} /></td></tr>)}</tbody></table>}</Card>}
      {tab === 'documents' && <Card>{docs.length === 0 ? <p className="mb-3 text-sm text-fg-muted">No HR documents yet.</p> : <ul className="mb-3 text-sm">{docs.map((d) => <li key={d.id} className="flex justify-between py-1"><span>{d.doc_type}{d.expires_on ? ` · expires ${formatDate(d.expires_on)}` : ''}</span><Button size="sm" variant="ghost" onClick={async () => window.open(await signedUrl('employee-docs', d.file_path), '_blank', 'noopener')}>Open</Button></li>)}</ul>}
        {can('hr.edit') && <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3"><Input label="Document type" value={docType} onChange={(ev) => setDocType(ev.target.value)} placeholder="Contract, payslip, ID…" /><Input label="Expires" type="date" value={docExp} onChange={(ev) => setDocExp(ev.target.value)} />
          <FileUpload label="Upload" disabled={!docType} onFiles={async ([f]) => {
            const path = `${e.org_id}/${e.branch_id}/employee/${e.id}/${Date.now()}-${f.name.replace(/[^\w.-]+/g, '_')}`
            await uploadFile('employee-docs', path, f)
            const { error } = await supabase.from('employee_documents').insert({ org_id: e.org_id, branch_id: e.branch_id, employee_id: e.id, doc_type: docType, file_path: path, expires_on: docExp || null })
            if (error) return toast.error(friendlyError(error))
            setDocType(''); setDocExp(''); toast.success('Document added – the employee can see it in the staff app'); await qc.invalidateQueries({ queryKey: ['emp-docs', id] })
          }} /></div>}</Card>}
      {tab === 'history' && <Card><ol className="space-y-1 text-sm">{hist.map((h) => <li key={h.id}>{formatDateTime(h.at)} · <b>{h.event}</b> {h.details ? JSON.stringify(h.details) : ''}</li>)}</ol></Card>}
      {tab === 'audit' && <AuditPanel table="employees" recordId={e.id} />}
      <Drawer open={edit} onClose={() => setEdit(false)} title="Edit employee" footer={<Button type="submit" form="emp-edit">Save</Button>}>
        <ResourceForm formId="emp-edit" fields={employeeFields(shifts.data ?? [])} initial={e as unknown as Row} onSubmit={async (v) => { const { error } = await supabase.from('employees').update(v as never).eq('id', e.id); if (error) return toast.error(friendlyError(error)); toast.success('Saved'); setEdit(false); await qc.invalidateQueries({ queryKey: ['employee', id] }) }} />
      </Drawer>
      <Modal open={pinOpen} onClose={() => setPinOpen(false)} title="Set kiosk PIN" size="sm" footer={<Button disabled={!/^\d{4,6}$/.test(pin)} onClick={async () => { try { await rpc('set_kiosk_pin', { p_employee: e.id, p_pin: pin }); toast.success('PIN set'); setPin(''); setPinOpen(false) } catch (err) { toast.error((err as Error).message) } }}>Save PIN</Button>}>
        <Input label="4–6 digit PIN" type="password" inputMode="numeric" value={pin} onChange={(ev) => setPin(ev.target.value.replace(/\D/g, ''))} hint="Used with the staff ID at the shared attendance tablet." />
      </Modal>
    </div>
  )
}

export function LeavePage() {
  const { branchId, can } = useSession()
  const qc = useQueryClient()
  const [decide, setDecide] = useState<{ row: Row; approve: boolean } | null>(null)
  const [note, setNote] = useState('')
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'leave_requests', select: '*, employees(full_name, staff_id)', search: ['reason'], branchCol: 'branch_id', branchId, defaultSort: { key: 'from_date', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'employee', header: 'Employee', mobile: 'title', cell: (r) => `${String((r.employees as Row | null)?.full_name ?? '')}` }, { key: 'leave_type', header: 'Type', mobile: 'subtitle' },
    { key: 'dates', header: 'Dates', cell: (r) => `${formatDate(r.from_date as string)} – ${formatDate(r.to_date as string)}` }, { key: 'days', header: 'Days', align: 'right' }, { key: 'reason', header: 'Reason' },
    { key: 'status', header: 'Status', mobile: 'meta', cell: (r) => <span className="flex items-center gap-1"><DocumentStatusPill status={r.status as string} />{r.status === 'pending' && can('hr.leave.approve') && <><Button size="sm" onClick={(e) => { e.stopPropagation(); setNote(''); setDecide({ row: r, approve: true }) }}>Approve</Button><Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setNote(''); setDecide({ row: r, approve: false }) }}>Reject</Button></>}</span> },
  ]
  return (
    <div>
      <PageHeader title="Leave requests" subtitle="Staff request leave in the staff app; approved days count as leave, not absence, in the monthly sheet." />
      <DataTable<Row> id="leave" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Leave requests" filters={[{ key: 'status', label: 'Status', type: 'select', options: ['pending', 'approved', 'rejected', 'cancelled'].map((s) => ({ value: s, label: s })) }]} />
      <Modal open={!!decide} onClose={() => setDecide(null)} title={decide?.approve ? 'Approve leave' : 'Reject leave'} size="sm" footer={<Button variant={decide?.approve ? 'primary' : 'danger'} onClick={async () => { try { await rpc('decide_leave', { p_id: decide!.row.id as string, p_approve: decide!.approve, p_note: note }); toast.success('Decision saved – employee notified'); setDecide(null); await qc.invalidateQueries({ queryKey: ['dt', 'leave'] }) } catch (e) { toast.error((e as Error).message) } }}>{decide?.approve ? 'Approve' : 'Reject'}</Button>}>
        <Textarea label="Note to the employee (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </div>
  )
}

export function ShiftsPage() {
  return (
    <ResourcePage config={{
      key: 'shifts', title: 'Shifts', singular: 'Shift', from: 'shifts', search: ['name'], branchCol: null, editPerm: 'hr.edit', viewPerm: 'hr.view', defaultSort: { key: 'name', dir: 'asc' },
      columns: [{ key: 'name', header: 'Name', mobile: 'title' }, { key: 'start_time', header: 'Start' }, { key: 'end_time', header: 'End' }, { key: 'grace_minutes', header: 'Grace (min)', align: 'right' }, { key: 'work_days', header: 'Work days', cell: (r) => ((r.work_days as number[]) ?? []).map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', '), mobile: 'subtitle' }],
      fields: [{ name: 'name', label: 'Name', type: 'text', required: true }, { name: 'start_time', label: 'Start', type: 'time', required: true }, { name: 'end_time', label: 'End', type: 'time', required: true }, { name: 'grace_minutes', label: 'Grace minutes before “late”', type: 'number', defaultValue: 10 },
        { name: 'work_days', label: 'Work days (0 = Sun … 6 = Sat)', type: 'tags', defaultValue: ['1', '2', '3', '4', '5', '6'] }],
      transform: (v) => ({ ...v, work_days: ((v.work_days as string[]) ?? []).map(Number) }),
    }} />
  )
}

export function HolidaysPage() {
  return (
    <ResourcePage config={{
      key: 'holidays', title: 'Public holidays', singular: 'Holiday', description: 'Ghana public holidays are seeded; check each year’s gazette and add or move dates here.', from: 'holidays', search: ['name'], branchCol: null, editPerm: 'hr.edit', viewPerm: 'hr.view', defaultSort: { key: 'holiday_date', dir: 'asc' }, deletable: true,
      columns: [{ key: 'holiday_date', header: 'Date', sortable: true, cell: (r) => formatDate(r.holiday_date as string), mobile: 'meta' }, { key: 'name', header: 'Holiday', mobile: 'title' }],
      fields: [{ name: 'holiday_date', label: 'Date', type: 'date', required: true }, { name: 'name', label: 'Name', type: 'text', required: true }],
    }} />
  )
}
