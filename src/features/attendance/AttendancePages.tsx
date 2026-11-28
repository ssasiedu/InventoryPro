import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LogIn, LogOut, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatDate, formatDateTime } from '@/lib/format'
import { exportRows } from '@/lib/export'
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Input, Modal, PageHeader, Select, StatCard, Textarea, type Column } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

const toLocalInput = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')

export function AttendanceLogsPage() {
  const { branchId, can } = useSession()
  const qc = useQueryClient()
  const [fix, setFix] = useState<Row | null>(null)
  const [vals, setVals] = useState({ in: '', out: '', reason: '' })
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'attendance_logs', select: '*, employees(full_name, staff_id)', branchCol: 'branch_id', branchId, defaultSort: { key: 'work_date', dir: 'desc' } }), [branchId])
  const cols: Column<Row>[] = [
    { key: 'work_date', header: 'Date', sortable: true, cell: (r) => formatDate(r.work_date as string) },
    { key: 'employee', header: 'Employee', mobile: 'title', cell: (r) => `${String((r.employees as Row | null)?.full_name ?? '')} (${String((r.employees as Row | null)?.staff_id ?? '')})` },
    { key: 'check_in_at', header: 'In', cell: (r) => formatDateTime(r.check_in_at as string), mobile: 'subtitle' }, { key: 'check_out_at', header: 'Out', cell: (r) => formatDateTime(r.check_out_at as string) },
    { key: 'worked_minutes', header: 'Hours', align: 'right', cell: (r) => (r.worked_minutes ? (Number(r.worked_minutes) / 60).toFixed(1) : '') },
    { key: 'flags', header: 'Flags', mobile: 'meta', cell: (r) => <span className="flex flex-wrap gap-1">{r.is_late ? <Badge tone="amber">Late {String(r.late_minutes)}m</Badge> : null}{r.is_early_leave ? <Badge tone="amber">Left early</Badge> : null}{r.out_of_geofence ? <Badge tone="red">Outside geofence</Badge> : null}{r.missed_checkout ? <Badge>Missed out</Badge> : null}{r.via_kiosk ? <Badge tone="teal">Kiosk</Badge> : null}{r.corrected ? <Badge tone="purple">Corrected</Badge> : null}</span> },
    { key: 'gps', header: 'GPS', cell: (r) => (r.in_lat ? <a className="text-primary" href={`https://maps.google.com/?q=${String(r.in_lat)},${String(r.in_lng)}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}><MapPin className="inline h-3 w-3" /> {r.in_distance_m ? `${Math.round(Number(r.in_distance_m))} m` : 'map'}</a> : '') },
    { key: 'fix', header: '', cell: (r) => can('hr.attendance.correct') && <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setVals({ in: toLocalInput(r.check_in_at as string), out: toLocalInput(r.check_out_at as string), reason: '' }); setFix(r) }}>Correct</Button> },
  ]
  return (
    <div>
      <PageHeader title="Attendance log" subtitle="Check-ins with GPS distance from the branch geofence. Corrections keep the original values in the audit trail." />
      <DataTable<Row> id="attendance" columns={cols} fetcher={fetcher} queryKey={[branchId]} exportName="Attendance log"
        filters={[{ key: 'work_date__from', label: 'From', type: 'date' }, { key: 'work_date__to', label: 'To', type: 'date' }, { key: 'is_late', label: 'Late', type: 'select', options: [{ value: 'true', label: 'Late only' }] }, { key: 'out_of_geofence', label: 'Geofence', type: 'select', options: [{ value: 'true', label: 'Outside only' }] }]} />
      <Modal open={!!fix} onClose={() => setFix(null)} title="Correct attendance" size="sm" footer={<Button disabled={vals.reason.trim().length < 3} onClick={async () => {
        try { await rpc('correct_attendance', { p_log: fix!.id as string, p_in: new Date(vals.in).toISOString(), p_out: (vals.out ? new Date(vals.out).toISOString() : null) as string, p_reason: vals.reason }); toast.success('Corrected'); setFix(null); await qc.invalidateQueries({ queryKey: ['dt', 'attendance'] }) } catch (e) { toast.error((e as Error).message) }
      }}>Save correction</Button>}>
        <div className="space-y-3"><Input label="Check-in" type="datetime-local" value={vals.in} onChange={(e) => setVals({ ...vals, in: e.target.value })} /><Input label="Check-out" type="datetime-local" value={vals.out} onChange={(e) => setVals({ ...vals, out: e.target.value })} /><Textarea label="Reason (required)" value={vals.reason} onChange={(e) => setVals({ ...vals, reason: e.target.value })} /></div>
      </Modal>
    </div>
  )
}

export function MonthlyAttendancePage() {
  const { can } = useSession()
  const working = useWorkingBranch()
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [lockOpen, setLockOpen] = useState(false)
  const qc = useQueryClient()
  const { data: rows = [] } = useQuery({ queryKey: ['att-month', working, year, month], enabled: !!working, queryFn: async () => (await rpc('rpt_attendance_month', { p_branch: working!, p_year: year, p_month: month })) as unknown as Row[] })
  const { data: lock } = useQuery({ queryKey: ['att-lock', working, year, month], enabled: !!working, queryFn: async () => (await supabase.from('attendance_months').select('*').eq('branch_id', working!).eq('year', year).eq('month', month).maybeSingle()).data })
  const cols = [['staff_id', 'Staff ID'], ['full_name', 'Name'], ['department', 'Department'], ['days_scheduled', 'Scheduled'], ['days_present', 'Present'], ['days_absent', 'Absent'], ['leave_days', 'Leave'], ['late_count', 'Late (times)'], ['late_minutes', 'Late (min)'], ['hours_worked', 'Hours'], ['overtime_hours', 'Overtime'], ['missed_checkouts', 'Missed out'], ['out_of_geofence', 'Outside geofence']] as const
  const data = lock?.status === 'locked' ? ((lock.snapshot as Row[]) ?? rows) : rows
  const totals = { present: data.reduce((a, r) => a + Number(r.days_present ?? 0), 0), absent: data.reduce((a, r) => a + Number(r.days_absent ?? 0), 0), late: data.reduce((a, r) => a + Number(r.late_count ?? 0), 0), ot: data.reduce((a, r) => a + Number(r.overtime_hours ?? 0), 0) }
  const exportCols = cols.map(([key, header]) => ({ key, header }))
  return (
    <div className="space-y-4">
      <PageHeader title="Monthly attendance" subtitle={lock?.status === 'locked' ? `Locked ${formatDateTime(lock.approved_at)} – figures are frozen for payroll.` : 'Review, then lock the month for payroll.'}
        actions={<div className="flex flex-wrap gap-2"><Select aria-label="Month" value={String(month)} onChange={(e) => setMonth(Number(e.target.value))} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: new Date(2000, i, 1).toLocaleString(undefined, { month: 'long' }) }))} />
          <Select aria-label="Year" value={String(year)} onChange={(e) => setYear(Number(e.target.value))} options={[year - 1, year, year + 1].map((y) => ({ value: String(y), label: String(y) }))} />
          <Button variant="outline" onClick={() => exportRows(data, exportCols, 'xlsx', `Attendance ${year}-${String(month).padStart(2, '0')}`)}>Export for payroll</Button>
          {can('hr.attendance.lock') && lock?.status !== 'locked' && <Button onClick={() => setLockOpen(true)}>Approve and lock</Button>}</div>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Days present" value={String(totals.present)} /><StatCard label="Days absent" value={String(totals.absent)} tone={totals.absent ? 'warn' : 'default'} /><StatCard label="Late arrivals" value={String(totals.late)} /><StatCard label="Overtime hours" value={totals.ot.toFixed(1)} /></div>
      <Card bodyClassName="overflow-x-auto p-0">
        {data.length === 0 ? <EmptyState title="No employees in this branch" /> : (
          <table className="w-full min-w-[1000px] text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr>{cols.map(([k, h]) => <th key={k} className={`px-3 py-2 ${['staff_id', 'full_name', 'department'].includes(k) ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr></thead>
            <tbody>{data.map((r) => <tr key={String(r.employee_id)} className="border-t border-border">{cols.map(([k]) => <td key={k} className={`px-3 py-1.5 ${['staff_id', 'full_name', 'department'].includes(k) ? '' : 'num'}`}>{String(r[k] ?? '')}</td>)}</tr>)}</tbody></table>
        )}
      </Card>
      <ConfirmDialog open={lockOpen} onClose={() => setLockOpen(false)} title="Lock this month?" confirmLabel="Lock" message="The monthly figures are saved as a snapshot. Corrections after locking are refused."
        onConfirm={async () => { try { await rpc('close_attendance_month', { p_branch: working!, p_year: year, p_month: month }); setLockOpen(false); toast.success('Month locked'); await qc.invalidateQueries({ queryKey: ['att-lock'] }) } catch (e) { toast.error((e as Error).message) } }} />
    </div>
  )
}

/** Shared tablet at the branch entrance: staff ID + PIN, device GPS is checked against the branch geofence. */
export function KioskPage() {
  const { app } = useSession()
  const [staffId, setStaffId] = useState('')
  const [pin, setPin] = useState('')
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null)
  const [geoErr, setGeoErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [clock, setClock] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (!navigator.geolocation) { setGeoErr('This device has no GPS'); return }
    const w = navigator.geolocation.watchPosition((p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); setGeoErr(null) }, (e) => setGeoErr(e.message), { enableHighAccuracy: true, maximumAge: 60_000 })
    return () => navigator.geolocation.clearWatch(w)
  }, [])
  const punch = async (action: 'in' | 'out') => {
    if (!pos) return toast.error('Waiting for the device location…')
    setBusy(true)
    try {
      const r = (await rpc('attendance_punch', { p_action: action, p_lat: pos.lat, p_lng: pos.lng, p_selfie: null as unknown as string, p_kiosk_staff_id: staffId.trim(), p_pin: pin })) as unknown as Row
      toast.success(action === 'in' ? `Welcome! Checked in${r.is_late ? ` – ${String(r.late_minutes)} minutes late` : ''}` : 'Checked out – see you tomorrow')
      setStaffId(''); setPin('')
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center">
      <div className="card space-y-5 p-6 text-center">
        <div><div className="text-sm text-fg-muted">{app?.org?.trading_name}</div><div className="text-4xl font-bold tabular-nums">{clock.toLocaleTimeString()}</div><div className="text-sm">{clock.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div></div>
        <Input label="Staff ID" autoFocus value={staffId} onChange={(e) => setStaffId(e.target.value.toUpperCase())} className="h-14 text-center text-xl" />
        <Input label="PIN" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="h-14 text-center text-xl tracking-widest" />
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" className="h-16 text-lg" loading={busy} disabled={!staffId || pin.length < 4} icon={<LogIn className="h-6 w-6" />} onClick={() => void punch('in')}>Check in</Button>
          <Button size="lg" variant="outline" className="h-16 text-lg" loading={busy} disabled={!staffId || pin.length < 4} icon={<LogOut className="h-6 w-6" />} onClick={() => void punch('out')}>Check out</Button>
        </div>
        <p className="text-xs text-fg-muted">{geoErr ? `Location: ${geoErr}` : pos ? `Location ready (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})` : 'Getting location…'}</p>
      </div>
    </div>
  )
}
