import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase, db } from '@/lib/supabase'
import { friendlyError } from '@/lib/rpc'
import { useSession, useWorkingBranch } from '@/stores/session'
import { formatMoney } from '@/lib/money'
import { displayGhPhone } from '@/lib/phone'
import { Badge, Button, Card, PageHeader, SkeletonRows } from '@/components/ui'
import { ResourcePage } from '@/features/_framework/ResourcePage'
import { ResourceForm } from '@/features/_framework/ResourceForm'
import type { FieldSpec, Row } from '@/features/_framework/types'
import { useOptions } from '@/features/_framework/lookup'

export function customerFields(tiers: { value: string; label: string }[], terms: { value: string; label: string }[], branches: { value: string; label: string }[]): FieldSpec[] {
  return [
    { name: 'customer_type', label: 'Type', type: 'select', required: true, options: [{ value: 'individual', label: 'Individual' }, { value: 'business', label: 'Business' }], defaultValue: 'individual', section: 'Identity' },
    { name: 'code', label: 'Customer code', type: 'text', hint: 'Leave blank to number automatically' },
    { name: 'first_name', label: 'First name', type: 'text', showIf: (v) => v.customer_type !== 'business' },
    { name: 'last_name', label: 'Last name', type: 'text', showIf: (v) => v.customer_type !== 'business' },
    { name: 'trading_name', label: 'Trading name', type: 'text', showIf: (v) => v.customer_type === 'business' },
    { name: 'registration_no', label: 'Registration number', type: 'text', showIf: (v) => v.customer_type === 'business' },
    { name: 'tin', label: 'TIN / VAT number', type: 'text' },
    { name: 'ghana_card_no', label: 'Ghana Card number', type: 'text', showIf: (v) => v.customer_type !== 'business', placeholder: 'GHA-000000000-0' },
    { name: 'date_of_birth', label: 'Date of birth (for birthday SMS)', type: 'date', showIf: (v) => v.customer_type !== 'business' },
    { name: 'phone', label: 'Phone', type: 'phone', section: 'Contact' },
    { name: 'phone2', label: 'Second phone', type: 'phone' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'address', label: 'Address', type: 'text' },
    { name: 'digital_address', label: 'GhanaPost digital address', type: 'text', placeholder: 'GA-123-4567' },
    { name: 'billing_address', label: 'Billing address', type: 'text', showIf: (v) => v.customer_type === 'business' },
    { name: 'delivery_address', label: 'Delivery address', type: 'text' },
    { name: 'gps_lat', label: 'GPS latitude', type: 'number' },
    { name: 'gps_lng', label: 'GPS longitude', type: 'number' },
    { name: 'price_tier_id', label: 'Price tier', type: 'select', required: true, options: tiers, section: 'Commercial' },
    { name: 'credit_limit', label: 'Credit limit', type: 'money', perm: 'customers.credit_edit', defaultValue: '0' },
    { name: 'payment_terms_id', label: 'Payment terms', type: 'select', options: terms },
    { name: 'credit_mode', label: 'Over the limit', type: 'select', options: [{ value: 'block', label: 'Block the invoice' }, { value: 'warn', label: 'Warn and require approval' }], defaultValue: 'block', perm: 'customers.credit_edit' },
    { name: 'block_when_overdue_days', label: 'Block credit when overdue more than (days)', type: 'number', perm: 'customers.credit_edit' },
    { name: 'is_tax_exempt', label: 'Tax exempt', type: 'checkbox' },
    { name: 'exemption_cert_no', label: 'Exemption certificate no.', type: 'text', showIf: (v) => Boolean(v.is_tax_exempt) },
    { name: 'exemption_expiry', label: 'Certificate expiry', type: 'date', showIf: (v) => Boolean(v.is_tax_exempt) },
    { name: 'wht_applicable', label: 'Customer deducts withholding tax', type: 'checkbox' },
    { name: 'home_branch_id', label: 'Home branch', type: 'select', options: branches },
    { name: 'sales_rep_id', label: 'Sales rep', type: 'lookup', lookup: { table: 'profiles', label: 'full_name', search: ['full_name'], base: (q) => q.eq('is_active', true) } },
    { name: 'tags', label: 'Tags', type: 'tags' },
    { name: 'sms_opt_in', label: 'Accepts SMS', type: 'checkbox', defaultValue: true },
    { name: 'preferred_print_format', label: 'Preferred print format', type: 'select', options: [{ value: 'a4', label: 'A4' }, { value: 'pos80', label: 'POS 80 mm' }] },
    { name: 'is_active', label: 'Active', type: 'checkbox', defaultValue: true },
  ]
}

export function CustomersPage() {
  const navigate = useNavigate()
  return (
    <ResourcePage config={{
      key: 'customers', title: 'Customers', singular: 'Customer', from: 'v_customer_balances', select: '*', search: ['display_name', 'code'],
      newLink: '/app/customers/new', rowLink: (r) => `/app/customers/${r.customer_id as string}`, editPerm: 'customers.edit', viewPerm: 'customers.view',
      defaultSort: { key: 'display_name', dir: 'asc' }, importEntity: 'customers',
      columns: [
        { key: 'code', header: 'Code', sortable: true },
        { key: 'display_name', header: 'Name', sortable: true, mobile: 'title' },
        { key: 'balance', header: 'Balance', align: 'right', sortable: true, cell: (r) => formatMoney(String(r.balance ?? 0)), mobile: 'meta' },
        { key: 'overdue', header: 'Overdue', align: 'right', cell: (r) => (Number(r.overdue) > 0 ? <span className="text-red-700">{formatMoney(String(r.overdue))}</span> : '—') },
        { key: 'credit_limit', header: 'Limit', align: 'right', cell: (r) => formatMoney(String(r.credit_limit ?? 0)) },
        { key: 'available_credit', header: 'Available', align: 'right', cell: (r) => formatMoney(String(r.available_credit ?? 0)), hiddenByDefault: true },
        { key: 'advance_balance', header: 'Advances', align: 'right', cell: (r) => (Number(r.advance_balance) ? formatMoney(String(r.advance_balance)) : '—') },
        { key: 'pending_cheques', header: 'Pending cheques', align: 'right', cell: (r) => (Number(r.pending_cheques) ? formatMoney(String(r.pending_cheques)) : '—') },
      ],
      toolbar: <Button variant="outline" onClick={() => navigate('/app/import?entity=customers')}>Import</Button>,
    }} />
  )
}

export function CustomerEdit() {
  const { id } = useParams()
  const isNew = !id
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { app, can } = useSession()
  const working = useWorkingBranch()
  const tiers = useOptions('price_tiers', 'name', { order: 'sort_order' })
  const terms = useOptions('payment_terms', 'name', { order: 'days' })
  const branches = useOptions('branches', 'name', { order: 'code' })
  const { data: customer, isLoading } = useQuery({ queryKey: ['customer', id], enabled: !isNew, queryFn: async () => (await supabase.from('customers').select('*').eq('id', id!).single()).data })
  if ((!isNew && isLoading) || !tiers.data || !terms.data || !branches.data) return <SkeletonRows />
  const generalTier = tiers.data.find((t) => t.label === 'General')?.value
  const initial: Row = isNew ? { customer_type: 'individual', price_tier_id: generalTier, home_branch_id: working, sms_opt_in: true, is_active: true, credit_limit: '0' } : (customer as unknown as Row)
  const save = async (v: Row) => {
    try {
      if (isNew) {
        const code = (v.code as string) || `CUS-${Date.now().toString().slice(-6)}`
        const { data, error } = await db.from('customers').insert({ ...v, code, org_id: app?.org?.id }).select('id').single()
        if (error) throw error
        toast.success('Customer created')
        navigate(`/app/customers/${(data as Row).id as string}`)
      } else {
        const { error } = await db.from('customers').update(v).eq('id', id)
        if (error) throw error
        toast.success('Customer saved')
        await qc.invalidateQueries({ queryKey: ['customer', id] })
        navigate(`/app/customers/${id}`)
      }
    } catch (e) {
      toast.error(friendlyError(e as { message: string; code?: string }))
    }
  }
  return (
    <div className="space-y-4">
      <PageHeader title={isNew ? 'New customer' : `Edit ${customer?.display_name ?? ''}`} crumbs={[{ label: 'Customers', to: '/app/customers' }, { label: isNew ? 'New' : customer?.display_name ?? '' }]}
        status={customer?.is_walk_in ? <Badge>Walk-in</Badge> : undefined}
        actions={can('customers.edit') && <Button type="submit" form="customer-form">Save</Button>} />
      <Card>
        <ResourceForm formId="customer-form" fields={customerFields(tiers.data, terms.data, branches.data)} initial={initial} onSubmit={save} disabled={!can('customers.edit')} />
      </Card>
      {customer && <p className="text-xs text-fg-muted">Phone shown as {displayGhPhone(customer.phone)}</p>}
    </div>
  )
}
