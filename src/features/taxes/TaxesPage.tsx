import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { addDaysIso, formatDate, todayIso } from '@/lib/format'
import { getTaxAdapter } from '@/lib/tax/adapter'
import { Badge, Button, Card, Checkbox, DefinitionList, EmptyState, Input, Modal, PageHeader, Select } from '@/components/ui'

/** Tax rates are effective-dated: a new rate version is added with a start date; documents use the rate in force on their date. */
export function TaxesPage() {
  const { app, can, setting } = useSession()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ code: 'VAT', name: 'VAT', rate: '0.15', effective_from: todayIso(), is_recoverable: true, output_account_id: '', input_account_id: '' })
  const { data: rates = [] } = useQuery({ queryKey: ['tax-rates'], queryFn: async () => (await supabase.from('tax_rates').select('*').order('sort_order').order('effective_from', { ascending: false })).data ?? [] })
  const { data: groups = [] } = useQuery({ queryKey: ['tax-groups'], queryFn: async () => (await supabase.from('tax_groups').select('*, tax_group_rates(tax_code)')).data ?? [] })
  const { data: accounts = [] } = useQuery({ queryKey: ['acc-tax'], queryFn: async () => (await supabase.from('accounts').select('id, code, name').eq('is_postable', true).order('code')).data ?? [] })
  const { data: exemptions = [] } = useQuery({ queryKey: ['exemptions'], queryFn: async () => (await supabase.from('customers').select('id, display_name, exemption_cert_no, exemption_expiry').eq('is_tax_exempt', true).order('exemption_expiry')).data ?? [] })
  const today = todayIso()
  const adapter = getTaxAdapter(String(setting('tax.authority_adapter', 'none')))
  const accName = (id: string | null) => { const a = accounts.find((x) => x.id === id); return a ? `${a.code} ${a.name}` : '—' }
  return (
    <div className="space-y-4">
      <PageHeader title="Taxes" subtitle="Ghana VAT Act 2025 (Act 1151) defaults from 1 Jan 2026: VAT 15%, NHIL 2.5%, GETFund 2.5% on the same base; NHIL and GETFund are input-recoverable."
        actions={<><Link to="/app/reports/tax_return"><Button variant="outline">VAT return</Button></Link>{can('taxes.edit') && <Button onClick={() => setOpen(true)}>Add rate version</Button>}</>} />
      <Card title="Rates" bodyClassName="p-0">
        <table className="w-full text-sm"><thead className="bg-muted text-xs uppercase text-fg-muted"><tr><th className="px-3 py-2 text-left">Code</th><th className="px-3 py-2 text-left">Name</th><th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-left">Effective</th><th className="px-3 py-2 text-left">Output account</th><th className="px-3 py-2 text-left">Input account</th><th className="px-3 py-2 text-left" /></tr></thead>
          <tbody>{rates.map((r) => {
            const live = r.effective_from <= today && (!r.effective_to || r.effective_to >= today)
            return <tr key={r.id} className="border-t border-border"><td className="px-3 py-2 font-medium">{r.code}</td><td className="px-3">{r.name}</td><td className="num px-3">{(Number(r.rate) * 100).toFixed(2)}%</td><td className="px-3">{formatDate(r.effective_from)} – {r.effective_to ? formatDate(r.effective_to) : 'open'}</td>
              <td className="px-3">{accName(r.output_account_id)}</td><td className="px-3">{accName(r.input_account_id)} {r.is_recoverable ? '' : <Badge tone="amber">not recoverable</Badge>}</td><td className="px-3">{live ? <Badge tone="green">In force</Badge> : r.effective_from > today ? <Badge tone="teal">Future</Badge> : <Badge>Ended</Badge>}</td></tr>
          })}</tbody></table>
      </Card>
      <Card title="Tax groups (by product tax class)">
        <DefinitionList columns={3} items={groups.map((g) => ({ label: `${g.name} (${g.tax_class.replace('_', '-')})`, value: ((g.tax_group_rates as { tax_code: string }[]) ?? []).map((x) => x.tax_code).join(' + ') || 'No tax' }))} />
      </Card>
      <Card title="Exemption certificates">
        {exemptions.length === 0 ? <EmptyState title="No exempt customers" /> : <ul className="divide-y divide-border text-sm">{exemptions.map((c) => <li key={c.id} className="flex justify-between py-2"><Link className="text-primary" to={`/app/customers/${c.id}`}>{c.display_name}</Link><span>{c.exemption_cert_no} · expires {formatDate(c.exemption_expiry)} {c.exemption_expiry && c.exemption_expiry < addDaysIso(today, 30) && <Badge tone="red">{c.exemption_expiry < today ? 'Expired' : 'Expiring'}</Badge>}</span></li>)}</ul>}
      </Card>
      <Card title="Tax authority integration">
        <p className="text-sm">Adapter in use: <b>{adapter.name}</b>. {adapter.name === 'none' ? 'Invoices are not transmitted to GRA. An E-VAT / VSDC adapter can be registered in src/lib/tax/adapter.ts without changing the posting logic.' : ''}</p>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a tax rate version" size="md" footer={<Button onClick={async () => {
        const prev = rates.find((r) => r.code === f.code && !r.effective_to)
        if (prev && prev.effective_from >= f.effective_from) return toast.error('The new version must start after the current one')
        if (prev) { const { error } = await supabase.from('tax_rates').update({ effective_to: addDaysIso(f.effective_from, -1) }).eq('id', prev.id); if (error) return toast.error(friendlyError(error)) }
        const { error } = await supabase.from('tax_rates').insert({ org_id: app!.org!.id, code: f.code, name: f.name, rate: Number(f.rate), effective_from: f.effective_from, is_recoverable: f.is_recoverable, output_account_id: f.output_account_id || prev?.output_account_id, input_account_id: f.input_account_id || prev?.input_account_id, sort_order: prev?.sort_order ?? 9 })
        if (error) return toast.error(friendlyError(error))
        toast.success('Rate version added'); setOpen(false); await qc.invalidateQueries({ queryKey: ['tax-rates'] })
      }}>Save</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} hint="Use the same code to replace a rate from a date" /><Input label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Input label="Rate (0.15 = 15%)" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /><Input label="Effective from" type="date" value={f.effective_from} onChange={(e) => setF({ ...f, effective_from: e.target.value })} />
          <Select label="Output account" value={f.output_account_id} onChange={(e) => setF({ ...f, output_account_id: e.target.value })} placeholder="Same as current" options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} />
          <Select label="Input account" value={f.input_account_id} onChange={(e) => setF({ ...f, input_account_id: e.target.value })} placeholder="Same as current" options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} />
          <Checkbox label="Input tax is recoverable" checked={f.is_recoverable} onChange={(v) => setF({ ...f, is_recoverable: v })} />
        </div>
      </Modal>
    </div>
  )
}
