import { Building2 } from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/stores/session'
import { t } from '@/lib/i18n'

/** The selected branch is global state, persisted per user; every list, report and lookup filters to it. */
export function BranchSwitcher() {
  const { app, branchId, setBranchId } = useSession()
  const qc = useQueryClient()
  if (!app) return null
  const options = app.branches
  return (
    <label className="flex items-center gap-2">
      <Building2 className="h-4 w-4 text-fg-muted" aria-hidden />
      <span className="sr-only">Branch</span>
      <select
        className="input h-10 min-h-0 w-auto max-w-[220px] font-medium"
        value={branchId ?? ''}
        onChange={async (e) => {
          try {
            await setBranchId(e.target.value || null)
            await qc.invalidateQueries()
          } catch (err) {
            toast.error((err as Error).message)
          }
        }}
      >
        {app.all_branches && <option value="">{t('app.allBranches')}</option>}
        {options.map((b) => (
          <option key={b.id} value={b.id}>
            {b.code} – {b.name}
          </option>
        ))}
      </select>
    </label>
  )
}
