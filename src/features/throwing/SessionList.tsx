import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, GitCompare, List, Plus, Search, SlidersHorizontal, Target, X } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input, Select } from '@/components/ui/Form'
import { Badge, EmptyState, PageHeader } from '@/components/ui/misc'
import { Segmented } from '@/components/ui/Chips'
import { summarize } from '@/analytics/throwing'
import type { Throw, TrainingSession } from '@/types/entities'
import { addDays, fmtDateShort, fmtMonth, fmtTime, fmtWeekday, parseLocalDate, startOfIsoWeek, startOfMonth } from '@/utils/dates'
import { fmtKg, fmtM, fmtPct } from '@/utils/units'
import { cn } from '@/utils/cn'
import { activeOptions, tagLabel, typeLabel } from './helpers'
import { ENV_LABEL } from '@/i18n/labels'

interface Filters {
  q: string
  type: string
  weight: string
  technique: string
  env: string
  from: string
  to: string
}
const EMPTY: Filters = { q: '', type: '', weight: '', technique: '', env: '', from: '', to: '' }

export function SessionList() {
  const { sessions, throws, settings, today, trainer } = useAppData()
  const navigate = useNavigate()
  const [view, setView] = useState<'list' | 'calendar'>(() => (localStorage.getItem('ringbuch.historyView') as 'list') ?? 'list')
  const [f, setF] = useState<Filters>(EMPTY)
  const [showFilters, setShowFilters] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<string[]>([])

  const throwsBySession = useMemo(() => {
    const m = new Map<string, Throw[]>()
    for (const t of throws) m.set(t.sessionId, [...(m.get(t.sessionId) ?? []), t])
    return m
  }, [throws])

  const filtered = useMemo(() => {
    const q = f.q.trim().toLowerCase()
    return sessions
      .filter((s) => {
        const ts = throwsBySession.get(s.id) ?? []
        if (f.type && s.type !== f.type) return false
        if (f.env && s.environment !== f.env) return false
        if (f.from && s.localDate < f.from) return false
        if (f.to && s.localDate > f.to) return false
        if (f.weight && !ts.some((t) => t.shotWeightG === Number(f.weight))) return false
        if (f.technique && !ts.some((t) => t.technique === f.technique)) return false
        if (q) {
          const hay = [s.notes, s.location, typeLabel(settings, s.type), ...s.focusTags.map((k) => tagLabel(settings, k)), ...ts.map((t) => t.notes ?? '')].join(' ').toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  }, [sessions, throwsBySession, f, settings])

  const activeFilterCount = Object.entries(f).filter(([k, v]) => k !== 'q' && v !== '').length
  const setView2 = (v: 'list' | 'calendar') => {
    localStorage.setItem('ringbuch.historyView', v)
    setView(v)
  }

  return (
    <div>
      <PageHeader
        title="Stoßtraining"
        subtitle={`${sessions.length} Einheiten · ${throws.length} Versuche`}
        actions={
          <>
            <Segmented ariaLabel="Ansicht" options={[{ value: 'list', label: <span className="flex items-center gap-1.5"><List size={14} /> Liste</span> }, { value: 'calendar', label: <span className="flex items-center gap-1.5"><CalendarDays size={14} /> Kalender</span> }]} value={view} onChange={setView2} />
            {!trainer && <Link to="/eintragen">
              <Button variant="primary" tabIndex={-1}>
                <Plus size={16} /> Neue Einheit
              </Button>
            </Link>}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" aria-hidden />
          <Input aria-label="Suche" placeholder="Notizen, Ort, Schwerpunkte …" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} className="pl-9" />
        </div>
        <Button onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
          <SlidersHorizontal size={16} /> Filter{activeFilterCount > 0 && <Badge tone="accent">{activeFilterCount}</Badge>}
        </Button>
        {view === 'list' && (
          <Button
            variant={selecting ? 'primary' : 'secondary'}
            onClick={() => {
              setSelecting(!selecting)
              setSelected([])
            }}
          >
            <GitCompare size={16} /> Vergleichen
          </Button>
        )}
      </div>

      {showFilters && (
        <Card className="mb-4 grid grid-cols-2 gap-3 p-4 md:grid-cols-3 xl:grid-cols-6">
          <Select aria-label="Trainingsart" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            <option value="">Alle Trainingsarten</option>
            {settings.sessionTypes.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </Select>
          <Select aria-label="Kugelgewicht" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })}>
            <option value="">Alle Gewichte</option>
            {settings.shotWeightsG.map((w) => <option key={w} value={w}>{fmtKg(w)}</option>)}
          </Select>
          <Select aria-label="Technik" value={f.technique} onChange={(e) => setF({ ...f, technique: e.target.value })}>
            <option value="">Alle Techniken</option>
            {activeOptions(settings.techniques).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </Select>
          <Select aria-label="Halle oder Freiluft" value={f.env} onChange={(e) => setF({ ...f, env: e.target.value })}>
            <option value="">Halle & Freiluft</option>
            <option value="indoor">Halle</option>
            <option value="outdoor">Freiluft</option>
          </Select>
          <Input type="date" aria-label="Von" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
          <Input type="date" aria-label="Bis" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
          {activeFilterCount > 0 && (
            <Button variant="ghost" size="sm" className="col-span-full justify-self-start" onClick={() => setF({ ...EMPTY, q: f.q })}>
              <X size={14} /> Filter zurücksetzen
            </Button>
          )}
        </Card>
      )}

      {selecting && (
        <div className="top-below-header sticky z-20 mb-3 flex items-center gap-3 rounded-xl border border-accent/40 bg-surface px-4 py-2.5 text-sm">
          <span className="flex-1">{selected.length} von max. 6 Einheiten gewählt</span>
          <Button variant="primary" size="sm" disabled={selected.length < 2} onClick={() => navigate(`/training/vergleich?ids=${selected.join(',')}`)}>
            Vergleichen
          </Button>
        </div>
      )}

      {sessions.length === 0 ? (
        <Card>
          <EmptyState icon={Target} title="Noch keine Einheiten" text={trainer ? undefined : 'Starte deine erste Einheit – im Live-Modus trägst du jeden Stoß in Sekunden ein.'} action={trainer ? undefined : <Link to="/eintragen"><Button variant="primary" tabIndex={-1}><Plus size={16} /> Erste Einheit starten</Button></Link>} />
        </Card>
      ) : view === 'list' ? (
        filtered.length === 0 ? (
          <Card><EmptyState icon={Search} title="Keine Treffer" text="Passe Suche oder Filter an." /></Card>
        ) : (
          <SessionGroups sessions={filtered} throwsBySession={throwsBySession} selecting={selecting} selected={selected} onToggle={(id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 6 ? s : [...s, id]))} />
        )
      ) : (
        <CalendarView sessions={filtered} throwsBySession={throwsBySession} today={today} />
      )}
    </div>
  )
}

function SessionGroups({ sessions, throwsBySession, selecting, selected, onToggle }: { sessions: TrainingSession[]; throwsBySession: Map<string, Throw[]>; selecting: boolean; selected: string[]; onToggle: (id: string) => void }) {
  const groups = useMemo(() => {
    const m = new Map<string, TrainingSession[]>()
    for (const s of sessions) m.set(startOfMonth(s.localDate), [...(m.get(startOfMonth(s.localDate)) ?? []), s])
    return [...m.entries()]
  }, [sessions])
  return (
    <div className="space-y-6">
      {groups.map(([month, list]) => (
        <section key={month}>
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wider text-fg-3">{fmtMonth(month)}</h2>
          <ul className="space-y-2">
            {list.map((s) => (
              <SessionRow key={s.id} s={s} throws={throwsBySession.get(s.id) ?? []} selecting={selecting} selected={selected.includes(s.id)} onToggle={() => onToggle(s.id)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function SessionRow({ s, throws, selecting, selected, onToggle }: { s: TrainingSession; throws: Throw[]; selecting?: boolean; selected?: boolean; onToggle?: () => void }) {
  const { settings, trainer } = useAppData()
  const weights = [...new Set(throws.map((t) => t.shotWeightG))].sort((a, b) => a - b)
  const main = weights.includes(settings.competitionShotWeightG) ? settings.competitionShotWeightG : weights[0]
  const mainSum = summarize(throws.filter((t) => t.shotWeightG === main))
  const all = summarize(throws)
  const content = (
    <>
      <div className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-surface-2 py-1.5">
        <span className="text-[10px] uppercase text-fg-3">{fmtWeekday(s.localDate)}</span>
        <span className="num text-base font-semibold">{parseLocalDate(s.localDate).getUTCDate()}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{typeLabel(settings, s.type)}</span>
          {s.type === 'competition' && <Badge tone="accent">WK</Badge>}
          {s.status === 'active' && <Badge tone="success">läuft</Badge>}
        </div>
        <div className="mt-0.5 truncate text-xs text-fg-2">
          {fmtTime(s.startedAt, settings.timeZone)} · {ENV_LABEL[s.environment]}
          {weights.length > 0 && ` · ${weights.map(fmtKg).join(', ')}`}
          {s.durationMin !== null && ` · ${s.durationMin} min`}
          {s.rpe !== null && ` · RPE ${s.rpe}`}
        </div>
        {s.focusTags.length > 0 && <div className="mt-0.5 truncate text-xs text-fg-3">{s.focusTags.map((k) => tagLabel(settings, k)).join(', ')}</div>}
      </div>
      <div className="hidden text-right sm:block">
        <div className="text-[10px] uppercase text-fg-3">Top-3 {main ? fmtKg(main) : ''}</div>
        <div className="num text-sm font-semibold">{fmtM(mainSum.top3)}</div>
      </div>
      <div className="w-20 text-right">
        <div className="text-[10px] uppercase text-fg-3">{all.best === null && all.valid > 0 ? 'Stöße' : 'Bester'}</div>
        <div className="num text-base font-semibold">{all.best === null && all.valid > 0 ? all.executed : fmtM(mainSum.best)}</div>
      </div>
      <div className="hidden w-28 whitespace-nowrap text-right md:block">
        <div className="text-[10px] uppercase text-fg-3">Versuche</div>
        <div className="num text-sm">{all.valid}/{all.executed} <span className="text-fg-3">{fmtPct(all.validity)}</span></div>
      </div>
    </>
  )
  const cls = cn('flex items-center gap-3 rounded-xl border bg-surface p-3 transition-colors hover:border-line-strong', selected ? 'border-accent' : 'border-line')
  return (
    <li>
      {selecting ? (
        <button type="button" onClick={onToggle} aria-pressed={selected} className={cn(cls, 'w-full text-left')}>
          <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs', selected ? 'border-accent bg-accent text-white' : 'border-line-strong')} aria-hidden>
            {selected && '✓'}
          </span>
          {content}
        </button>
      ) : (
        <Link to={s.status === 'active' && !trainer ? `/live/${s.id}` : `/training/${s.id}`} className={cls}>
          {content}
        </Link>
      )}
    </li>
  )
}

function CalendarView({ sessions, throwsBySession, today }: { sessions: TrainingSession[]; throwsBySession: Map<string, Throw[]>; today: string }) {
  const [month, setMonth] = useState(startOfMonth(today))
  const [day, setDay] = useState<string | null>(null)
  const byDay = useMemo(() => {
    const m = new Map<string, TrainingSession[]>()
    for (const s of sessions) m.set(s.localDate, [...(m.get(s.localDate) ?? []), s])
    return m
  }, [sessions])
  const first = startOfIsoWeek(month)
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i))
  const shiftMonth = (n: number) => {
    const d = parseLocalDate(month)
    d.setUTCMonth(d.getUTCMonth() + n)
    setMonth(d.toISOString().slice(0, 8) + '01')
  }
  const daySessions = day ? byDay.get(day) ?? [] : []
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={() => shiftMonth(-1)} aria-label="Vorheriger Monat"><ChevronLeft size={18} /></Button>
          <h2 className="text-sm font-semibold">{fmtMonth(month)}</h2>
          <Button variant="ghost" size="icon" onClick={() => shiftMonth(1)} aria-label="Nächster Monat"><ChevronRight size={18} /></Button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-fg-3">
          {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => <div key={d} className="py-1">{d}</div>)}
          {days.map((d) => {
            const list = byDay.get(d) ?? []
            const inMonth = d.slice(0, 7) === month.slice(0, 7)
            return (
              <button
                key={d}
                onClick={() => setDay(d)}
                aria-label={`${fmtDateShort(d)}: ${list.length} Einheiten`}
                className={cn(
                  'flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border text-sm',
                  day === d ? 'border-accent' : 'border-transparent hover:bg-surface-2',
                  !inMonth && 'opacity-35',
                  d === today && 'font-bold text-accent',
                )}
              >
                <span className="num">{parseLocalDate(d).getUTCDate()}</span>
                <span className="flex h-1.5 gap-0.5">
                  {list.slice(0, 3).map((s) => <span key={s.id} className={cn('h-1.5 w-1.5 rounded-full', s.type === 'competition' ? 'bg-warning' : 'bg-accent')} />)}
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex gap-4 text-xs text-fg-2">
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> Training</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-warning" /> Wettkampf</span>
        </div>
      </Card>
      <div>
        <h2 className="mb-2 text-sm font-semibold">{day ? fmtDateShort(day) : 'Tag wählen'}</h2>
        {day && daySessions.length === 0 && <p className="text-sm text-fg-2">Keine Einheit an diesem Tag.</p>}
        <ul className="space-y-2">{daySessions.map((s) => <SessionRow key={s.id} s={s} throws={throwsBySession.get(s.id) ?? []} />)}</ul>
      </div>
    </div>
  )
}

