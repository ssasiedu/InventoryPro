import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, Menu, Moon, Sun, WifiOff, X } from 'lucide-react'
import { useSession } from '@/stores/session'
import { useOnline } from '@/hooks/useOnline'
import { ErrorBoundary, SkeletonRows, cn } from '@/components/ui'
import { applyTheme, type Theme } from '@/lib/theme'
import { publicImageUrl } from '@/lib/storage'
import { NAV } from './nav'
import { BranchSwitcher } from './BranchSwitcher'
import { NotificationBell } from './NotificationBell'
import { GlobalSearch } from './GlobalSearch'

export function AppShell() {
  const { app, can, canAny, signOut, setting } = useSession()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const online = useOnline()
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => setMobileOpen(false), [location.pathname])

  // session timeout (inactivity)
  const timeoutMin = Number(setting('session_timeout_minutes', 30))
  useEffect(() => {
    let timer = window.setTimeout(() => void signOut().then(() => navigate('/login?expired=1')), timeoutMin * 60_000)
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void signOut().then(() => navigate('/login?expired=1')), timeoutMin * 60_000)
    }
    const evs = ['mousedown', 'keydown', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      evs.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [timeoutMin, signOut, navigate])

  const theme = setting<Partial<Theme>>('theme', {})
  const dark = document.documentElement.classList.contains('dark')
  const sections = NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.perms || canAny(...i.perms)) })).filter((s) => s.items.length > 0)

  const sidebar = (
    <nav aria-label="Main" className="flex h-full flex-col overflow-y-auto bg-secondary text-secondary-fg">
      <div className="flex items-center gap-2 px-4 py-4">
        {app?.org?.logo_dark_path || app?.org?.logo_light_path ? (
          <img src={publicImageUrl(app.org.logo_dark_path ?? app.org.logo_light_path, 'branding')} alt="" className="h-8" />
        ) : (
          <div className="flex h-8 w-8 items-center justify-center rounded-brand bg-primary font-bold text-primary-fg">IP</div>
        )}
        <span className="truncate font-semibold">{app?.org?.trading_name ?? 'InventoryPro'}</span>
      </div>
      {sections.map((s) => (
        <div key={s.label} className="px-2 pb-1">
          {s.items.length > 1 ? (
            <button className="flex min-h-[40px] w-full items-center gap-2 rounded px-2 text-xs font-semibold uppercase opacity-80 hover:opacity-100" onClick={() => setCollapsed((c) => ({ ...c, [s.label]: !c[s.label] }))} aria-expanded={!collapsed[s.label]}>
              <s.icon className="h-4 w-4" aria-hidden />
              <span className="flex-1 text-left">{s.label}</span>
              <ChevronDown className={cn('h-3 w-3 transition', collapsed[s.label] && '-rotate-90')} aria-hidden />
            </button>
          ) : null}
          {!collapsed[s.label] &&
            s.items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === '/app' || i.to === '/app/fleet' || i.to === '/app/crm' || i.to === '/app/sms' || i.to === '/app/pos'}
                className={({ isActive }) => cn('flex min-h-[40px] items-center gap-2 rounded px-3 text-sm', s.items.length > 1 && 'pl-8', isActive ? 'bg-white/15 font-semibold' : 'opacity-90 hover:bg-white/10')}>
                {s.items.length === 1 && <s.icon className="h-4 w-4" aria-hidden />}
                {i.label}
              </NavLink>
            ))}
        </div>
      ))}
    </nav>
  )

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="hidden w-64 shrink-0 lg:block no-print">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" onClick={() => setMobileOpen(false)}>
          <div className="w-72" onClick={(e) => e.stopPropagation()}>{sidebar}</div>
          <div className="flex-1 bg-black/40" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-border bg-white px-3 py-2 dark:bg-slate-900 no-print">
          <button aria-label={mobileOpen ? 'Close menu' : 'Open menu'} className="rounded p-2 hover:bg-muted lg:hidden" onClick={() => setMobileOpen((o) => !o)}>
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <BranchSwitcher />
          <div className="ml-auto flex items-center gap-1">
            {!online && <span className="flex items-center gap-1 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900"><WifiOff className="h-4 w-4" />Offline</span>}
            <GlobalSearch />
            <NotificationBell />
            <button aria-label="Toggle dark mode" className="rounded p-2 hover:bg-muted min-h-touch min-w-touch" onClick={() => applyTheme({ ...theme, mode: dark ? 'light' : 'dark' })}>
              {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <div className="hidden text-right text-xs sm:block">
              <div className="font-medium">{app?.profile?.full_name}</div>
              <div className="text-fg-muted">{app?.roles.join(', ').replace(/_/g, ' ').toLowerCase()}</div>
            </div>
            <button aria-label="Sign out" className="rounded p-2 hover:bg-muted min-h-touch min-w-touch" onClick={() => void signOut().then(() => navigate('/login'))}>
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </header>
        <main id="main" className="flex-1 overflow-y-auto p-3 sm:p-5">
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<SkeletonRows rows={8} />}>{can('dashboard.view') || app ? <Outlet /> : null}</Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}
