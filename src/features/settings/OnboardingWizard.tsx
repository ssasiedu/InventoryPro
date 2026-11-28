import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendlyError } from '@/lib/rpc'
import { useSession } from '@/stores/session'
import { Button, Card, PageHeader } from '@/components/ui'
import { BrandingSettings, Branches, BusinessRules, CompanySettings, Users } from './SettingsPage'

const STEPS = [
  { id: 'company', title: 'Company details', help: 'Legal name, TIN and VAT number appear on every invoice.' },
  { id: 'branding', title: 'Logo and colours', help: 'Upload your logo and pick brand colours. The preview checks contrast for readability.' },
  { id: 'branches', title: 'Branches', help: 'Each branch gets a main warehouse, receiving / sales-floor / damaged bins, an in-transit bin, a walk-in customer and cash accounts.' },
  { id: 'rules', title: 'Business rules', help: 'Cashier discount limit, cheque clearing days, credit control and more. You can change these any time.' },
  { id: 'users', title: 'Users', help: 'Invite your team and give them roles and branches.' },
  { id: 'data', title: 'Your data', help: 'Bring in products, customers, vendors and opening balances.' },
] as const

/** First-run setup for a new company; every step can be revisited later in Settings. */
export function OnboardingWizard() {
  const { app, refresh } = useSession()
  const navigate = useNavigate()
  const [i, setI] = useState(0)
  const step = STEPS[i]
  const finish = async () => {
    const { error } = await supabase.from('organizations').update({ onboarding_completed: true }).eq('id', app!.org!.id)
    if (error) return toast.error(friendlyError(error))
    await refresh(); toast.success('Setup complete – welcome to InventoryPro'); navigate('/app')
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Set up your company" subtitle={`Step ${i + 1} of ${STEPS.length}: ${step.title}`} />
      <ol className="flex flex-wrap gap-2" aria-label="Setup steps">{STEPS.map((s, j) => <li key={s.id}><button onClick={() => setI(j)} className={`flex items-center gap-1 rounded-full border px-3 py-1 text-sm ${j === i ? 'border-primary bg-primary text-primary-fg' : 'border-border'}`} aria-current={j === i ? 'step' : undefined}>{j < i && <CheckCircle2 className="h-4 w-4" />}{s.title}</button></li>)}</ol>
      <p className="text-sm text-fg-muted">{step.help}</p>
      {step.id === 'company' && <CompanySettings />}
      {step.id === 'branding' && <BrandingSettings />}
      {step.id === 'branches' && <Branches />}
      {step.id === 'rules' && <BusinessRules />}
      {step.id === 'users' && <Users />}
      {step.id === 'data' && (
        <Card title="Bring in your data">
          <ul className="grid gap-3 sm:grid-cols-2">
            {[['/app/import?entity=products', 'Import products', 'Spreadsheet with SKU, name, category, unit, cost, tax class, barcode.'], ['/app/import?entity=customers', 'Import customers', 'Name, phone, tier, credit limit, payment terms.'], ['/app/import?entity=vendors', 'Import vendors', 'Name, phone, TIN, payment terms, WHT.'], ['/app/finance/opening-balances', 'Opening balances', 'GL balances, customer and vendor balances, opening stock.']].map(([to, title, desc]) => (
              <li key={to}><Link to={to} className="card block p-4 hover:shadow-md"><div className="font-medium">{title}</div><p className="text-sm text-fg-muted">{desc}</p></Link></li>
            ))}
          </ul>
        </Card>
      )}
      <div className="flex justify-between">
        <Button variant="outline" disabled={i === 0} onClick={() => setI(i - 1)}>Back</Button>
        {i < STEPS.length - 1 ? <Button onClick={() => setI(i + 1)}>Next</Button> : <Button onClick={() => void finish()}>Finish setup</Button>}
      </div>
    </div>
  )
}
