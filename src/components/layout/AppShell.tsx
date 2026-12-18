import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ChevronsLeft, ChevronsRight, CloudOff, Wifi, Plus, HardDriveDownload, Settings, Home, Target, Dumbbell, Menu, LineChart, FlaskConical, Lock } from 'lucide-react'
import { ATHLETE_ONLY, NAV_MAIN, NAV_SYSTEM, ROADMAP } from './nav'
import { useSync } from '@/features/sync/useSync'
import { useAppData } from '@/hooks/useAppData'
import { useOnline } from '@/hooks/useOnline'
import { cn } from '@/utils/cn'
import { fmtDateLong, diffDays, toLocalDate } from '@/utils/dates'
import { Select } from '@/components/ui/Form'
import { Button } from '@/components/ui/Button'
import { setDataMode } from '@/database/db'

function useBackupStatus() {
  const { settings, today, throws } = useAppData()
  const last = settings.lastBackupAt ? toLocalDate(new Date(settings.lastBackupAt), settings.timeZone) : null
  const age = last ? diffDays(today, last) : null
  const overdue = settings.backupReminderDays > 0 && throws.length > 0 && (age === null || age >= settings.backupReminderDays)
  return { last, age, overdue }
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('ringbuch.sidebar') === 'collapsed')
  const toggle = () => {
    localStorage.setItem('ringbuch.sidebar', collapsed ? 'open' : 'collapsed')
    setCollapsed(!collapsed)
  }
  const { mode, trainer } = useAppData()
  return (
    <div className="flex min-h-full">
      <aside className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface lg:flex', collapsed ? 'w-[68px]' : 'w-60')}>
        <div className="flex h-16 items-center gap-2.5 px-4">
          <Logo />
          {!collapsed && <span className="text-[15px] font-semibold tracking-[0.12em]">RINGBUCH</span>}
        </div>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2" aria-label="Hauptnavigation">
          <NavGroup items={trainer ? NAV_MAIN.filter((i) => !ATHLETE_ONLY.includes(i.to)) : NAV_MAIN} collapsed={collapsed} />
          <NavGroup items={NAV_SYSTEM} collapsed={collapsed} title="System" />
          {!collapsed && !trainer && (
            <div>
              <div className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-fg-3">In Entwicklung</div>
              <ul className="space-y-0.5">
                {ROADMAP.map((r) => (
                  <li key={r.label} className="flex items-center gap-2.5 px-2 py-1.5 text-xs text-fg-3">
                    <r.icon size={15} aria-hidden />
                    <span className="flex-1 truncate">{r.label}</span>
                    <span className="text-[10px]">P{r.phase}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </nav>
        <button onClick={toggle} className="flex h-12 items-center gap-2 border-t border-line px-5 text-xs text-fg-2 hover:text-fg" aria-label={collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}>
          {collapsed ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} /> Einklappen</>}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {mode === 'demo' && <DemoBanner />}
        <Header />
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-10">
          <Outlet />
        </main>
      </div>
      <BottomNav />
    </div>
  )
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="14" fill="var(--surface-2)" />
      <circle cx="32" cy="32" r="19" fill="none" stroke="var(--accent)" strokeWidth="5" />
      <circle cx="40" cy="24" r="7" fill="var(--text)" />
    </svg>
  )
}

function NavGroup({ items, collapsed, title }: { items: typeof NAV_MAIN; collapsed: boolean; title?: string }) {
  return (
    <div>
      {title && !collapsed && <div className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-fg-3">{title}</div>}
      <ul className="space-y-0.5">
        {items.map((i) => (
          <li key={i.to}>
            <NavLink
              to={i.to}
              end={i.to === '/'}
              title={collapsed ? i.label : undefined}
              className={({ isActive }) =>
                cn(
                  'flex h-10 items-center gap-3 rounded-lg px-2.5 text-sm font-medium transition-colors',
                  isActive ? 'bg-accent-soft text-fg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                  collapsed && 'justify-center px-0',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <i.icon size={18} className={isActive ? 'text-accent' : ''} aria-hidden />
                  {!collapsed && i.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

function DemoBanner() {
  return (
    <div className="flex items-center justify-center gap-3 pt-safe-2 bg-warning-soft px-4 py-2 text-xs font-medium text-warning">
      <FlaskConical size={14} aria-hidden />
      Demo-Modus: synthetische Daten, getrennt von deinen echten Daten.
      <button
        className="underline underline-offset-2"
        onClick={() => {
          setDataMode('real')
          location.reload()
        }}
      >
        Demo beenden
      </button>
    </div>
  )
}

function Header() {
  const { today, seasons, season, setSeasonId, trainer } = useAppData()
  const online = useOnline()
  const sync = useSync()
  const backup = useBackupStatus()
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:h-16 lg:px-8">
        <Link to="/" className="flex items-center gap-2 lg:hidden" aria-label="Dashboard">
          <Logo size={26} />
          <span className="text-sm font-semibold tracking-[0.12em]">RINGBUCH</span>
        </Link>
        <div className="hidden whitespace-nowrap text-sm text-fg-2 lg:block">{fmtDateLong(today)}</div>
        <div className="flex-1" />
        {seasons.length > 0 && (
          <Select aria-label="Saison" value={season?.id ?? ''} onChange={(e) => setSeasonId(e.target.value || null)} className="hidden h-9 w-auto sm:block">
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        )}
        <span
          className={cn('hidden items-center gap-1.5 text-xs sm:flex', online ? 'text-fg-3' : 'text-warning')}
          title={online ? sync.signedIn ? 'Online – deine Geräte werden abgeglichen' : 'Online – alle Daten liegen lokal auf diesem Gerät' : 'Offline – die App funktioniert weiter, Daten werden lokal gespeichert'}
        >
          {online ? <Wifi size={15} aria-hidden /> : <CloudOff size={15} aria-hidden />}
          {online ? 'Online' : 'Offline'}
        </span>
        {!online && <CloudOff size={16} className="text-warning sm:hidden" aria-label="Offline" />}
        {sync.problem && (
          <Link to="/daten" className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-warning hover:bg-surface-2">
            <CloudOff size={15} aria-hidden /> Abgleich pausiert
          </Link>
        )}
        {!trainer && <><Link
          to="/daten"
          className={cn('flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-2', backup.overdue ? 'text-warning' : 'text-fg-3')}
          title={backup.last ? `Letztes Backup: vor ${backup.age} Tag(en)` : 'Noch kein Backup erstellt'}
        >
          <HardDriveDownload size={15} aria-hidden />
          <span className="hidden md:inline">{backup.last ? (backup.age === 0 ? 'Backup heute' : `Backup vor ${backup.age} T.`) : 'Kein Backup'}</span>
          <span className="sr-only md:hidden">{backup.overdue ? 'Backup fällig' : 'Backup'}</span>
        </Link>
        <Link to="/eintragen" className="hidden lg:block">
          <Button variant="primary" size="md" tabIndex={-1}>
            <Plus size={16} /> Eintragen
          </Button>
        </Link></>}
        <Link to="/einstellungen" className="hidden rounded-lg p-2 text-fg-2 hover:bg-surface-2 hover:text-fg lg:block" aria-label="Einstellungen">
          <Settings size={18} />
        </Link>
      </div>
    </header>
  )
}

function BottomNav() {
  const loc = useLocation()
  const { activeSession, activeStrengthSession, trainer } = useAppData()
  const running = activeSession ? `/live/${activeSession.id}` : activeStrengthSession ? `/kraft/live/${activeStrengthSession.id}` : null
  const item = (to: string, label: string, Icon: typeof Home, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => cn('flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium', isActive ? 'text-accent' : 'text-fg-2')}>
      <Icon size={21} aria-hidden />
      {label}
    </NavLink>
  )
  const moreActive = ['/mehr', '/daten', '/einstellungen', '/plan', '/analysen', '/wettkaempfe', '/sprints', '/sprungtests', ...(trainer ? [] : ['/bloecke', '/erholung'])].some((p) => loc.pathname.startsWith(p))
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden" aria-label="Navigation">
      <div className="mx-auto flex h-16 max-w-lg items-stretch">
        {item('/', 'Home', Home, true)}
        {item('/training', 'Training', Target)}
        {trainer ? item('/bloecke', 'Blöcke', LineChart) : <div className="flex flex-1 items-center justify-center">
          <Link
            to={running ?? '/eintragen'}
            className="relative -mt-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-white shadow-lg shadow-accent/30 ring-4 ring-bg"
            aria-label={running ? 'Laufende Einheit fortsetzen' : 'Eintragen'}
          >
            <Plus size={26} />
            {running && <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-bg bg-success" aria-hidden />}
          </Link>
        </div>}
        {item('/kraft', 'Kraft', Dumbbell)}
        <NavLink to="/mehr" className={cn('flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium', moreActive ? 'text-accent' : 'text-fg-2')}>
          <Menu size={21} aria-hidden />
          Mehr
        </NavLink>
      </div>
    </nav>
  )
}

export function MorePage() {
  const { trainer } = useAppData()
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="text-xl font-semibold">Mehr</h1>
      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {[...NAV_MAIN.filter((i) => ['/plan', '/wettkaempfe', '/sprints', '/sprungtests', '/analysen', ...(trainer ? [] : ['/bloecke', '/erholung'])].includes(i.to)), ...NAV_SYSTEM].map((i) => (
          <li key={i.to} className="border-b border-line last:border-0">
            <Link to={i.to} className="flex h-14 items-center gap-3 px-4 text-sm font-medium hover:bg-surface-2">
              <i.icon size={18} className="text-fg-2" aria-hidden /> {i.label}
            </Link>
          </li>
        ))}
      </ul>
      {!trainer && <div>
        <h2 className="mb-2 text-xs font-medium uppercase tracking-wider text-fg-3">In Entwicklung</h2>
        <ul className="rounded-2xl border border-line bg-surface">
          {ROADMAP.map((r) => (
            <li key={r.label} className="flex h-12 items-center gap-3 border-b border-line px-4 text-sm text-fg-3 last:border-0">
              <r.icon size={17} aria-hidden />
              <span className="flex-1">{r.label}</span>
              <span className="flex items-center gap-1 text-xs"><Lock size={12} aria-hidden /> Phase {r.phase}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-fg-3">Diese Module sind geplant und noch nicht verfügbar.</p>
      </div>}
    </div>
  )
}
