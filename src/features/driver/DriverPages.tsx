import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ClipboardList, Fuel, LogOut, MapPin, Navigation, Phone, Truck, Wallet, Wrench } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { callEdge, rpc } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { formatDate, formatDateTime } from '@/lib/format'
import { displayGhPhone } from '@/lib/phone'
import { resizeImage, uploadFile } from '@/lib/storage'
import { documentPdf } from '@/lib/docPdf'
import { Badge, Button, Card, DocumentStatusPill, EmptyState, FileUpload, Input, Modal, Select, SignatureField, SkeletonRows, StatCard, Textarea } from '@/components/ui'
import { OtpLogin } from '@/features/auth/OtpLogin'
import type { Row } from '@/features/_framework/types'

type Detail = { job: Row; items: Row[]; driver: Row | null; vehicle: Row | null; branch: Row | null; company: Row | null; waybill_no: string | null; pod: Row | null; driver_amount?: number }
type Uploader = (blob: Blob, name: string) => Promise<string>

const blobToBase64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = rej; r.readAsDataURL(b) })
const gps = () => new Promise<{ lat: number; lng: number } | null>((res) => { if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(null), { enableHighAccuracy: true, timeout: 15000 }) })

/** Shared job screen for the waybill link (token) and the logged-in driver app. */
function JobView({ d, act, upload, onChanged }: { d: Detail; act: (action: string, data?: Row) => Promise<unknown>; upload: Uploader; onChanged: () => void }) {
  const [podOpen, setPodOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sig, setSig] = useState<Blob | null>(null)
  const [photos, setPhotos] = useState<File[]>([])
  const [rec, setRec] = useState({ name: String(d.job.contact_name ?? ''), phone: String(d.job.contact_phone ?? ''), notes: '' })
  const j = d.job
  const status = String(j.status)
  const run = async (action: string, data?: Row, msg?: string) => { setBusy(true); try { await act(action, data); if (msg) toast.success(msg); onChanged() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) } }
  const deliver = async () => {
    if (!sig) return toast.error('Ask the recipient to sign')
    if (!rec.name.trim()) return toast.error('Enter the recipient’s name')
    setBusy(true)
    try {
      const pos = await gps()
      const signature_path = await upload(sig, `signature-${Date.now()}.png`)
      const photo_paths: string[] = []
      for (const p of photos) photo_paths.push(await upload(await resizeImage(p, 1600), `photo-${Date.now()}-${photo_paths.length}.jpg`))
      await act('deliver', { recipient_name: rec.name, recipient_phone: rec.phone, notes: rec.notes, signature_path, photo_paths, gps_lat: pos?.lat ?? null, gps_lng: pos?.lng ?? null })
      try {
        const pdf = await documentPdf({ title: 'Signed Waybill', docNo: String(d.waybill_no ?? j.doc_no), date: new Date().toISOString().slice(0, 10), company: { name: String(d.company?.name ?? ''), tin: (d.company?.tin as string) ?? null },
          party: { label: 'Received by', name: `${rec.name} ${rec.phone}` }, lines: d.items.map((i) => ({ description: String(i.description), qty: String(i.qty), amount: '' })), totals: { grandTotal: '' },
          footer: `Delivered ${new Date().toLocaleString()}${pos ? ` at ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}` : ''}. Signature on file.` }, false)
        await act('signed_pdf', { path: await upload(pdf, `waybill-${Date.now()}.pdf`) })
      } catch { /* the signed copy is a convenience; proof of delivery is already saved */ }
      toast.success('Delivery confirmed – thank you!')
      setPodOpen(false); onChanged()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><div><div className="text-xs text-fg-muted">{String(d.company?.name ?? '')} · Waybill {d.waybill_no}</div><h1 className="text-xl font-bold">{String(j.doc_no)}</h1></div><DocumentStatusPill status={status} /></div>
      <Card>
        <div className="space-y-2 text-sm">
          <div className="flex gap-2"><MapPin className="h-4 w-4 shrink-0 text-fg-muted" /><div><div className="text-xs text-fg-muted">From</div>{String(j.origin ?? d.branch?.name ?? '')}</div></div>
          <div className="flex gap-2"><Navigation className="h-4 w-4 shrink-0 text-primary" /><div><div className="text-xs text-fg-muted">To</div><b>{String(j.destination ?? '')}</b></div></div>
          {j.contact_name ? <div className="flex items-center gap-2"><Phone className="h-4 w-4 text-fg-muted" />{String(j.contact_name)} <a className="text-primary" href={`tel:${String(j.contact_phone)}`}>{displayGhPhone(j.contact_phone as string)}</a></div> : null}
          {j.scheduled_at ? <div>Scheduled {formatDateTime(j.scheduled_at as string)}</div> : null}
          {j.instructions ? <p className="rounded bg-amber-50 p-2 dark:bg-amber-950">{String(j.instructions)}</p> : null}
          {d.driver_amount !== undefined && d.driver_amount !== null && <div>Your pay for this job: <b>{formatMoney(String(d.driver_amount))}</b></div>}
          <a className="inline-flex items-center gap-1 text-primary" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(String(j.destination ?? ''))}`}><Navigation className="h-4 w-4" />Open in Maps</a>
        </div>
      </Card>
      <Card title="Items" bodyClassName="p-0"><ul className="divide-y divide-border text-sm">{d.items.map((i, n) => <li key={n} className="flex justify-between px-4 py-2"><span>{String(i.description)}</span><b>{String(i.qty)}</b></li>)}</ul></Card>
      <div className="grid gap-2">
        {status === 'assigned' && <Button size="lg" loading={busy} onClick={() => void run('accept', {}, 'Job accepted')}>Accept job</Button>}
        {['assigned', 'accepted'].includes(status) && <Button size="lg" variant={status === 'assigned' ? 'outline' : 'primary'} loading={busy} icon={<Truck className="h-5 w-5" />} onClick={() => void run('start', {}, 'Trip started – drive safely')}>Start trip</Button>}
        {['accepted', 'in_transit'].includes(status) && <Button size="lg" loading={busy} icon={<CheckCircle2 className="h-5 w-5" />} onClick={() => setPodOpen(true)}>Confirm delivery</Button>}
        {['delivered', 'verified'].includes(status) && d.pod && <Card><p className="text-sm">Delivered to <b>{String(d.pod.recipient_name)}</b> on {formatDateTime(d.pod.captured_at as string)}. {status === 'verified' ? 'Verified – the payment is in your next payout.' : 'Waiting for the office to verify.'}</p></Card>}
      </div>
      <Modal open={podOpen} onClose={() => setPodOpen(false)} title="Proof of delivery" footer={<Button size="lg" loading={busy} onClick={() => void deliver()}>Submit</Button>}>
        <div className="space-y-3">
          <Input label="Received by (name)" value={rec.name} onChange={(e) => setRec({ ...rec, name: e.target.value })} />
          <Input label="Recipient phone" type="tel" value={rec.phone} onChange={(e) => setRec({ ...rec, phone: e.target.value })} />
          <SignatureField label="Recipient signature" onChange={setSig} />
          <FileUpload label={photos.length ? `${photos.length} photo(s) added` : 'Add photos of the delivered goods'} accept="image/*" capture="environment" multiple onFiles={(f) => setPhotos((p) => [...p, ...f])} />
          <Textarea label="Notes (damage, shortages…)" value={rec.notes} onChange={(e) => setRec({ ...rec, notes: e.target.value })} />
          <p className="text-xs text-fg-muted"><MapPin className="mr-1 inline h-3 w-3" />Your location is recorded with the delivery.</p>
        </div>
      </Modal>
    </div>
  )
}

/** Opened from the SMS link – works without signing in; the link expires. */
export function WaybillTokenPage() {
  const { token } = useParams()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['waybill', token], retry: false, queryFn: async () => { const r = await supabase.rpc('waybill_view', { p_token: token! }); if (r.error) throw r.error; return r.data as unknown as Detail } })
  if (isLoading) return <SkeletonRows />
  if (error || !data) return <div className="mx-auto max-w-md p-6"><EmptyState title="This waybill link has expired or is not valid" message="Ask the office to resend it, or sign in to the driver app." action={<Link to="/driver/login"><Button>Driver sign-in</Button></Link>} /></div>
  const act = async (action: string, d?: Row) => { const r = await supabase.rpc('driver_job_action', { p_job: String(data.job.id), p_token: token!, p_action: action, p_data: (d ?? {}) as never }); if (r.error) throw new Error(r.error.message); return r.data }
  const upload: Uploader = async (blob, name) => (await callEdge<{ path: string }>('waybill-link', { action: 'upload', token, name, content_type: blob.type || 'application/octet-stream', data: await blobToBase64(blob) }, { anonymous: true })).path
  return <div className="mx-auto max-w-lg p-4"><JobView d={data} act={act} upload={upload} onChanged={() => void qc.invalidateQueries({ queryKey: ['waybill', token] })} /></div>
}

export function DriverLogin() {
  const navigate = useNavigate()
  return <div className="mx-auto max-w-sm px-4 pt-16"><OtpLogin kind="driver" title="Driver sign-in" onDone={() => navigate('/driver')} /></div>
}

export function DriverLayout() {
  const { signOut, app } = useSession()
  const items = [['/driver', 'Jobs', ClipboardList], ['/driver/earnings', 'Earnings', Wallet], ['/driver/vehicle', 'Vehicle', Wrench]] as const
  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <header className="flex items-center justify-between border-b border-border bg-white px-4 py-3 dark:bg-slate-900"><div className="font-semibold">{app?.org?.trading_name ?? 'Driver'}</div><Button variant="ghost" size="sm" icon={<LogOut className="h-4 w-4" />} onClick={() => void signOut()}>Sign out</Button></header>
      <main className="mx-auto w-full max-w-lg flex-1 p-4 pb-24"><Outlet /></main>
      <nav className="fixed inset-x-0 bottom-0 grid grid-cols-3 border-t border-border bg-white dark:bg-slate-900" aria-label="Driver">{items.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/driver'} className={({ isActive }) => `flex min-h-touch flex-col items-center justify-center py-2 text-xs ${isActive ? 'text-primary' : 'text-fg-muted'}`}><Icon className="h-5 w-5" />{label}</NavLink>)}</nav>
    </div>
  )
}

export function DriverJobs() {
  const { data = [], isLoading } = useQuery({ queryKey: ['driver-jobs'], refetchInterval: 60_000, queryFn: async () => (await supabase.from('job_orders').select('id, doc_no, destination, scheduled_at, status, job_type').neq('status', 'cancelled').order('scheduled_at', { ascending: false }).limit(50)).data ?? [] })
  if (isLoading) return <SkeletonRows />
  const active = data.filter((j) => ['assigned', 'accepted', 'in_transit'].includes(j.status))
  const done = data.filter((j) => !['assigned', 'accepted', 'in_transit'].includes(j.status))
  const row = (j: (typeof data)[number]) => <li key={j.id}><Link to={`/driver/jobs/${j.id}`} className="flex items-center justify-between gap-2 px-4 py-3"><span><b>{j.doc_no}</b><span className="block text-sm text-fg-muted">{j.destination} · {formatDate(j.scheduled_at)}</span></span><DocumentStatusPill status={j.status} /></Link></li>
  return (
    <div className="space-y-4">
      <Card title="Today and upcoming" bodyClassName="p-0">{active.length === 0 ? <EmptyState title="No active jobs" /> : <ul className="divide-y divide-border">{active.map(row)}</ul>}</Card>
      <Card title="Recent" bodyClassName="p-0">{done.length === 0 ? <EmptyState title="Nothing yet" /> : <ul className="divide-y divide-border">{done.slice(0, 20).map(row)}</ul>}</Card>
    </div>
  )
}

export function DriverJob() {
  const { id } = useParams()
  const { app } = useSession()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['driver-job', id], queryFn: async (): Promise<Detail | null> => {
    const { data: j } = await supabase.from('job_orders').select('*, job_order_items(description, qty), vehicles(registration_no, vehicle_type), branches(name, phone, address), proof_of_delivery(*)').eq('id', id!).single()
    if (!j) return null
    const { data: wb } = await supabase.from('waybills').select('doc_no').eq('job_id', id!).order('created_at').limit(1).maybeSingle()
    return { job: j as unknown as Row, items: (j.job_order_items as Row[]) ?? [], driver: null, vehicle: j.vehicles as Row | null, branch: j.branches as Row | null, company: { name: app?.org?.trading_name ?? '', tin: app?.org?.tin ?? null }, waybill_no: wb?.doc_no ?? null, pod: ((j.proof_of_delivery as Row[]) ?? [])[0] ?? null, driver_amount: j.driver_amount as number }
  } })
  if (!data) return <SkeletonRows />
  const act = async (action: string, d?: Row) => rpc('driver_job_action', { p_job: id!, p_token: null as unknown as string, p_action: action, p_data: (d ?? {}) as never })
  const upload: Uploader = async (blob, name) => uploadFile('signatures', `${String(data.job.org_id)}/${String(data.job.branch_id)}/pod/${id}/${name}`, blob, blob.type)
  return <JobView d={data} act={act} upload={upload} onChanged={() => { void qc.invalidateQueries({ queryKey: ['driver-job', id] }); void qc.invalidateQueries({ queryKey: ['driver-jobs'] }) }} />
}

export function DriverEarnings() {
  const { data: earnings = [] } = useQuery({ queryKey: ['driver-earnings'], queryFn: async () => (await supabase.from('driver_earnings').select('*').order('earned_on', { ascending: false }).limit(100)).data ?? [] })
  const { data: payouts = [] } = useQuery({ queryKey: ['driver-payouts'], queryFn: async () => (await supabase.from('driver_payout_lines').select('*, driver_payouts(doc_no, period_start, period_end, status, paid_at)').order('id', { ascending: false }).limit(24)).data ?? [] })
  const unpaid = earnings.filter((e) => !e.payout_id).reduce((a, e) => a + (e.kind === 'earning' || e.kind === 'adjustment' ? Number(e.amount) : -Math.abs(Number(e.amount))), 0)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3"><StatCard label="Not yet paid" value={formatMoney(unpaid.toFixed(2))} /><StatCard label="Jobs this month" value={String(earnings.filter((e) => e.kind === 'earning' && e.earned_on.slice(0, 7) === new Date().toISOString().slice(0, 7)).length)} /></div>
      <Card title="Earnings and deductions" bodyClassName="p-0">{earnings.length === 0 ? <EmptyState title="No earnings yet" /> : <ul className="divide-y divide-border text-sm">{earnings.map((e) => <li key={e.id} className="flex justify-between px-4 py-2"><span>{formatDate(e.earned_on)} · {e.description ?? e.kind}</span><span className={e.kind === 'earning' ? '' : 'text-red-700'}>{e.kind === 'earning' ? '' : '−'}{formatMoney(String(Math.abs(Number(e.amount))))}{e.payout_id && <Badge className="ml-1">paid</Badge>}</span></li>)}</ul>}</Card>
      <Card title="Payouts" bodyClassName="p-0">{payouts.length === 0 ? <EmptyState title="No payouts yet" /> : <ul className="divide-y divide-border text-sm">{payouts.map((p) => { const h = p.driver_payouts as Row | null; return <li key={p.id} className="flex justify-between px-4 py-2"><span>{String(h?.doc_no ?? '')} · {formatDate(h?.period_start as string)}–{formatDate(h?.period_end as string)}</span><span><b>{formatMoney(String(p.net))}</b> <DocumentStatusPill status={String(h?.status ?? '')} /></span></li> })}</ul>}</Card>
    </div>
  )
}

export function DriverVehicle() {
  const qc = useQueryClient()
  const { data: me } = useQuery({ queryKey: ['driver-me'], queryFn: async () => (await supabase.from('drivers').select('*, vehicles!drivers_assigned_vehicle_id_fkey(*)').single()).data })
  const { data: issues = [] } = useQuery({ queryKey: ['driver-issues'], queryFn: async () => (await supabase.from('vehicle_issues').select('*').order('created_at', { ascending: false }).limit(20)).data ?? [] })
  const { data: fuel = [] } = useQuery({ queryKey: ['driver-fuel'], queryFn: async () => (await supabase.from('fuel_logs').select('*').order('created_at', { ascending: false }).limit(20)).data ?? [] })
  const [issueOpen, setIssueOpen] = useState(false)
  const [fuelOpen, setFuelOpen] = useState(false)
  const [issue, setIssue] = useState({ description: '', category: 'engine', severity: 'medium' })
  const [photos, setPhotos] = useState<File[]>([])
  const [f, setF] = useState({ litres: '', unit_price: '', odometer: '', station: '' })
  if (!me) return <SkeletonRows />
  const v = me.vehicles as Row | null
  return (
    <div className="space-y-4">
      <Card title="My vehicle">{v ? <div className="text-sm"><div className="text-lg font-bold">{String(v.registration_no)}</div><div>{String(v.make ?? '')} {String(v.model ?? '')}</div><div className="mt-2"><DocumentStatusPill status={String(v.status)} /></div>
        <div className="mt-2 text-xs text-fg-muted">Insurance to {formatDate(v.insurance_expiry as string)} · Roadworthy to {formatDate(v.roadworthy_expiry as string)}</div></div> : <EmptyState title="No vehicle assigned" />}
        <div className="mt-2 text-xs text-fg-muted">Licence {me.licence_no} expires {formatDate(me.licence_expiry)}</div>
      </Card>
      {v && <div className="grid grid-cols-2 gap-2"><Button size="lg" variant="outline" icon={<Wrench className="h-5 w-5" />} onClick={() => setIssueOpen(true)}>Report issue</Button><Button size="lg" variant="outline" icon={<Fuel className="h-5 w-5" />} onClick={() => setFuelOpen(true)}>Request fuel</Button></div>}
      <Card title="My reports" bodyClassName="p-0"><ul className="divide-y divide-border text-sm">{issues.map((i) => <li key={i.id} className="flex justify-between px-4 py-2"><span>{formatDate(i.created_at)} · {i.description}</span><DocumentStatusPill status={i.status} /></li>)}{fuel.map((x) => <li key={x.id} className="flex justify-between px-4 py-2"><span>{formatDate(x.created_at)} · fuel {String(x.litres)} l</span><DocumentStatusPill status={x.status} /></li>)}</ul></Card>
      <Modal open={issueOpen} onClose={() => setIssueOpen(false)} title="Report a vehicle issue" footer={<Button onClick={async () => {
        try {
          const paths: string[] = []
          for (const p of photos) paths.push(await uploadFile('attachments', `${me.org_id}/${me.branch_id}/vehicle_issue/${Date.now()}-${paths.length}.jpg`, await resizeImage(p, 1600), 'image/jpeg').catch(() => ''))
          await rpc('report_vehicle_issue', { p_vehicle: String(v!.id), p_description: issue.description, p_category: issue.category, p_severity: issue.severity as 'medium', p_photos: paths.filter(Boolean) })
          toast.success('Reported – the fleet office has been notified'); setIssueOpen(false); setPhotos([]); await qc.invalidateQueries({ queryKey: ['driver-issues'] })
        } catch (e) { toast.error((e as Error).message) }
      }}>Send</Button>}>
        <div className="space-y-3"><Select label="What is wrong?" value={issue.category} onChange={(e) => setIssue({ ...issue, category: e.target.value })} options={[['engine', 'Engine'], ['tyres', 'Tyres'], ['brakes', 'Brakes'], ['electrical', 'Electrical / lights'], ['body', 'Body'], ['other', 'Other']].map(([a, b]) => ({ value: a, label: b }))} />
          <Select label="How serious?" value={issue.severity} onChange={(e) => setIssue({ ...issue, severity: e.target.value })} options={[{ value: 'low', label: 'Minor' }, { value: 'medium', label: 'Needs attention' }, { value: 'high', label: 'Serious' }, { value: 'blocking', label: 'Cannot drive' }]} />
          <Textarea label="Describe it" value={issue.description} onChange={(e) => setIssue({ ...issue, description: e.target.value })} />
          <FileUpload label={photos.length ? `${photos.length} photo(s)` : 'Add photos'} accept="image/*" capture="environment" multiple onFiles={(fs) => setPhotos((p) => [...p, ...fs])} /></div>
      </Modal>
      <Modal open={fuelOpen} onClose={() => setFuelOpen(false)} title="Request fuel" footer={<Button onClick={async () => { try { await rpc('request_fuel', { p_vehicle: String(v!.id), p_litres: Number(f.litres), p_unit_price: Number(f.unit_price), p_odometer: (f.odometer ? Number(f.odometer) : null) as number, p_station: f.station }); toast.success('Fuel request sent for approval'); setFuelOpen(false); await qc.invalidateQueries({ queryKey: ['driver-fuel'] }) } catch (e) { toast.error((e as Error).message) } }}>Send request</Button>}>
        <div className="grid grid-cols-2 gap-3"><Input label="Litres" inputMode="decimal" value={f.litres} onChange={(e) => setF({ ...f, litres: e.target.value })} /><Input label="Price per litre" inputMode="decimal" value={f.unit_price} onChange={(e) => setF({ ...f, unit_price: e.target.value })} />
          <Input label="Odometer (km)" inputMode="numeric" value={f.odometer} onChange={(e) => setF({ ...f, odometer: e.target.value })} /><Input label="Station" value={f.station} onChange={(e) => setF({ ...f, station: e.target.value })} /></div>
      </Modal>
    </div>
  )
}
