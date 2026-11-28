import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Camera, Clock, FileText, LogIn, LogOut, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { rpc } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { formatDate, formatDateTime, todayIso } from '@/lib/format'
import { signedUrl, uploadFile } from '@/lib/storage'
import { Badge, Button, Card, DocumentStatusPill, EmptyState, Input, Select, SkeletonRows, StatCard, Textarea } from '@/components/ui'
import { OtpLogin } from '@/features/auth/OtpLogin'

export function StaffLogin() {
  const navigate = useNavigate()
  return <div className="mx-auto max-w-sm px-4 pt-16"><OtpLogin kind="employee" title="Staff sign-in" onDone={() => navigate('/staff')} /></div>
}

function useMe() {
  return useQuery({ queryKey: ['staff-me'], queryFn: async () => (await supabase.from('employees').select('id, org_id, branch_id, full_name, staff_id, job_title, shifts(name, start_time, end_time, grace_minutes)').single()).data })
}

export function StaffLayout() {
  const { signOut } = useSession()
  const { data: me } = useMe()
  const items = [['/staff', 'Check in', Clock], ['/staff/history', 'History', CalendarDays], ['/staff/leave', 'Leave', CalendarDays], ['/staff/documents', 'Documents', FileText]] as const
  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <header className="flex items-center justify-between border-b border-border bg-white px-4 py-3 dark:bg-slate-900"><div><div className="font-semibold">{me?.full_name ?? 'Staff'}</div><div className="text-xs text-fg-muted">{me?.staff_id} · {me?.job_title}</div></div><Button variant="ghost" size="sm" icon={<LogOut className="h-4 w-4" />} onClick={() => void signOut()}>Sign out</Button></header>
      <main className="mx-auto w-full max-w-lg flex-1 p-4 pb-24"><Outlet /></main>
      <nav className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-border bg-white dark:bg-slate-900" aria-label="Staff">{items.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/staff'} className={({ isActive }) => `flex min-h-touch flex-col items-center justify-center py-2 text-xs ${isActive ? 'text-primary' : 'text-fg-muted'}`}><Icon className="h-5 w-5" />{label}</NavLink>)}</nav>
    </div>
  )
}

/** GPS check-in/out against the branch geofence, with an optional selfie. */
export function StaffCheckIn() {
  const { data: me } = useMe()
  const qc = useQueryClient()
  const video = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [selfie, setSelfie] = useState<Blob | null>(null)
  const [pos, setPos] = useState<{ lat: number; lng: number; acc: number } | null>(null)
  const [geoErr, setGeoErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (!navigator.geolocation) { setGeoErr('Location is not available on this phone'); return }
    const w = navigator.geolocation.watchPosition((p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); setGeoErr(null) }, (e) => setGeoErr(e.message), { enableHighAccuracy: true })
    return () => navigator.geolocation.clearWatch(w)
  }, [])
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream])
  const { data: today } = useQuery({ queryKey: ['att-today'], queryFn: async () => (await supabase.from('attendance_logs').select('*').eq('work_date', todayIso()).maybeSingle()).data })
  const openCamera = async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } }); setStream(s); setTimeout(() => { if (video.current) { video.current.srcObject = s; void video.current.play() } }, 50) } catch { toast.error('Camera not available') } }
  const snap = () => {
    if (!video.current) return
    const c = document.createElement('canvas'); c.width = 480; c.height = Math.round((video.current.videoHeight / video.current.videoWidth) * 480) || 360
    c.getContext('2d')!.drawImage(video.current, 0, 0, c.width, c.height)
    c.toBlob((b) => setSelfie(b), 'image/jpeg', 0.8)
    stream?.getTracks().forEach((t) => t.stop()); setStream(null)
  }
  const punch = async (action: 'in' | 'out') => {
    if (!pos) return toast.error('Waiting for your location…')
    setBusy(true)
    try {
      let path: string | null = null
      if (selfie && me) path = await uploadFile('employee-docs', `${me.org_id}/${me.branch_id}/selfie/${me.id}/${todayIso()}-${action}-${Date.now()}.jpg`, selfie, 'image/jpeg')
      const r = (await rpc('attendance_punch', { p_action: action, p_lat: pos.lat, p_lng: pos.lng, p_selfie: path as string })) as unknown as { is_late: boolean; late_minutes: number; out_of_geofence: boolean }
      toast[r.out_of_geofence ? 'warning' : 'success'](action === 'in' ? `Checked in${r.is_late ? ` – ${r.late_minutes} min late` : ''}${r.out_of_geofence ? ' (outside the branch area – your manager will review)' : ''}` : 'Checked out')
      setSelfie(null); await qc.invalidateQueries({ queryKey: ['att-today'] })
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  if (!me) return <SkeletonRows />
  const shift = me.shifts as { name: string; start_time: string; end_time: string } | null
  return (
    <div className="space-y-4">
      <Card><div className="text-center"><div className="text-4xl font-bold tabular-nums">{now.toLocaleTimeString()}</div><div className="text-sm text-fg-muted">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>{shift && <div className="mt-1 text-sm">Shift {shift.name}: {shift.start_time.slice(0, 5)} – {shift.end_time.slice(0, 5)}</div>}</div></Card>
      {today && <Card><div className="flex justify-between text-sm"><span>In: <b>{formatDateTime(today.check_in_at)}</b></span><span>Out: <b>{today.check_out_at ? formatDateTime(today.check_out_at) : '—'}</b></span></div><div className="mt-1 flex gap-1">{today.is_late && <Badge tone="amber">Late {today.late_minutes} min</Badge>}{today.out_of_geofence && <Badge tone="red">Outside branch area</Badge>}</div></Card>}
      <Card title="Selfie (optional)">
        {stream ? <div className="space-y-2"><video ref={video} className="w-full rounded-brand bg-black" muted playsInline /><Button className="w-full" onClick={snap}>Take photo</Button></div>
          : selfie ? <div className="space-y-2"><img src={URL.createObjectURL(selfie)} alt="Your selfie" className="mx-auto h-40 rounded-brand" /><Button variant="ghost" className="w-full" onClick={() => setSelfie(null)}>Retake</Button></div>
            : <Button variant="outline" className="w-full" icon={<Camera className="h-4 w-4" />} onClick={() => void openCamera()}>Open camera</Button>}
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Button size="lg" className="h-16" loading={busy} disabled={!!today} icon={<LogIn className="h-6 w-6" />} onClick={() => void punch('in')}>Check in</Button>
        <Button size="lg" variant="outline" className="h-16" loading={busy} disabled={!today || !!today.check_out_at} icon={<LogOut className="h-6 w-6" />} onClick={() => void punch('out')}>Check out</Button>
      </div>
      <p className="text-center text-xs text-fg-muted"><MapPin className="mr-1 inline h-3 w-3" />{geoErr ? `Location: ${geoErr}` : pos ? `Location ready (±${Math.round(pos.acc)} m)` : 'Getting your location…'}</p>
    </div>
  )
}

export function StaffHistory() {
  const { data = [], isLoading } = useQuery({ queryKey: ['att-history'], queryFn: async () => (await supabase.from('attendance_logs').select('*').order('work_date', { ascending: false }).limit(62)).data ?? [] })
  if (isLoading) return <SkeletonRows />
  const month = data.filter((d) => d.work_date.slice(0, 7) === todayIso().slice(0, 7))
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3"><StatCard label="Days this month" value={String(month.length)} /><StatCard label="Late" value={String(month.filter((d) => d.is_late).length)} /><StatCard label="Hours" value={(month.reduce((a, d) => a + Number(d.worked_minutes ?? 0), 0) / 60).toFixed(1)} /></div>
      <Card bodyClassName="p-0">{data.length === 0 ? <EmptyState title="No attendance yet" /> : <ul className="divide-y divide-border text-sm">{data.map((d) => <li key={d.id} className="flex items-center justify-between px-4 py-2"><span>{formatDate(d.work_date)}<span className="block text-xs text-fg-muted">{new Date(d.check_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – {d.check_out_at ? new Date(d.check_out_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '…'}</span></span>
        <span className="flex gap-1">{d.is_late && <Badge tone="amber">Late</Badge>}{d.missed_checkout && <Badge>No check-out</Badge>}{d.corrected && <Badge tone="purple">Corrected</Badge>}</span></li>)}</ul>}</Card>
    </div>
  )
}

export function StaffLeave() {
  const { data: me } = useMe()
  const qc = useQueryClient()
  const [f, setF] = useState({ leave_type: 'annual', from_date: todayIso(), to_date: todayIso(), reason: '' })
  const { data = [] } = useQuery({ queryKey: ['my-leave'], queryFn: async () => (await supabase.from('leave_requests').select('*').order('from_date', { ascending: false })).data ?? [] })
  const days = Math.max(0, Math.round((new Date(f.to_date).getTime() - new Date(f.from_date).getTime()) / 86400000) + 1)
  return (
    <div className="space-y-4">
      <Card title="Request leave">
        <div className="space-y-3">
          <Select label="Type" value={f.leave_type} onChange={(e) => setF({ ...f, leave_type: e.target.value })} options={['annual', 'sick', 'maternity', 'paternity', 'compassionate', 'study', 'unpaid', 'other'].map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))} />
          <div className="grid grid-cols-2 gap-3"><Input label="From" type="date" value={f.from_date} onChange={(e) => setF({ ...f, from_date: e.target.value })} /><Input label="To" type="date" value={f.to_date} onChange={(e) => setF({ ...f, to_date: e.target.value })} /></div>
          <Textarea label="Reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          <Button className="w-full" disabled={!me || days < 1} onClick={async () => {
            const { error } = await supabase.from('leave_requests').insert({ org_id: me!.org_id, branch_id: me!.branch_id, employee_id: me!.id, leave_type: f.leave_type, from_date: f.from_date, to_date: f.to_date, days, reason: f.reason, status: 'pending' })
            if (error) return toast.error(error.message)
            toast.success('Leave request sent to your manager'); setF({ ...f, reason: '' }); await qc.invalidateQueries({ queryKey: ['my-leave'] })
          }}>Send request ({days} calendar day{days === 1 ? '' : 's'})</Button>
        </div>
      </Card>
      <Card title="My requests" bodyClassName="p-0">{data.length === 0 ? <EmptyState title="No requests" /> : <ul className="divide-y divide-border text-sm">{data.map((l) => <li key={l.id} className="flex justify-between px-4 py-2"><span>{l.leave_type} · {formatDate(l.from_date)} – {formatDate(l.to_date)}{l.decision_note && <span className="block text-xs text-fg-muted">{l.decision_note}</span>}</span><DocumentStatusPill status={l.status} /></li>)}</ul>}</Card>
    </div>
  )
}

export function StaffDocuments() {
  const { data = [], isLoading } = useQuery({ queryKey: ['my-docs'], queryFn: async () => (await supabase.from('employee_documents').select('*').order('created_at', { ascending: false })).data ?? [] })
  if (isLoading) return <SkeletonRows />
  return <Card title="My documents" bodyClassName="p-0">{data.length === 0 ? <EmptyState title="No documents" message="Payslips, contracts and letters from HR appear here." /> : <ul className="divide-y divide-border text-sm">{data.map((d) => <li key={d.id} className="flex items-center justify-between px-4 py-2"><span>{d.doc_type}{d.expires_on && <span className="block text-xs text-fg-muted">expires {formatDate(d.expires_on)}</span>}</span><Button size="sm" variant="outline" onClick={async () => { try { window.open(await signedUrl('employee-docs', d.file_path), '_blank', 'noopener') } catch (e) { toast.error((e as Error).message) } }}>Open</Button></li>)}</ul>}</Card>
}
