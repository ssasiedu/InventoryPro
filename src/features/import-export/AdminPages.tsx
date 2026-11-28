import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { zipSync, strToU8 } from 'fflate'
import { CheckCircle2, Download, ShieldAlert, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { supabase, db } from '@/lib/supabase'
import { friendlyError, rpc } from '@/lib/rpc'
import { tableFetcher } from '@/lib/table'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatDateTime, todayIso } from '@/lib/format'
import { normalizeGhPhone } from '@/lib/phone'
import { downloadBlob, downloadTemplate, readSpreadsheet } from '@/lib/export'
import { Badge, Button, Card, DataTable, EmptyState, FileUpload, Modal, PageHeader, Select, StatCard, Tabs, type Column } from '@/components/ui'
import type { Row } from '@/features/_framework/types'

interface ServerResult { committed: boolean; dry_run: boolean; inserted: number; updated: number; errors: { row: number; error: string }[] }
type Entity = 'products' | 'customers' | 'customer_contacts' | 'vendors' | 'product_categories' | 'units' | 'accounts' | 'bins' | 'employees' | 'vehicles' | 'drivers' | 'rate_cards' | 'crm_leads' | 'opening_stock'
type M = Map<string, string>
interface Lookups { categories: M; units: M; tiers: M; terms: M; branches: M; customers: M; vehicles: M; stages: M; warehouses: M; accounts: M; products: M; bins: M }
interface Spec { label: string; perm: string; table: string; upsertKey: string | null; headers: string[]; example: string[]; map: (r: Record<string, string>, l: Lookups, branch: string | null) => { row?: Row; error?: string } }

const yes = (v: string | undefined) => ['1', 'y', 'yes', 'true'].includes(String(v ?? '').trim().toLowerCase())
const num = (v: string | undefined) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : NaN }
const k = (v: string | undefined) => String(v ?? '').trim().toLowerCase()
const opt = (v: string | undefined) => (String(v ?? '').trim() === '' ? null : String(v).trim())
const phone = (v: string | undefined) => (v ? normalizeGhPhone(v) ?? v : null)
const ref = (m: M, v: string | undefined, what: string): { id: string | null; error?: string } => { if (!opt(v)) return { id: null }; const id = m.get(k(v)); return id ? { id } : { id: null, error: `unknown ${what} “${v}”` } }

const SPECS: Record<Entity, Spec> = {
  products: { label: 'Products', perm: 'products.edit', table: 'products', upsertKey: 'sku', headers: ['sku', 'name', 'category', 'unit', 'brand', 'tax_class', 'serial_tracked', 'reorder_level', 'reorder_qty', 'barcode', 'description'],
    example: ['CEM-50', 'Dangote Cement 50kg', 'Building Materials', 'BAG', 'Dangote', 'standard', 'no', '20', '100', '6151100030019', ''],
    map: (r, l) => {
      if (!r.sku || !r.name) return { error: 'sku and name are required' }
      const cat = ref(l.categories, r.category, 'category'); if (cat.error) return { error: cat.error }
      const unit = ref(l.units, r.unit || 'PCS', 'unit'); if (unit.error) return { error: unit.error }
      const tc = k(r.tax_class || 'standard'); if (!['standard', 'zero_rated', 'exempt'].includes(tc)) return { error: 'tax_class must be standard, zero_rated or exempt' }
      return { row: { sku: r.sku.trim(), name: r.name.trim(), category_id: cat.id, unit_id: unit.id, brand: opt(r.brand), tax_class: tc, is_serial_tracked: yes(r.serial_tracked), default_reorder_level: r.reorder_level ? num(r.reorder_level) : null, default_reorder_qty: r.reorder_qty ? num(r.reorder_qty) : null, description: opt(r.description), _barcode: opt(r.barcode) } }
    } },
  customers: { label: 'Customers', perm: 'customers.edit', table: 'customers', upsertKey: 'code', headers: ['code', 'type', 'first_name', 'last_name', 'trading_name', 'phone', 'email', 'tin', 'tier', 'credit_limit', 'payment_terms', 'address', 'date_of_birth', 'tags'],
    example: ['CUS-1001', 'business', '', '', 'Asante Hardware', '0244123456', 'info@asante.com', 'C0012345678', 'DEALER', '5000', 'NET30', 'Kejetia, Kumasi', '', 'hardware;wholesale'],
    map: (r, l, branch) => {
      if (!r.code) return { error: 'code is required' }
      const type = k(r.type || 'individual'); if (!['individual', 'business'].includes(type)) return { error: 'type must be individual or business' }
      if (type === 'business' ? !r.trading_name : !(r.first_name || r.last_name)) return { error: type === 'business' ? 'trading_name is required for a business' : 'first_name or last_name is required' }
      const tier = ref(l.tiers, r.tier || 'GENERAL', 'tier'); if (tier.error) return { error: tier.error }
      const terms = ref(l.terms, r.payment_terms, 'payment terms'); if (terms.error) return { error: terms.error }
      const ph = r.phone ? normalizeGhPhone(r.phone) : null; if (r.phone && !ph) return { error: `phone “${r.phone}” is not a valid Ghana number` }
      const limit = r.credit_limit ? num(r.credit_limit) : 0; if (Number.isNaN(limit) || limit < 0) return { error: 'credit_limit must be a positive number' }
      return { row: { code: r.code.trim(), customer_type: type, first_name: opt(r.first_name), last_name: opt(r.last_name), trading_name: opt(r.trading_name), phone: ph, email: opt(r.email), tin: opt(r.tin), price_tier_id: tier.id, credit_limit: limit, payment_terms_id: terms.id, address: opt(r.address), date_of_birth: opt(r.date_of_birth), home_branch_id: branch, tags: r.tags ? r.tags.split(/[;|]/).map((t) => t.trim()).filter(Boolean) : [] } }
    } },
  customer_contacts: { label: 'Customer contacts', perm: 'customers.edit', table: 'customer_contacts', upsertKey: null, headers: ['customer_code', 'name', 'role', 'phone', 'email', 'portal_enabled'], example: ['CUS-1001', 'Yaw Asante', 'Purchasing', '0201112222', '', 'yes'],
    map: (r, l) => { const c = ref(l.customers, r.customer_code, 'customer'); if (c.error || !c.id) return { error: c.error ?? 'customer_code is required' }; if (!r.name) return { error: 'name is required' }
      return { row: { customer_id: c.id, name: r.name, role: opt(r.role), phone: phone(r.phone), email: opt(r.email), portal_enabled: yes(r.portal_enabled) } } } },
  vendors: { label: 'Vendors', perm: 'vendors.edit', table: 'vendors', upsertKey: 'code', headers: ['code', 'name', 'phone', 'email', 'tin', 'payment_terms', 'address', 'wht_applicable', 'wht_rate', 'bank_name', 'bank_account_no', 'momo_number'],
    example: ['VEN-010', 'Ghacem Limited', '0302123456', 'sales@ghacem.com', 'C0001234567', 'NET30', 'Tema', 'yes', '0.03', 'GCB', '1234567890', ''],
    map: (r, l) => {
      if (!r.code || !r.name) return { error: 'code and name are required' }
      const terms = ref(l.terms, r.payment_terms, 'payment terms'); if (terms.error) return { error: terms.error }
      return { row: { code: r.code.trim(), name: r.name.trim(), phone: phone(r.phone), email: opt(r.email), tin: opt(r.tin), payment_terms_id: terms.id, address: opt(r.address), wht_applicable: yes(r.wht_applicable), wht_rate: r.wht_rate ? num(r.wht_rate) : null, bank_name: opt(r.bank_name), bank_account_no: opt(r.bank_account_no), momo_number: phone(r.momo_number) } }
    } },
  product_categories: { label: 'Product categories', perm: 'products.edit', table: 'product_categories', upsertKey: 'code', headers: ['code', 'name', 'parent_code'], example: ['PAINT', 'Paints', 'BUILD'],
    map: (r, l) => { if (!r.code || !r.name) return { error: 'code and name are required' }; const p = ref(l.categories, r.parent_code, 'parent category'); if (p.error) return { error: p.error }; return { row: { code: r.code.trim().toUpperCase(), name: r.name.trim(), parent_id: p.id } } } },
  units: { label: 'Units of measure', perm: 'products.edit', table: 'units', upsertKey: 'code', headers: ['code', 'name'], example: ['CTN', 'Carton'],
    map: (r) => (r.code && r.name ? { row: { code: r.code.trim().toUpperCase(), name: r.name.trim() } } : { error: 'code and name are required' }) },
  accounts: { label: 'Chart of accounts', perm: 'finance.edit', table: 'accounts', upsertKey: 'code', headers: ['code', 'name', 'account_type', 'parent_code', 'is_postable', 'is_cash_bank'], example: ['6950', 'Staff welfare', 'expense', '6000', 'yes', 'no'],
    map: (r, l) => { if (!r.code || !r.name) return { error: 'code and name are required' }; const t = k(r.account_type); if (!['asset', 'liability', 'equity', 'income', 'cost_of_sales', 'expense'].includes(t)) return { error: 'account_type must be asset, liability, equity, income, cost_of_sales or expense' }
      const p = ref(l.accounts, r.parent_code, 'parent account'); if (p.error) return { error: p.error }; return { row: { code: r.code.trim(), name: r.name.trim(), account_type: t, parent_id: p.id, is_postable: r.is_postable ? yes(r.is_postable) : true, is_cash_bank: yes(r.is_cash_bank) } } } },
  bins: { label: 'Bins', perm: 'inventory.edit', table: 'bins', upsertKey: 'branch_id,code', headers: ['branch', 'warehouse', 'code', 'description', 'bin_type', 'sellable'], example: ['ACC', 'MAIN', 'A-01', 'Aisle A shelf 1', 'storage', 'yes'],
    map: (r, l) => { const b = ref(l.branches, r.branch, 'branch'); if (b.error || !b.id) return { error: b.error ?? 'branch is required' }; const w = l.warehouses.get(`${b.id}:${k(r.warehouse || 'MAIN')}`); if (!w) return { error: `unknown warehouse “${r.warehouse}” in ${r.branch}` }
      const bt = k(r.bin_type || 'storage'); if (!['storage', 'sales_floor', 'receiving', 'damaged', 'quarantine'].includes(bt)) return { error: 'bin_type must be storage, sales_floor, receiving, damaged or quarantine' }
      return { row: { branch_id: b.id, warehouse_id: w, code: r.code.trim().toUpperCase(), description: opt(r.description), bin_type: bt, is_sellable: yes(r.sellable) } } } },
  employees: { label: 'Employees', perm: 'hr.edit', table: 'employees', upsertKey: 'staff_id', headers: ['staff_id', 'first_name', 'last_name', 'phone', 'email', 'department', 'job_title', 'branch', 'start_date', 'employment_type'],
    example: ['EMP-020', 'Kwame', 'Boateng', '0201234567', '', 'Sales', 'Sales Rep', 'ACC', todayIso(), 'permanent'],
    map: (r, l, branch) => {
      if (!r.staff_id || !r.first_name || !r.last_name) return { error: 'staff_id, first_name and last_name are required' }
      const b = r.branch ? ref(l.branches, r.branch, 'branch') : { id: branch }; if ((b as { error?: string }).error || !b.id) return { error: (b as { error?: string }).error ?? 'branch is required' }
      return { row: { branch_id: b.id, staff_id: r.staff_id.trim(), first_name: r.first_name, last_name: r.last_name, phone: phone(r.phone), email: opt(r.email), department: opt(r.department), job_title: opt(r.job_title), start_date: opt(r.start_date), employment_type: opt(r.employment_type) } }
    } },
  vehicles: { label: 'Vehicles', perm: 'fleet.edit', table: 'vehicles', upsertKey: 'registration_no', headers: ['registration_no', 'branch', 'vehicle_type', 'make', 'model', 'capacity_kg', 'odometer_km', 'fuel_norm_km_per_l', 'insurance_expiry', 'roadworthy_expiry'], example: ['GT 1234-24', 'ACC', 'truck', 'Isuzu', 'NPR', '3500', '84000', '7.5', '2027-03-31', '2027-01-15'],
    map: (r, l, branch) => { if (!r.registration_no) return { error: 'registration_no is required' }; const b = r.branch ? ref(l.branches, r.branch, 'branch') : { id: branch }; if (!b.id) return { error: 'branch is required' }
      const vt = k(r.vehicle_type || 'truck'); if (!['truck', 'van', 'pickup', 'motorbike', 'car', 'other'].includes(vt)) return { error: 'vehicle_type must be truck, van, pickup, motorbike, car or other' }
      return { row: { registration_no: r.registration_no.trim().toUpperCase(), branch_id: b.id, vehicle_type: vt, make: opt(r.make), model: opt(r.model), capacity_kg: r.capacity_kg ? num(r.capacity_kg) : null, odometer_km: r.odometer_km ? num(r.odometer_km) : null, fuel_norm_km_per_l: r.fuel_norm_km_per_l ? num(r.fuel_norm_km_per_l) : null, insurance_expiry: opt(r.insurance_expiry), roadworthy_expiry: opt(r.roadworthy_expiry) } } } },
  drivers: { label: 'Drivers', perm: 'fleet.edit', table: 'drivers', upsertKey: 'licence_no', headers: ['full_name', 'phone', 'licence_no', 'licence_class', 'licence_expiry', 'branch', 'vehicle'], example: ['Kofi Mensah', '0245556666', 'D-ACC-0099887', 'C', '2028-06-30', 'ACC', 'GT 1234-24'],
    map: (r, l, branch) => { if (!r.full_name || !r.phone || !r.licence_no || !r.licence_expiry) return { error: 'full_name, phone, licence_no and licence_expiry are required' }
      const b = r.branch ? ref(l.branches, r.branch, 'branch') : { id: branch }; if (!b.id) return { error: 'branch is required' }; const v = ref(l.vehicles, r.vehicle, 'vehicle'); if (v.error) return { error: v.error }
      return { row: { full_name: r.full_name, phone: phone(r.phone), licence_no: r.licence_no.trim(), licence_class: opt(r.licence_class), licence_expiry: r.licence_expiry, branch_id: b.id, assigned_vehicle_id: v.id, status: 'active', portal_enabled: true } } } },
  rate_cards: { label: 'Rate cards', perm: 'fleet.edit', table: 'rate_cards', upsertKey: null, headers: ['name', 'job_type', 'origin_zone', 'dest_zone', 'min_km', 'max_km', 'vehicle_type', 'driver_amount', 'customer_charge'], example: ['Accra local', 'delivery', 'ACC', 'ACC', '0', '30', 'truck', '80', '150'],
    map: (r) => { if (!r.name || !r.driver_amount) return { error: 'name and driver_amount are required' }; return { row: { name: r.name, job_type: opt(r.job_type), origin_zone: opt(r.origin_zone), dest_zone: opt(r.dest_zone), min_km: r.min_km ? num(r.min_km) : null, max_km: r.max_km ? num(r.max_km) : null, vehicle_type: opt(r.vehicle_type), driver_amount: num(r.driver_amount), customer_charge: r.customer_charge ? num(r.customer_charge) : null, is_active: true } } } },
  crm_leads: { label: 'CRM leads', perm: 'crm.edit', table: 'crm_leads', upsertKey: null, headers: ['name', 'company', 'phone', 'email', 'source', 'interest', 'estimated_value', 'stage', 'next_follow_up'], example: ['Esi Owusu', 'Owusu Builders', '0277000111', '', 'referral', 'Roofing sheets', '25000', 'New', todayIso()],
    map: (r, l, branch) => { if (!r.name) return { error: 'name is required' }; if (!branch) return { error: 'choose a working branch first' }; const st = r.stage ? ref(l.stages, r.stage, 'stage') : { id: l.stages.values().next().value ?? null }; if ((st as { error?: string }).error || !st.id) return { error: (st as { error?: string }).error ?? 'no CRM stages' }
      const src = k(r.source || 'other'); if (!['walk_in', 'referral', 'social_media', 'website', 'call', 'event', 'other'].includes(src)) return { error: 'source must be walk_in, referral, social_media, website, call, event or other' }
      return { row: { branch_id: branch, name: r.name, company: opt(r.company), phone: phone(r.phone), email: opt(r.email), source: src, interest: opt(r.interest), estimated_value: r.estimated_value ? num(r.estimated_value) : null, stage_id: st.id, next_follow_up: opt(r.next_follow_up) } } } },
  opening_stock: { label: 'Opening stock (per bin)', perm: 'inventory.edit', table: 'stock_document_lines', upsertKey: null, headers: ['sku', 'bin', 'qty', 'unit_cost', 'serials'], example: ['CEM-50', 'MAIN', '120', '78.50', ''],
    map: (r, l) => {
      const p = l.products.get(k(r.sku)); if (!p) return { error: `unknown SKU “${r.sku}”` }
      const bin = l.bins.get(k(r.bin || 'MAIN')); if (!bin) return { error: `unknown bin “${r.bin}” in this branch` }
      const qty = num(r.qty), cost = num(r.unit_cost)
      if (!(qty > 0)) return { error: 'qty must be more than zero' }
      if (!(cost >= 0)) return { error: 'unit_cost is required' }
      return { row: { product_id: p, to_bin_id: bin, qty, unit_cost: cost, adj_sign: 1, serials: r.serials ? r.serials.split(/[;|]/).map((x) => x.trim()).filter(Boolean) : [] } }
    } },
}

function toCsv(rows: Row[]): string {
  if (!rows.length) return ''
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const esc = (v: unknown) => { if (v === null || v === undefined) return ''; const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  return '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n')
}

/** Import: template → upload → preview with row-level errors (dry run) → commit. Plus a full backup export. */
export function ImportExportPage() {
  const { app, can } = useSession()
  const working = useWorkingBranch()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [tab, setTab] = useState('import')
  const [entity, setEntity] = useState<Entity>((params.get('entity') as Entity) || 'products')
  const [file, setFile] = useState<string>('')
  const [rows, setRows] = useState<{ n: number; raw: Record<string, string>; row?: Row; error?: string }[]>([])
  const [server, setServer] = useState<ServerResult | null>(null)
  const [mode, setMode] = useState<'insert' | 'upsert'>('insert')
  const [busy, setBusy] = useState(false)
  const [backupBusy, setBackupBusy] = useState(false)
  const spec = SPECS[entity]

  const loadLookups = async (): Promise<Lookups> => {
    const sel = (t: string, cols: string) => db.from(t).select(cols).limit(100000)
    const [c, u, t, pt, b, cu, v, st, wh, ac, pr, bins] = await Promise.all([
      sel('product_categories', 'id, name, code'), sel('units', 'id, code, name'), sel('price_tiers', 'id, code, name'), sel('payment_terms', 'id, code, name'), sel('branches', 'id, code, name'),
      sel('customers', 'id, code'), sel('vehicles', 'id, registration_no'), sel('crm_stages', 'id, name, sort_order'), sel('warehouses', 'id, branch_id, code'), sel('accounts', 'id, code'), sel('products', 'id, sku'),
      working ? db.from('bins').select('id, code').eq('branch_id', working) : Promise.resolve({ data: [] }),
    ])
    const m = (res: { data: unknown }, ...keys: string[]) => new Map(((res.data ?? []) as Row[]).flatMap((x) => keys.map((kk) => [k(String(x[kk] ?? '')), String(x.id)] as [string, string])))
    return { categories: m(c, 'name', 'code'), units: m(u, 'code', 'name'), tiers: m(t, 'code', 'name'), terms: m(pt, 'code', 'name'), branches: m(b, 'code', 'name'), customers: m(cu, 'code'), vehicles: m(v, 'registration_no'),
      stages: new Map(((st.data ?? []) as Row[]).sort((x, y) => Number(x.sort_order) - Number(y.sort_order)).map((x) => [k(String(x.name)), String(x.id)])),
      warehouses: new Map(((wh.data ?? []) as Row[]).map((x) => [`${String(x.branch_id)}:${k(String(x.code))}`, String(x.id)])), accounts: m(ac, 'code'), products: m(pr, 'sku'), bins: m(bins, 'code') }
  }
  const onFile = async (f: File) => {
    setFile(f.name); setServer(null)
    const data = await readSpreadsheet(f)
    const l = await loadLookups()
    setRows(data.map((raw, i) => {
      const norm = Object.fromEntries(Object.entries(raw).map(([kk, v]) => [kk.trim().toLowerCase().replace(/\s+/g, '_'), String(v ?? '').trim()]))
      return { n: i + 2, raw: norm, ...spec.map(norm, l, working) }
    }))
  }
  const good = rows.filter((r) => !r.error)
  const serverErr = new Map((server?.errors ?? []).map((e) => [e.row, e.error]))
  const bad = rows.filter((r) => r.error || serverErr.has(r.n))

  const run = async (dryRun: boolean) => {
    setBusy(true)
    try {
      if (entity === 'opening_stock') {
        if (dryRun) { setServer({ committed: false, dry_run: true, inserted: good.length, updated: 0, errors: [] }); return }
        const { data: doc, error } = await supabase.from('stock_documents').insert({ org_id: app!.org!.id, branch_id: working!, doc_type: 'adjustment', reason_code: 'opening_stock', doc_date: todayIso(), notes: `Imported from ${file}` } as never).select('id').single()
        if (error) throw new Error(friendlyError(error))
        const { error: e2 } = await supabase.from('stock_document_lines').insert(good.map((r, i) => ({ ...r.row, org_id: app!.org!.id, doc_id: doc.id, line_no: i + 1 })) as never)
        if (e2) throw new Error(friendlyError(e2))
        toast.success('Opening stock draft created – review and post it'); navigate(`/app/inventory/documents/${doc.id}`); return
      }
      if (bad.some((b) => b.error)) return toast.error('Fix the rows marked in red first')
      const res = (await rpc('import_rows', { p_table: spec.table, p_rows: good.map((r) => r.row) as never, p_upsert: mode === 'upsert' && !!spec.upsertKey, p_dry_run: dryRun, p_file: file })) as unknown as ServerResult
      // server rows are numbered from the first data row (+1 header); map back to the file row numbers
      setServer({ ...res, errors: res.errors.map((e) => ({ ...e, row: good[e.row - 2]?.n ?? e.row })) })
      if (dryRun) toast[res.errors.length ? 'warning' : 'success'](res.errors.length ? `${res.errors.length} row(s) would fail – see the list` : `Dry run OK: ${res.inserted} new, ${res.updated} updated`)
      else if (res.committed) { toast.success(`Imported: ${res.inserted} new, ${res.updated} updated`); setRows([]); setServer(null) }
      else toast.error(`Nothing was imported – ${res.errors.length} row(s) failed. Fix them and try again.`)
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  const backup = async () => {
    setBackupBusy(true)
    try {
      const tables = ((await rpc('backup_tables', {})) as unknown as string[]) ?? []
      const files: Record<string, Uint8Array> = {}
      for (const t of tables) {
        const all: Row[] = []
        for (let from = 0; ; from += 1000) {
          const { data, error } = await db.from(t).select('*').range(from, from + 999)
          if (error) { files[`${t}.error.txt`] = strToU8(error.message); break }
          all.push(...((data ?? []) as Row[]))
          if (!data || data.length < 1000) break
        }
        files[`csv/${t}.csv`] = strToU8(toCsv(all))
        files[`json/${t}.json`] = strToU8(JSON.stringify(all))
      }
      files['manifest.json'] = strToU8(JSON.stringify({ org: app?.org?.legal_name, exported_at: new Date().toISOString(), tables: tables.length, note: 'One CSV (for Excel) and one JSON file per table, as visible to the exporting user (RLS applies). See docs/BACKUP.md for restore.' }, null, 2))
      downloadBlob(new Blob([zipSync(files, { level: 6 })], { type: 'application/zip' }), `inventorypro-backup-${todayIso()}.zip`)
      toast.success(`Backup of ${tables.length} tables downloaded`)
    } catch (e) { toast.error((e as Error).message) } finally { setBackupBusy(false) }
  }

  const { data: logs = [] } = useQuery({ queryKey: ['import-logs'], enabled: tab === 'history', queryFn: async () => (await supabase.from('import_logs').select('*').order('created_at', { ascending: false }).limit(50)).data ?? [] })
  return (
    <div className="space-y-4">
      <PageHeader title="Import and export" />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'import', label: 'Import' }, { id: 'history', label: 'Import history' }, { id: 'backup', label: 'Full backup' }]} />
      {tab === 'import' && <>
        <Card title="1. Choose what to import">
          <div className="flex flex-wrap items-end gap-3">
            <Select label="Import" value={entity} onChange={(e) => { setEntity(e.target.value as Entity); setRows([]); setServer(null) }} options={(Object.keys(SPECS) as Entity[]).filter((e) => can(SPECS[e].perm)).map((e) => ({ value: e, label: SPECS[e].label }))} />
            {spec.upsertKey && <Select label="Existing records" value={mode} onChange={(e) => setMode(e.target.value as 'insert')} options={[{ value: 'insert', label: 'Add new only (existing = error)' }, { value: 'upsert', label: `Update by ${spec.upsertKey.replace('branch_id,', 'branch + ')}` }]} />}
            <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => downloadTemplate(`${entity}_template`, spec.headers, spec.example, 'xlsx')}>Excel template</Button>
            <Button variant="ghost" onClick={() => downloadTemplate(`${entity}_template`, spec.headers, spec.example, 'csv')}>CSV template</Button>
          </div>
          {entity === 'opening_stock' && <p className="mt-2 text-sm text-fg-muted">Bins are matched in the working branch. A draft adjustment with reason “Opening stock” is created for you to review and post.</p>}
        </Card>
        <Card title="2. Upload and check (dry run)"><FileUpload label="Choose CSV or Excel file" accept=".csv,.xlsx,.xls" onFiles={([f]) => void onFile(f)} /></Card>
        {rows.length > 0 && <>
          <div className="grid grid-cols-3 gap-3"><StatCard label="Rows in file" value={String(rows.length)} /><StatCard label="Passed checks" value={String(rows.length - bad.length)} /><StatCard label="With problems" value={String(bad.length)} tone={bad.length ? 'warn' : 'default'} /></div>
          <Card title="3. Preview, dry run, then import" actions={<div className="flex gap-2"><Button variant="outline" loading={busy} disabled={!good.length} onClick={() => void run(true)}>Dry run</Button><Button loading={busy} disabled={!good.length || !server?.dry_run || server.errors.length > 0} onClick={() => void run(false)}>Import {good.length} row(s)</Button></div>} bodyClassName="max-h-[50vh] overflow-auto p-0">
            <p className="px-3 py-2 text-xs text-fg-muted">The dry run checks every row against the database without saving. The import then runs as one transaction: if any row fails, nothing is saved.</p>
            <table className="w-full text-xs"><thead className="sticky top-0 bg-muted uppercase text-fg-muted"><tr><th className="px-2 py-2">Row</th><th className="px-2 py-2" />{spec.headers.map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}<th className="px-2 py-2 text-left">Problem</th></tr></thead>
              <tbody>{rows.map((r) => { const problem = r.error ?? serverErr.get(r.n) ?? ''; return <tr key={r.n} className={`border-t border-border ${problem ? 'bg-red-50 dark:bg-red-950' : ''}`}><td className="px-2 py-1">{r.n}</td><td className="px-2">{problem ? <XCircle className="h-4 w-4 text-red-600" /> : <CheckCircle2 className="h-4 w-4 text-green-600" />}</td>{spec.headers.map((h) => <td key={h} className="px-2">{r.raw[h]}</td>)}<td className="px-2">{problem}</td></tr> })}</tbody></table>
          </Card>
        </>}
      </>}
      {tab === 'history' && <Card bodyClassName="p-0">{logs.length === 0 ? <EmptyState title="No imports yet" /> : <table className="w-full text-sm"><tbody>{logs.map((l) => <tr key={l.id} className="border-t border-border"><td className="px-3 py-2">{formatDateTime(l.created_at)}</td><td className="px-3">{l.entity}</td><td className="px-3">{l.file_name}</td><td className="num px-3">{l.inserted} imported</td><td className="num px-3">{l.failed} failed</td></tr>)}</tbody></table>}</Card>}
      {tab === 'backup' && <Card title="Full backup export">
        <p className="mb-3 text-sm">Downloads every table you can see as CSV (opens in Excel) and JSON in one zip file (master data, documents, ledgers, settings). Keep it somewhere safe. Supabase also takes daily database backups on paid plans – see the README.</p>
        <Button loading={backupBusy} disabled={!can('backup.export')} icon={<Download className="h-4 w-4" />} onClick={() => void backup()}>Download backup</Button>
      </Card>}
    </div>
  )
}

export function AuditLogPage() {
  const [detail, setDetail] = useState<Row | null>(null)
  const fetcher = useMemo(() => tableFetcher<Row>({ from: 'audit_log', search: ['table_name', 'action'], defaultSort: { key: 'at', dir: 'desc' } }), [])
  const { data: names = {} } = useQuery({ queryKey: ['profile-names'], queryFn: async () => Object.fromEntries(((await supabase.from('profiles').select('id, full_name')).data ?? []).map((p) => [p.id, p.full_name])) as Record<string, string> })
  const cols: Column<Row>[] = [
    { key: 'at', header: 'When', sortable: true, cell: (r) => formatDateTime(r.at as string), mobile: 'meta' }, { key: 'actor', header: 'Who', cell: (r) => (r.actor ? names[r.actor as string] ?? 'Portal user' : 'System'), mobile: 'subtitle' },
    { key: 'action', header: 'Action', cell: (r) => <Badge tone={r.action === 'DELETE' || r.action === 'CANCEL' ? 'red' : r.action === 'INSERT' ? 'green' : 'gray'}>{String(r.action)}</Badge> },
    { key: 'table_name', header: 'Record', mobile: 'title', cell: (r) => `${String(r.table_name)} ${String(r.record_id ?? '').slice(0, 8)}` },
    { key: 'changed_fields', header: 'Fields changed', cell: (r) => ((r.changed_fields as string[]) ?? []).join(', ') },
  ]
  return (
    <div>
      <PageHeader title="Audit log" subtitle="Append-only: every create, change, post, cancel and reversal with before and after values." />
      <DataTable<Row> id="audit" columns={cols} fetcher={fetcher} exportName="Audit log" onRowClick={setDetail}
        filters={[{ key: 'action', label: 'Action', type: 'select', options: ['INSERT', 'UPDATE', 'DELETE', 'POST', 'CANCEL', 'REVERSE', 'APPROVE', 'LOGIN'].map((a) => ({ value: a, label: a })) }, { key: 'table_name', label: 'Table', type: 'text' }, { key: 'at__from', label: 'From', type: 'date' }, { key: 'at__to', label: 'To', type: 'date' }]} />
      <Modal open={!!detail} onClose={() => setDetail(null)} title={`${String(detail?.action ?? '')} ${String(detail?.table_name ?? '')}`} size="lg">
        <div className="grid gap-3 text-xs sm:grid-cols-2"><div><div className="label">Before</div><pre className="max-h-96 overflow-auto rounded bg-muted p-2">{JSON.stringify(detail?.old_values ?? null, null, 2)}</pre></div><div><div className="label">After</div><pre className="max-h-96 overflow-auto rounded bg-muted p-2">{JSON.stringify(detail?.new_values ?? null, null, 2)}</pre></div></div>
      </Modal>
    </div>
  )
}

export function DataHealthPage() {
  const { data = [], refetch, isFetching } = useQuery({ queryKey: ['data-health'], queryFn: async () => (await rpc('data_health_checks', {})) as unknown as { check_name: string; ok: boolean; difference: number; details: unknown }[] })
  const failing = data.filter((d) => !d.ok)
  return (
    <div className="space-y-4">
      <PageHeader title="Data health" subtitle="Control-account and ledger reconciliations run by the database." actions={<Button variant="outline" loading={isFetching} onClick={() => void refetch()}>Run again</Button>} />
      <StatCard label="Checks passing" value={`${data.length - failing.length} / ${data.length}`} tone={failing.length ? 'danger' : 'default'} icon={failing.length ? <ShieldAlert className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />} />
      <Card bodyClassName="p-0"><ul className="divide-y divide-border">{data.map((c) => (
        <li key={c.check_name} className="flex items-start gap-3 p-4">{c.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 text-green-600" /> : <XCircle className="mt-0.5 h-5 w-5 text-red-600" />}
          <div className="min-w-0 flex-1"><div className="font-medium">{c.check_name}</div>
            {!c.ok && <><p className="mt-1 text-sm text-red-700">Difference: {String(c.difference)}</p><pre className="mt-1 max-h-40 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(c.details, null, 2)}</pre></>}</div></li>
      ))}</ul></Card>
    </div>
  )
}
