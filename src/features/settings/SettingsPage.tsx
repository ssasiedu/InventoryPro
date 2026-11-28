import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Plus, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { supabase, db } from '@/lib/supabase'
import { callEdge, friendlyError, rpc } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { formatDate } from '@/lib/format'
import { publicImageUrl, storagePath, uploadFile } from '@/lib/storage'
import { DEFAULT_THEME, FONT_CHOICES, applyTheme, readableOn, themeContrastIssues, type Theme } from '@/lib/theme'
import { Badge, Button, Card, Checkbox, ConfirmDialog, Drawer, EmptyState, FileUpload, Input, PageHeader, Select, Textarea } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

const SECTIONS = [
  ['company', 'Company'], ['branding', 'Branding'], ['documents', 'Documents'], ['numbering', 'Numbering'], ['rules', 'Business rules'], ['localisation', 'Localisation'],
  ['integrations', 'Integrations'], ['branches', 'Branches'], ['users', 'Users'], ['roles', 'Roles & permissions'], ['approvals', 'Approval rules'], ['posting', 'Posting rules'],
  ['notifications', 'Notifications'], ['security', 'My security'], ['whatsnew', 'What’s new'], ['demo', 'Demo data'],
] as const
type Section = (typeof SECTIONS)[number][0]

function useSettingSaver() {
  const { refresh } = useSession()
  return async (key: string, value: unknown, branch: string | null = null) => {
    try { await rpc('set_setting', { p_key: key, p_value: value as never, p_branch: branch as string }); await refresh(); toast.success('Saved') } catch (e) { toast.error((e as Error).message) }
  }
}

export function SettingsPage() {
  const { can } = useSession()
  const [section, setSection] = useState<Section>(() => (new URLSearchParams(window.location.search).get('tab') as Section) || 'company')
  const allowed = (s: Section) => {
    if (s === 'security' || s === 'notifications' || s === 'whatsnew') return true
    if (s === 'users') return can('users.manage')
    if (s === 'roles') return can('roles.manage')
    if (s === 'branding') return can('branding.edit') || can('settings.edit')
    if (s === 'branches') return can('branches.all') || can('settings.edit')
    return can('settings.edit') || can('settings.view')
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-4 lg:flex-row">
        <nav className="flex gap-1 overflow-x-auto lg:w-56 lg:flex-col" aria-label="Settings sections">
          {SECTIONS.filter(([s]) => allowed(s)).map(([s, label]) => <button key={s} className={`whitespace-nowrap rounded-brand px-3 py-2 text-left text-sm ${section === s ? 'bg-primary text-primary-fg' : 'hover:bg-muted'}`} onClick={() => setSection(s)} aria-current={section === s}>{label}</button>)}
        </nav>
        <div className="min-w-0 flex-1">
          {section === 'company' && <CompanySettings />}
          {section === 'branding' && <BrandingSettings />}
          {section === 'documents' && <DocumentSettings />}
          {section === 'numbering' && <NumberingSettings />}
          {section === 'rules' && <BusinessRules />}
          {section === 'localisation' && <Localisation />}
          {section === 'integrations' && <Integrations />}
          {section === 'branches' && <Branches />}
          {section === 'users' && <Users />}
          {section === 'roles' && <Roles />}
          {section === 'approvals' && <ApprovalRules />}
          {section === 'posting' && <PostingRules />}
          {section === 'notifications' && <NotificationPrefs />}
          {section === 'security' && <MySecurity />}
          {section === 'whatsnew' && <WhatsNew />}
          {section === 'demo' && <DemoData />}
        </div>
      </div>
    </div>
  )
}

export function CompanySettings() {
  const { app, can, refresh } = useSession()
  const [f, setF] = useState<Row>({})
  useEffect(() => { if (app?.org) setF(app.org as unknown as Row) }, [app?.org])
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  return (
    <Card title="Company profile" actions={can('settings.edit') && <Button onClick={async () => {
      const { error } = await supabase.from('organizations').update({ legal_name: f.legal_name as string, trading_name: f.trading_name as string, tin: f.tin as string, vat_number: f.vat_number as string, registered_address: f.registered_address as string, phone: f.phone as string, email: f.email as string, website: f.website as string, bank_details: f.bank_details as string, momo_details: f.momo_details as string }).eq('id', app!.org!.id)
      if (error) return toast.error(friendlyError(error)); await refresh(); toast.success('Company saved')
    }}>Save</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Legal name" value={String(f.legal_name ?? '')} onChange={set('legal_name')} /><Input label="Trading name" value={String(f.trading_name ?? '')} onChange={set('trading_name')} />
        <Input label="TIN" value={String(f.tin ?? '')} onChange={set('tin')} /><Input label="VAT registration number" value={String(f.vat_number ?? '')} onChange={set('vat_number')} />
        <Input label="Phone" value={String(f.phone ?? '')} onChange={set('phone')} /><Input label="Email" value={String(f.email ?? '')} onChange={set('email')} />
        <Input label="Website" value={String(f.website ?? '')} onChange={set('website')} /><Input label="Registered address" value={String(f.registered_address ?? '')} onChange={set('registered_address')} />
        <Textarea label="Bank details (printed on invoices)" value={String(f.bank_details ?? '')} onChange={set('bank_details')} /><Textarea label="MoMo details (printed on invoices)" value={String(f.momo_details ?? '')} onChange={set('momo_details')} />
      </div>
    </Card>
  )
}

export function BrandingSettings() {
  const { app, setting, can, refresh } = useSession()
  const save = useSettingSaver()
  const [t, setT] = useState<Theme>({ ...DEFAULT_THEME, ...((setting('theme', {}) as Partial<Theme>) ?? {}) })
  const issues = themeContrastIssues(t)
  useEffect(() => { applyTheme(t) }, [t])
  useEffect(() => () => applyTheme({ ...DEFAULT_THEME, ...((setting('theme', {}) as Partial<Theme>) ?? {}) }), []) // eslint-disable-line react-hooks/exhaustive-deps
  const upload = async (file: File, col: 'logo_light_path' | 'logo_dark_path' | 'favicon_path') => {
    const path = storagePath(app!.org!.id, null, 'branding', `${col}-${file.name}`)
    await uploadFile('branding', path, file)
    const { error } = await supabase.from('organizations').update({ [col]: path }).eq('id', app!.org!.id)
    if (error) return toast.error(friendlyError(error))
    await refresh(); toast.success('Uploaded')
  }
  const canEdit = can('branding.edit') || can('settings.edit')
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Brand" actions={canEdit && <><Button variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setT(DEFAULT_THEME)}>Defaults</Button><Button disabled={issues.length > 0} onClick={() => void save('theme', t)}>Save theme</Button></>}>
        <div className="grid gap-3 sm:grid-cols-3">
          {(['primary', 'secondary', 'accent'] as const).map((k) => <label key={k} className="text-sm"><span className="label">{k[0].toUpperCase() + k.slice(1)} colour</span><span className="flex items-center gap-2"><input type="color" aria-label={`${k} colour`} value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} className="h-10 w-12 rounded border border-border" /><input className="input h-10" value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} /></span></label>)}
          <Select label="Font" value={t.font} onChange={(e) => setT({ ...t, font: e.target.value })} options={FONT_CHOICES.map((f) => ({ value: f, label: f }))} />
          <Select label="Corner radius" value={t.radius} onChange={(e) => setT({ ...t, radius: e.target.value })} options={[['0', 'Square'], ['0.25rem', 'Small'], ['0.5rem', 'Medium'], ['0.75rem', 'Large'], ['1rem', 'Extra large']].map(([v, l]) => ({ value: v, label: l }))} />
          <Select label="Density" value={t.density} onChange={(e) => setT({ ...t, density: e.target.value as 'compact' })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} />
          <Select label="Default mode" value={t.mode} onChange={(e) => setT({ ...t, mode: e.target.value as 'system' })} options={[{ value: 'system', label: 'Follow device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          <Input label="Login welcome text" className="sm:col-span-2" value={t.login_welcome ?? ''} onChange={(e) => setT({ ...t, login_welcome: e.target.value })} />
        </div>
        {issues.length > 0 && <div className="mt-3 rounded-brand border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950" role="alert"><AlertTriangle className="mr-1 inline h-4 w-4" />Not enough contrast (WCAG AA needs 4.5:1): {issues.join('; ')}</div>}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div><div className="label">Logo (light backgrounds)</div>{app?.org?.logo_light_path && <img src={publicImageUrl(app.org.logo_light_path, 'branding')} alt="Logo" className="mb-2 h-12" />}{canEdit && <FileUpload label="Upload" accept="image/png,image/svg+xml,image/jpeg" onFiles={([f]) => void upload(f, 'logo_light_path')} />}</div>
          <div><div className="label">Logo (dark backgrounds)</div>{app?.org?.logo_dark_path && <img src={publicImageUrl(app.org.logo_dark_path, 'branding')} alt="Dark logo" className="mb-2 h-12 rounded bg-slate-800 p-1" />}{canEdit && <FileUpload label="Upload" accept="image/png,image/svg+xml" onFiles={([f]) => void upload(f, 'logo_dark_path')} />}</div>
          <div><div className="label">Favicon</div>{canEdit && <FileUpload label="Upload" accept="image/png,image/svg+xml,image/x-icon" onFiles={([f]) => void upload(f, 'favicon_path')} />}</div>
        </div>
      </Card>
      <Card title="Live preview">
        <div className="space-y-3 rounded-brand border border-border p-4">
          <div className="flex items-center justify-between rounded-brand p-3" style={{ background: t.secondary, color: readableOn(t.secondary) }}><b>{app?.org?.trading_name}</b><span className="text-xs">Top bar</span></div>
          <div className="flex flex-wrap gap-2"><Button>Primary action</Button><Button variant="outline">Secondary</Button><span className="rounded-full px-3 py-1 text-sm" style={{ background: t.accent, color: readableOn(t.accent) }}>Accent badge</span></div>
          <div className="card p-3"><div className="text-sm text-fg-muted">Total due</div><div className="text-2xl font-bold">GH₵ 12,345.67</div></div>
          <Input label="Sample input" placeholder="Type here" />
        </div>
      </Card>
    </div>
  )
}

function DocumentSettings() {
  const { setting, can } = useSession()
  const save = useSettingSaver()
  const [d, setD] = useState<Record<string, Row>>(() => (setting('documents', {}) as Record<string, Row>) ?? {})
  const types = [['sales_invoice', 'Sales invoice'], ['proforma', 'Proforma invoice'], ['receipt', 'Receipt'], ['statement', 'Statement'], ['waybill', 'Waybill'], ['purchase_order', 'Purchase order'], ['voucher', 'Payment voucher']]
  const set = (t: string, k: string, v: unknown) => setD((x) => ({ ...x, [t]: { ...(x[t] ?? {}), [k]: v } }))
  return (
    <Card title="Document designer" actions={can('settings.edit') && <Button onClick={() => void save('documents', d)}>Save</Button>}>
      <p className="mb-3 text-sm text-fg-muted">Default paper and layout per document. Cashiers can still pick another format when printing; the last choice is remembered per device.</p>
      <div className="space-y-4">{types.map(([t, label]) => (
        <fieldset key={t} className="grid gap-3 rounded-brand border border-border p-3 sm:grid-cols-4"><legend className="px-1 text-sm font-semibold">{label}</legend>
          <Select label="Paper" value={String(d[t]?.format ?? 'a4')} onChange={(e) => set(t, 'format', e.target.value)} options={[{ value: 'a4', label: 'A4' }, { value: 'pos80', label: '80 mm roll' }, { value: 'pos58', label: '58 mm roll' }]} />
          {['sales_invoice', 'proforma', 'receipt'].includes(t) && <Select label="Layout" value={String(d[t]?.layout ?? 'with_tax')} onChange={(e) => set(t, 'layout', e.target.value)} options={[{ value: 'with_tax', label: 'With tax breakdown' }, { value: 'without_tax', label: 'Tax-inclusive (no breakdown)' }]} />}
          <Input label="Watermark" value={String(d[t]?.watermark ?? '')} onChange={(e) => set(t, 'watermark', e.target.value || null)} />
          <Checkbox label="Signature lines" checked={Boolean(d[t]?.show_signature)} onChange={(v) => set(t, 'show_signature', v)} />
          <Textarea label="Terms" className="sm:col-span-2" value={String(d[t]?.terms ?? '')} onChange={(e) => set(t, 'terms', e.target.value)} /><Textarea label="Footer" className="sm:col-span-2" value={String(d[t]?.footer ?? '')} onChange={(e) => set(t, 'footer', e.target.value)} />
        </fieldset>
      ))}</div>
    </Card>
  )
}

function NumberingSettings() {
  const { can } = useSession()
  const qc = useQueryClient()
  const { data = [] } = useQuery({ queryKey: ['number-seqs'], queryFn: async () => (await supabase.from('number_sequences').select('*, branches(code)').order('doc_type')).data ?? [] })
  const [edit, setEdit] = useState<Record<string, Row>>({})
  return (
    <Card title="Document numbering" bodyClassName="p-0">
      <p className="p-4 text-sm text-fg-muted">Format: <code>BRANCH-PREFIX-YEAR-000001</code>. Invoices, receipts and journals get their number when posted, so there are no gaps. Numbers can only move forward.</p>
      {data.length === 0 ? <EmptyState title="Sequences are created with the first document of each type" /> : (
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Branch</th><th className="px-3 py-2 text-left">Document</th><th className="px-3 py-2 text-left">Prefix</th><th className="px-3 py-2 text-left">Year</th><th className="px-3 py-2 text-right">Padding</th><th className="px-3 py-2 text-right">Next number</th><th /></tr></thead>
          <tbody>{data.map((s) => { const e = edit[s.id] ?? {}; return <tr key={s.id} className="border-t border-border"><td className="px-3 py-1.5">{(s.branches as { code: string } | null)?.code ?? 'All'}</td><td className="px-3">{s.doc_type}</td>
            <td className="px-3"><input aria-label="Prefix" className="input h-8 w-24" disabled={!can('settings.edit')} value={String(e.prefix ?? s.prefix ?? '')} onChange={(ev) => setEdit((x) => ({ ...x, [s.id]: { ...e, prefix: ev.target.value } }))} /></td>
            <td className="px-3">{s.include_year ? s.year : '—'}</td><td className="num px-3">{s.padding}</td>
            <td className="px-3"><input aria-label="Next number" className="input h-8 w-24 text-right" disabled={!can('settings.edit')} value={String(e.next_no ?? s.next_no)} onChange={(ev) => setEdit((x) => ({ ...x, [s.id]: { ...e, next_no: ev.target.value } }))} /></td>
            <td className="px-3">{edit[s.id] && <Button size="sm" onClick={async () => {
              if (e.next_no !== undefined && Number(e.next_no) < Number(s.next_no)) return toast.error('The next number cannot go backwards')
              const { error } = await supabase.from('number_sequences').update({ prefix: (e.prefix ?? s.prefix) as string, next_no: Number(e.next_no ?? s.next_no) }).eq('id', s.id)
              if (error) return toast.error(friendlyError(error)); setEdit((x) => { const n = { ...x }; delete n[s.id]; return n }); await qc.invalidateQueries({ queryKey: ['number-seqs'] }); toast.success('Saved')
            }}>Save</Button>}</td></tr> })}</tbody></table>
      )}
    </Card>
  )
}

const RULES: { key: string; label: string; kind: 'number' | 'bool' | 'select' | 'text'; options?: string[]; hint?: string }[] = [
  { key: 'cashier_discount_pct', label: 'Cashier discount limit for walk-in / General tier (%)', kind: 'number', hint: 'Enforced by the database; above it needs a manager PIN or approval.' },
  { key: 'default_credit_mode', label: 'Default credit control for new customers', kind: 'select', options: ['block', 'warn'] },
  { key: 'cheque_clearing_days', label: 'Days for a cheque to clear', kind: 'number' }, { key: 'block_cheques_after_bounces', label: 'Refuse cheques after this many bounces', kind: 'number' },
  { key: 'proforma_validity_days', label: 'Proforma valid for (days)', kind: 'number' }, { key: 'reminder_days_before', label: 'Payment reminder SMS (days before due)', kind: 'number' },
  { key: 'serial_duplicate_mode', label: 'Duplicate serial numbers', kind: 'select', options: ['warn', 'block'] }, { key: 'default_warranty_days', label: 'Default warranty (days)', kind: 'number' },
  { key: 'grn_over_receipt_pct', label: 'Allow receiving more than ordered by (%)', kind: 'number' }, { key: 'price_recalc_mode', label: 'When cost changes', kind: 'select', options: ['auto', 'approval'], hint: 'auto = update prices immediately; approval = queue for approval' },
  { key: 'tax_rounding', label: 'Tax rounding', kind: 'select', options: ['invoice', 'line'] }, { key: 'journal_segregation', label: 'Journals must be posted by someone other than the creator', kind: 'bool' },
  { key: 'wht_rate_default', label: 'Default withholding tax rate (0.03 = 3%)', kind: 'number' }, { key: 'slow_moving_days', label: 'Slow-moving after (days)', kind: 'number' },
  { key: 'at_risk_days', label: 'Customer “at risk” after (days without purchase)', kind: 'number' }, { key: 'fleet_fuel_anomaly_pct', label: 'Flag fuel use worse than norm by (%)', kind: 'number' },
  { key: 'waybill_link_hours', label: 'Waybill links expire after (hours)', kind: 'number' }, { key: 'session_timeout_minutes', label: 'Sign out after inactivity (minutes)', kind: 'number' },
  { key: 'otp_length', label: 'OTP length', kind: 'number' }, { key: 'otp_ttl_seconds', label: 'OTP valid for (seconds)', kind: 'number' },
  { key: 'sms_quiet_start', label: 'No marketing SMS after', kind: 'text' }, { key: 'sms_quiet_end', label: 'No marketing SMS before', kind: 'text' }, { key: 'sms_cost_per_segment', label: 'SMS cost per segment (GH₵)', kind: 'number' },
  { key: 'store_enabled', label: 'Online store enabled', kind: 'bool' }, { key: 'store_delivery_charge', label: 'Store delivery charge (GH₵)', kind: 'number' }, { key: 'loyalty_points_per_ghs', label: 'Loyalty points per GH₵ (0 = off)', kind: 'number' },
  { key: 'app_base_url', label: 'Public app address (for SMS links)', kind: 'text', hint: 'e.g. https://inventory.example.com' },
]

export function BusinessRules() {
  const { setting, can, app, branchId } = useSession()
  const save = useSettingSaver()
  const [scope, setScope] = useState<string>('')
  const [vals, setVals] = useState<Record<string, unknown>>({})
  const v = (k: string) => (k in vals ? vals[k] : setting(k, ''))
  return (
    <Card title="Business rules" actions={<div className="flex gap-2"><Select aria-label="Scope" value={scope} onChange={(e) => setScope(e.target.value)} options={[{ value: '', label: 'Company default' }, ...((app?.branches ?? []).map((b) => ({ value: b.id, label: `Override for ${b.name}` })))]} />
      {can('settings.edit') && Object.keys(vals).length > 0 && <Button onClick={async () => { for (const [k, val] of Object.entries(vals)) await save(k, val, scope || null); setVals({}) }}>Save changes</Button>}</div>}>
      <div className="grid gap-4 sm:grid-cols-2">{RULES.map((r) => (
        <div key={r.key}>
          {r.kind === 'bool' ? <Checkbox label={r.label} checked={Boolean(v(r.key))} disabled={!can('settings.edit')} onChange={(x) => setVals((s) => ({ ...s, [r.key]: x }))} />
            : r.kind === 'select' ? <Select label={r.label} value={String(v(r.key) ?? '')} disabled={!can('settings.edit')} onChange={(e) => setVals((s) => ({ ...s, [r.key]: e.target.value }))} options={(r.options ?? []).map((o) => ({ value: o, label: o }))} />
              : <Input label={r.label} value={String(v(r.key) ?? '')} disabled={!can('settings.edit')} inputMode={r.kind === 'number' ? 'decimal' : undefined} onChange={(e) => setVals((s) => ({ ...s, [r.key]: r.kind === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value }))} />}
          {r.hint && <p className="mt-1 text-xs text-fg-muted">{r.hint}</p>}
        </div>
      ))}</div>
      <p className="mt-4 text-xs text-fg-muted">Showing the values in effect for {branchId ? 'the selected branch' : 'the company'}. Branch overrides apply only to that branch.</p>
    </Card>
  )
}

function Localisation() {
  const { setting, can } = useSession()
  const save = useSettingSaver()
  const [l, setL] = useState<Row>(() => (setting('localisation', {}) as Row) ?? {})
  return (
    <Card title="Localisation" actions={can('settings.edit') && <Button onClick={() => void save('localisation', l)}>Save</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="Language" value={String(l.language ?? 'en')} onChange={(e) => setL({ ...l, language: e.target.value })} options={[{ value: 'en', label: 'English' }]} hint="All screens use translation keys; more languages can be added in src/lib/i18n." />
        <Select label="Time zone" value={String(l.timezone ?? 'Africa/Accra')} onChange={(e) => setL({ ...l, timezone: e.target.value })} options={['Africa/Accra', 'Africa/Lagos', 'Africa/Abidjan', 'UTC'].map((z) => ({ value: z, label: z }))} />
        <Select label="Date format" value={String(l.date_format ?? 'DD/MM/YYYY')} onChange={(e) => setL({ ...l, date_format: e.target.value })} options={['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'].map((d) => ({ value: d, label: d }))} />
        <Input label="Currency code" value={String(l.currency_code ?? 'GHS')} onChange={(e) => setL({ ...l, currency_code: e.target.value.toUpperCase() })} /><Input label="Currency symbol" value={String(l.currency_symbol ?? 'GH₵')} onChange={(e) => setL({ ...l, currency_symbol: e.target.value })} />
        <Select label="First day of week" value={String(l.first_day_of_week ?? 1)} onChange={(e) => setL({ ...l, first_day_of_week: Number(e.target.value) })} options={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }]} />
      </div>
    </Card>
  )
}

function Integrations() {
  const { setting, can } = useSession()
  const save = useSettingSaver()
  const [h, setH] = useState<Row>(() => (setting('hubtel', {}) as Row) ?? {})
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-4">
      <Card title="Hubtel (MoMo payments and SMS)" actions={can('settings.edit') && <Button onClick={() => void save('hubtel', h)}>Save</Button>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Select label="Mode" value={String(h.mode ?? 'mock')} onChange={(e) => setH({ ...h, mode: e.target.value })} options={[{ value: 'mock', label: 'Mock (no real money or SMS)' }, { value: 'live', label: 'Live' }]} />
          <Input label="SMS sender ID (max 11 characters)" maxLength={11} value={String(h.sender_id ?? '')} onChange={(e) => setH({ ...h, sender_id: e.target.value })} />
          <Input label="Merchant account number" value={String(h.merchant_account ?? '')} onChange={(e) => setH({ ...h, merchant_account: e.target.value })} />
        </div>
        <p className="mt-3 text-sm text-fg-muted">API keys are <b>not</b> stored here. Set <code>HUBTEL_CLIENT_ID</code>, <code>HUBTEL_CLIENT_SECRET</code>, <code>HUBTEL_SMS_CLIENT_ID</code>, <code>HUBTEL_SMS_CLIENT_SECRET</code> and <code>HUBTEL_CALLBACK_TOKEN</code> with <code>supabase secrets set</code> (see README). The Edge Functions also need <code>HUBTEL_MODE=live</code> to leave mock mode.</p>
        <div className="mt-3 flex flex-wrap items-end gap-2"><Input label="Send a test SMS to" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Button variant="outline" loading={busy} disabled={!phone} onClick={async () => { setBusy(true); try { await rpc('send_direct_sms', { p_phone: phone, p_message: 'InventoryPro test message – your SMS settings work.', p_related_type: 'settings', p_related_id: null as unknown as string }); await callEdge('send-sms', {}); toast.success('Test queued and the SMS worker was triggered – check SMS log') } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) } }}>Send test</Button></div>
      </Card>
      <Card title="Tax authority (GRA E-VAT)"><p className="text-sm">No adapter is active. Invoices carry the TIN, tax breakdown and a QR code; an E-VAT / VSDC adapter can be plugged in without changing posting (src/lib/tax/adapter.ts).</p></Card>
    </div>
  )
}

export function Branches() {
  const { app, can, refresh } = useSession()
  const qc = useQueryClient()
  const [edit, setEdit] = useState<Row | null>(null)
  const { data = [] } = useQuery({ queryKey: ['branches-full'], queryFn: async () => (await supabase.from('branches').select('*').order('code')).data ?? [] })
  const save = async () => {
    const e = edit!
    try {
      if (!e.id) await rpc('create_branch', { p_org: app!.org!.id, p_code: String(e.code).toUpperCase(), p_name: String(e.name), p_address: (e.address ?? null) as string, p_phone: (e.phone ?? null) as string, p_lat: (e.gps_lat ? Number(e.gps_lat) : null) as number, p_lng: (e.gps_lng ? Number(e.gps_lng) : null) as number })
      else { const { error } = await supabase.from('branches').update({ name: e.name as string, address: e.address as string, phone: e.phone as string, email: e.email as string, gps_lat: e.gps_lat ? Number(e.gps_lat) : null, gps_lng: e.gps_lng ? Number(e.gps_lng) : null, geofence_radius_m: Number(e.geofence_radius_m ?? 150), allow_negative_stock: Boolean(e.allow_negative_stock), is_active: Boolean(e.is_active) }).eq('id', e.id as string); if (error) throw new Error(friendlyError(error)) }
      toast.success(e.id ? 'Branch saved' : 'Branch created with warehouse, bins, walk-in customer and cash accounts'); setEdit(null); await qc.invalidateQueries({ queryKey: ['branches-full'] }); await refresh()
    } catch (err) { toast.error((err as Error).message) }
  }
  return (
    <Card title="Branches" actions={(can('branches.all') || can('settings.edit')) && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ geofence_radius_m: 150, is_active: true })}>New branch</Button>} bodyClassName="p-0">
      <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Code</th><th className="px-3 py-2 text-left">Name</th><th className="px-3 py-2 text-left">Phone</th><th className="px-3 py-2 text-left">Geofence</th><th className="px-3 py-2 text-left">Negative stock</th><th className="px-3 py-2 text-left">Status</th></tr></thead>
        <tbody>{data.map((b) => <tr key={b.id} className="cursor-pointer border-t border-border hover:bg-muted" onClick={() => setEdit(b as unknown as Row)}><td className="px-3 py-2 font-mono">{b.code}</td><td className="px-3">{b.name}<div className="text-xs text-fg-muted">{b.address}</div></td><td className="px-3">{b.phone}</td><td className="px-3">{b.gps_lat ? `${b.geofence_radius_m} m` : <Badge tone="amber">No GPS</Badge>}</td><td className="px-3">{b.allow_negative_stock ? 'Allowed' : 'Blocked'}</td><td className="px-3">{b.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}</td></tr>)}</tbody></table>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Branch ${String(edit.code)}` : 'New branch'} footer={<Button onClick={() => void save()}>Save</Button>}>
        {edit && <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Code (3 letters)" maxLength={5} disabled={!!edit.id} value={String(edit.code ?? '')} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} /><Input label="Name" value={String(edit.name ?? '')} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <Input label="Address" className="sm:col-span-2" value={String(edit.address ?? '')} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /><Input label="Phone" value={String(edit.phone ?? '')} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /><Input label="Email" value={String(edit.email ?? '')} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
          <Input label="GPS latitude" value={String(edit.gps_lat ?? '')} onChange={(e) => setEdit({ ...edit, gps_lat: e.target.value })} /><Input label="GPS longitude" value={String(edit.gps_lng ?? '')} onChange={(e) => setEdit({ ...edit, gps_lng: e.target.value })} />
          <Button variant="outline" className="sm:col-span-2" onClick={() => navigator.geolocation?.getCurrentPosition((p) => setEdit({ ...edit, gps_lat: p.coords.latitude.toFixed(6), gps_lng: p.coords.longitude.toFixed(6) }), (err) => toast.error(err.message))}>Use this device’s location</Button>
          {!!edit.id && <><Input label="Attendance geofence radius (m)" inputMode="numeric" value={String(edit.geofence_radius_m ?? 150)} onChange={(e) => setEdit({ ...edit, geofence_radius_m: e.target.value })} />
            <Checkbox label="Allow selling below zero stock" checked={Boolean(edit.allow_negative_stock)} onChange={(v) => setEdit({ ...edit, allow_negative_stock: v })} /><Checkbox label="Active" checked={Boolean(edit.is_active)} onChange={(v) => setEdit({ ...edit, is_active: v })} /></>}
        </div>}
      </Drawer>
    </Card>
  )
}

export function Users() {
  const { app } = useSession()
  const qc = useQueryClient()
  const [edit, setEdit] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: users = [] } = useQuery({ queryKey: ['staff-users'], queryFn: async () => (await supabase.from('profiles').select('*, user_roles(role_id, roles(code, name)), user_branches(branch_id, is_default, is_manager)').order('full_name')).data ?? [] })
  const { data: roles = [] } = useQuery({ queryKey: ['roles'], queryFn: async () => (await supabase.from('roles').select('*').eq('portal_only', false).order('name')).data ?? [] })
  const branches = app?.branches ?? []
  const toggle = (k: string, v: string) => setEdit((e) => { const list = ((e?.[k] as string[]) ?? []); return { ...e!, [k]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] } })
  const open = (u?: (typeof users)[number]) => setEdit(u ? { user_id: u.id, full_name: u.full_name, email: u.email, phone: u.phone, is_active: u.is_active, max_discount_pct: u.max_discount_pct, default_branch_id: u.default_branch_id,
    role_codes: ((u.user_roles as { roles: { code: string } | null }[]) ?? []).map((r) => r.roles?.code).filter(Boolean), branch_ids: ((u.user_branches as { branch_id: string }[]) ?? []).map((b) => b.branch_id),
    manager_branch_ids: ((u.user_branches as { branch_id: string; is_manager: boolean }[]) ?? []).filter((b) => b.is_manager).map((b) => b.branch_id) } : { is_active: true, role_codes: [], branch_ids: [], manager_branch_ids: [] })
  const save = async () => {
    setBusy(true)
    try {
      if (!edit!.user_id) await callEdge('admin-users', { action: 'create', ...edit })
      else await rpc('upsert_staff_user', { p: edit as never })
      toast.success(edit!.user_id ? 'User saved' : 'User created – they must change the temporary password at first sign-in'); setEdit(null); await qc.invalidateQueries({ queryKey: ['staff-users'] })
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Card title="Staff users" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => open()}>Add user</Button>} bodyClassName="p-0">
      <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Name</th><th className="px-3 py-2 text-left">Roles</th><th className="px-3 py-2 text-left">Branches</th><th className="px-3 py-2 text-left">Last sign-in</th><th className="px-3 py-2 text-left">Status</th></tr></thead>
        <tbody>{users.map((u) => <tr key={u.id} className="cursor-pointer border-t border-border hover:bg-muted" onClick={() => open(u)}><td className="px-3 py-2">{u.full_name}<div className="text-xs text-fg-muted">{u.email}</div></td>
          <td className="px-3">{((u.user_roles as { roles: { name: string } | null }[]) ?? []).map((r, i) => <Badge key={i} className="mr-1">{r.roles?.name}</Badge>)}</td>
          <td className="px-3">{((u.user_branches as { branch_id: string }[]) ?? []).map((b) => branches.find((x) => x.id === b.branch_id)?.code).join(', ')}</td><td className="px-3">{formatDate(u.last_login_at)}</td><td className="px-3">{u.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</td></tr>)}</tbody></table>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.user_id ? String(edit.full_name) : 'Add user'} footer={<div className="flex gap-2">
        {!!edit?.user_id && <Button variant="outline" onClick={async () => { try { const r = await callEdge<{ temp_password: string }>('admin-users', { action: 'reset_password', user_id: edit.user_id }); toast.success(`Temporary password: ${r.temp_password}`, { duration: 30000 }) } catch (e) { toast.error((e as Error).message) } }}>Reset password</Button>}
        <Button loading={busy} onClick={() => void save()}>Save</Button></div>}>
        {edit && <div className="space-y-3">
          <Input label="Full name" value={String(edit.full_name ?? '')} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} />
          <Input label="Email (sign-in)" type="email" disabled={!!edit.user_id} value={String(edit.email ?? '')} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
          {!edit.user_id && <Input label="Temporary password (min 10 characters)" type="text" value={String(edit.password ?? '')} onChange={(e) => setEdit({ ...edit, password: e.target.value })} hint="Leave blank to generate one." />}
          <Input label="Phone" type="tel" value={String(edit.phone ?? '')} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
          <Input label="Personal discount limit (%) – blank uses the role rules" inputMode="decimal" value={String(edit.max_discount_pct ?? '')} onChange={(e) => setEdit({ ...edit, max_discount_pct: e.target.value === '' ? null : Number(e.target.value) })} />
          <div><div className="label">Roles</div><div className="grid grid-cols-2 gap-2">{roles.map((r) => <Checkbox key={r.id} label={r.name} checked={((edit.role_codes as string[]) ?? []).includes(r.code)} onChange={() => toggle('role_codes', r.code)} />)}</div></div>
          <div><div className="label">Branches (and manager of)</div>{branches.map((b) => <div key={b.id} className="flex items-center gap-4 py-1"><Checkbox label={b.name} checked={((edit.branch_ids as string[]) ?? []).includes(b.id)} onChange={() => toggle('branch_ids', b.id)} /><Checkbox label="Manager" checked={((edit.manager_branch_ids as string[]) ?? []).includes(b.id)} onChange={() => toggle('manager_branch_ids', b.id)} /></div>)}</div>
          <Select label="Default branch" value={String(edit.default_branch_id ?? '')} onChange={(e) => setEdit({ ...edit, default_branch_id: e.target.value })} options={branches.filter((b) => ((edit.branch_ids as string[]) ?? []).includes(b.id)).map((b) => ({ value: b.id, label: b.name }))} />
          <Checkbox label="Active (untick to disable sign-in)" checked={Boolean(edit.is_active)} onChange={(v) => setEdit({ ...edit, is_active: v })} />
        </div>}
      </Drawer>
    </Card>
  )
}

function Roles() {
  const { app } = useSession()
  const qc = useQueryClient()
  const [roleId, setRoleId] = useState('')
  const [filter, setFilter] = useState('')
  const { data: roles = [] } = useQuery({ queryKey: ['roles-all'], queryFn: async () => (await supabase.from('roles').select('*').order('name')).data ?? [] })
  const { data: perms = [] } = useQuery({ queryKey: ['permissions'], queryFn: async () => (await supabase.from('permissions').select('*').order('module').order('code')).data ?? [] })
  const role = roles.find((r) => r.id === roleId) ?? roles[0]
  const { data: granted = [] } = useQuery({ queryKey: ['role-perms', role?.id], enabled: !!role, queryFn: async () => ((await supabase.from('role_permissions').select('permission_code').eq('role_id', role!.id)).data ?? []).map((r) => r.permission_code) })
  const modules = useMemo(() => [...new Set(perms.map((p) => p.module))], [perms])
  const toggle = async (code: string, on: boolean) => {
    const { error } = on ? await supabase.from('role_permissions').insert({ role_id: role!.id, permission_code: code, org_id: app!.org!.id }) : await supabase.from('role_permissions').delete().eq('role_id', role!.id).eq('permission_code', code)
    if (error) return toast.error(friendlyError(error))
    await qc.invalidateQueries({ queryKey: ['role-perms', role!.id] })
  }
  const [newRole, setNewRole] = useState('')
  return (
    <Card title="Roles and permissions" actions={<div className="flex flex-wrap gap-2"><Select aria-label="Role" value={role?.id ?? ''} onChange={(e) => setRoleId(e.target.value)} options={roles.map((r) => ({ value: r.id, label: `${r.name}${r.is_system ? '' : ' (custom)'}` }))} /><Input aria-label="Filter permissions" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>}>
      {role?.code === 'SUPER_ADMIN' && <p className="mb-3 text-sm text-fg-muted">Super Admin has every permission (admin.all).</p>}
      <div className="space-y-4">{modules.map((m) => {
        const list = perms.filter((p) => p.module === m && (!filter || `${p.code} ${p.description}`.toLowerCase().includes(filter.toLowerCase())))
        if (!list.length) return null
        return <fieldset key={m}><legend className="mb-1 text-sm font-semibold capitalize">{m}</legend><div className="grid gap-1 sm:grid-cols-2">{list.map((p) => <label key={p.code} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={granted.includes(p.code)} disabled={role?.code === 'SUPER_ADMIN'} onChange={(e) => void toggle(p.code, e.target.checked)} /><span><code className="text-xs">{p.code}</code>{p.is_sensitive && <Badge tone="red" className="ml-1">sensitive</Badge>}<br /><span className="text-fg-muted">{p.description}</span></span></label>)}</div></fieldset>
      })}</div>
      <div className="mt-4 flex items-end gap-2 border-t border-border pt-4"><Input label="New custom role" value={newRole} onChange={(e) => setNewRole(e.target.value)} />
        <Button variant="outline" disabled={!newRole} onClick={async () => { const { data, error } = await supabase.from('roles').insert({ org_id: app!.org!.id, code: newRole.toUpperCase().replace(/\W+/g, '_'), name: newRole, is_system: false }).select('id').single(); if (error) return toast.error(friendlyError(error)); setNewRole(''); await qc.invalidateQueries({ queryKey: ['roles-all'] }); setRoleId(data.id) }}>Create role</Button></div>
    </Card>
  )
}

function ApprovalRules() {
  const qc = useQueryClient()
  const { can } = useSession()
  const { data = [] } = useQuery({ queryKey: ['approval-rules'], queryFn: async () => (await supabase.from('approval_rules').select('*').order('code')).data ?? [] })
  const [e, setE] = useState<Record<string, Row>>({})
  return (
    <Card title="Approval rules" bodyClassName="p-0">
      <p className="p-4 text-sm text-fg-muted">Documents above the threshold wait in the approvals inbox. Nobody can approve their own request.</p>
      <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Rule</th><th className="px-3 py-2 text-right">Threshold (GH₵)</th><th className="px-3 py-2 text-left">Approver permission</th><th className="px-3 py-2 text-left">Active</th><th /></tr></thead>
        <tbody>{data.map((r) => { const x = e[r.id] ?? {}; return <tr key={r.id} className="border-t border-border"><td className="px-3 py-2"><b>{r.code}</b><div className="text-xs text-fg-muted">{r.description}</div></td>
          <td className="px-3"><input aria-label="Threshold" className="input h-8 w-28 text-right" disabled={!can('settings.edit')} value={String(x.threshold ?? r.threshold)} onChange={(ev) => setE((s) => ({ ...s, [r.id]: { ...x, threshold: ev.target.value } }))} /></td>
          <td className="px-3"><code className="text-xs">{r.approver_permission}</code></td><td className="px-3"><input type="checkbox" aria-label="Active" disabled={!can('settings.edit')} checked={Boolean(x.is_active ?? r.is_active)} onChange={(ev) => setE((s) => ({ ...s, [r.id]: { ...x, is_active: ev.target.checked } }))} /></td>
          <td className="px-3">{e[r.id] && <Button size="sm" onClick={async () => { const { error } = await supabase.from('approval_rules').update({ threshold: Number(x.threshold ?? r.threshold), is_active: Boolean(x.is_active ?? r.is_active) }).eq('id', r.id); if (error) return toast.error(friendlyError(error)); setE((s) => { const n = { ...s }; delete n[r.id]; return n }); await qc.invalidateQueries({ queryKey: ['approval-rules'] }); toast.success('Saved') }}>Save</Button>}</td></tr> })}</tbody></table>
    </Card>
  )
}

function PostingRules() {
  const qc = useQueryClient()
  const { can } = useSession()
  const { data = [] } = useQuery({ queryKey: ['posting-rules'], queryFn: async () => (await supabase.from('posting_rules').select('*').order('role')).data ?? [] })
  const { data: accounts = [] } = useQuery({ queryKey: ['acc-postable-all'], queryFn: async () => (await supabase.from('accounts').select('id, code, name').eq('is_postable', true).order('code')).data ?? [] })
  return (
    <Card title="Posting rules" bodyClassName="p-0">
      <p className="p-4 text-sm text-fg-muted">Which account each kind of posting uses. Change with care: it affects all future postings (past entries are not changed).</p>
      <table className="w-full text-sm"><tbody>{data.map((r) => <tr key={r.id} className="border-t border-border"><td className="px-3 py-2"><b>{r.role}</b><div className="text-xs text-fg-muted">{r.description}</div></td>
        <td className="px-3 py-1"><Select aria-label={`Account for ${r.role}`} disabled={!can('settings.edit')} value={r.account_id} onChange={async (e) => { const { error } = await supabase.from('posting_rules').update({ account_id: e.target.value }).eq('id', r.id); if (error) return toast.error(friendlyError(error)); await qc.invalidateQueries({ queryKey: ['posting-rules'] }); toast.success('Posting rule updated') }} options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} /></td></tr>)}</tbody></table>
    </Card>
  )
}

const EVENTS = [['approval.requested', 'Approval requests'], ['approval.decided', 'My requests approved / rejected'], ['cheque.due', 'Cheques due to clear'], ['cheque.bounced', 'Bounced cheques'], ['transfer.dispatched', 'Transfers sent to my branch'], ['transfer.accepted', 'Transfers received'], ['job.delivered', 'Deliveries awaiting verification'], ['online_order.new', 'New online orders'], ['ticket.created', 'New tickets'], ['ticket.customer_reply', 'Customer replies on tickets'], ['ticket.sla_breached', 'Tickets breaching SLA'], ['crm.reminder', 'CRM follow-up reminders'], ['document.expiring', 'Expiring vehicle / driver documents'], ['service.due', 'Vehicle service due'], ['journal.recurring_failed', 'Recurring journal failures'], ['mention', '@mentions in comments']]
function NotificationPrefs() {
  const { app } = useSession()
  const qc = useQueryClient()
  const { data = [] } = useQuery({ queryKey: ['notif-prefs'], queryFn: async () => (await supabase.from('notification_prefs').select('*').eq('user_id', app?.profile?.id ?? '')).data ?? [] })
  const pref = (ev: string) => data.find((p) => p.event === ev) ?? { in_app: true, email: false, sms: false }
  const set = async (ev: string, patch: Row) => {
    const cur = pref(ev)
    const { error } = await db.from('notification_prefs').upsert({ user_id: app!.profile!.id, org_id: app!.org!.id, event: ev, in_app: cur.in_app, email: cur.email, sms: cur.sms, ...patch }, { onConflict: 'user_id,event' })
    if (error) return toast.error(friendlyError(error))
    await qc.invalidateQueries({ queryKey: ['notif-prefs'] })
  }
  return (
    <Card title="My notifications" bodyClassName="p-0">
      <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Event</th><th className="px-3 py-2">In app</th><th className="px-3 py-2">SMS</th></tr></thead>
        <tbody>{EVENTS.map(([ev, label]) => { const p = pref(ev); return <tr key={ev} className="border-t border-border"><td className="px-3 py-2">{label}</td><td className="text-center"><input type="checkbox" aria-label={`${label} in app`} checked={p.in_app} onChange={(e) => void set(ev, { in_app: e.target.checked })} /></td><td className="text-center"><input type="checkbox" aria-label={`${label} by SMS`} checked={p.sms} onChange={(e) => void set(ev, { sms: e.target.checked })} /></td></tr> })}</tbody></table>
    </Card>
  )
}

function MySecurity() {
  const { app, refresh } = useSession()
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [name, setName] = useState(app?.profile?.full_name ?? '')
  const [phone, setPhone] = useState(app?.profile?.phone ?? '')
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="My profile" actions={<Button onClick={async () => { try { await rpc('update_my_profile', { p: { full_name: name, phone } as never }); await refresh(); toast.success('Saved') } catch (e) { toast.error((e as Error).message) } }}>Save</Button>}>
        <div className="space-y-3"><Input label="Name" value={name} onChange={(e) => setName(e.target.value)} /><Input label="Phone" value={phone ?? ''} onChange={(e) => setPhone(e.target.value)} />
          <div className="flex gap-2"><a href="/change-password"><Button variant="outline">Change password</Button></a><a href="/mfa"><Button variant="outline">Two-factor authentication</Button></a></div></div>
      </Card>
      <Card title="Manager override PIN" actions={<Button disabled={!/^\d{4,6}$/.test(pin) || pin !== pin2} onClick={async () => { try { await rpc('set_manager_pin', { p_pin: pin }); setPin(''); setPin2(''); await refresh(); toast.success('PIN set') } catch (e) { toast.error((e as Error).message) } }}>Set PIN</Button>}>
        <p className="mb-3 text-sm text-fg-muted">Managers enter this PIN at the till to approve a discount above the cashier’s limit. {app?.has_pin ? 'You have a PIN.' : 'You have not set a PIN yet.'}</p>
        <div className="grid grid-cols-2 gap-3"><Input label="New PIN (4–6 digits)" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /><Input label="Repeat PIN" type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} /></div>
      </Card>
    </div>
  )
}

function WhatsNew() {
  const { data = [] } = useQuery({ queryKey: ['changelog'], queryFn: async () => (await supabase.from('changelog_entries').select('*').order('released_on', { ascending: false })).data ?? [] })
  useEffect(() => { if (data[0]) localStorage.setItem('whatsnew:seen', data[0].version) }, [data])
  return <Card title="What’s new">{data.length === 0 ? <EmptyState title="No release notes" /> : <ol className="space-y-4">{data.map((c) => <li key={c.id}><div className="flex items-center gap-2"><Badge tone="teal">{c.version}</Badge><b>{c.title}</b><span className="text-xs text-fg-muted">{formatDate(c.released_on)}</span></div><p className="mt-1 whitespace-pre-wrap text-sm">{c.body}</p></li>)}</ol>}</Card>
}

function DemoData() {
  const { setting, can, refresh } = useSession()
  const save = useSettingSaver()
  const [confirm, setConfirm] = useState(false)
  const demo = Boolean(setting('demo_mode', false))
  return (
    <Card title="Demo data">
      <p className="mb-3 text-sm">Demo mode shows a banner and lets an administrator reset the sample transactions (invoices, receipts, stock movements, jobs) back to the starting state. Master data, users and settings are kept.</p>
      <div className="flex flex-wrap gap-2">
        {can('settings.edit') && <Button variant="outline" onClick={() => void save('demo_mode', !demo)}>{demo ? 'Turn demo mode off' : 'Turn demo mode on'}</Button>}
        {demo && can('admin.all') && <Button variant="danger" onClick={() => setConfirm(true)}>Reset demo data</Button>}
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} danger title="Reset all demo transactions?" confirmLabel="Reset" message="This deletes every transaction and reloads the sample ones. Use it only on a demo database."
        onConfirm={async () => { try { await rpc('reset_demo', {}); setConfirm(false); await refresh(); toast.success('Demo data reset') } catch (e) { toast.error((e as Error).message) } }} />
    </Card>
  )
}
