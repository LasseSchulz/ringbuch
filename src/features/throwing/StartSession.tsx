import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Play, History, ChevronDown, CalendarRange, Dumbbell } from 'lucide-react'
import { planDay } from '@/database/strength'
import type { PlanRef, Weekday } from '@/types/entities'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { startSession } from '@/database/repositories'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ChipSelect, Segmented } from '@/components/ui/Chips'
import { Field, FieldLabel, Input } from '@/components/ui/Form'
import { PageHeader } from '@/components/ui/misc'
import type { Environment } from '@/types/entities'
import { FocusPicker } from './FocusPicker'
import { activeOptions, defaultWithDistance, typeLabel, weightOptions, techLabel } from './helpers'
import { fmtDate, fmtTime } from '@/utils/dates'
import { fmtKg } from '@/utils/units'

export function StartSession() {
  const { settings, sessions, athlete, activeSession, today, plans } = useAppData()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { run, busy } = useAsyncAction()

  const template = useMemo(() => {
    const fromId = params.get('from')
    if (fromId) return sessions.find((s) => s.id === fromId) ?? null
    return [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null
  }, [params, sessions])

  // Started from a plan day: first planned throw series sets weight and technique.
  const planRef = useMemo<PlanRef | null>(() => {
    const p = plans.find((x) => x.id === params.get('plan'))
    const wd = Number(params.get('day'))
    return p && wd >= 1 && wd <= 7 ? { planId: p.id, weekday: wd as Weekday } : null
  }, [plans, params])
  const plannedFirst = useMemo(() => {
    if (!planRef) return null
    const p = plans.find((x) => x.id === planRef.planId)
    return p ? planDay(p, planRef.weekday).blocks.flatMap((b) => (b.kind === 'throw' ? b.throwItems : []))[0] ?? null : null
  }, [plans, planRef])
  const planName = planRef ? plans.find((x) => x.id === planRef.planId)?.name : null

  const [type, setType] = useState(template?.type ?? 'distance')
  // null = follow the session type until the athlete decides
  const [measure, setMeasure] = useState<boolean | null>(params.get('from') ? template?.withDistance ?? null : null)
  const withDistance = measure ?? defaultWithDistance(type)
  const [env, setEnv] = useState<Environment>(template?.environment ?? 'outdoor')
  const [weight, setWeight] = useState(plannedFirst?.shotWeightG ?? template?.lastShotWeightG ?? settings.competitionShotWeightG)
  const [tech, setTech] = useState(plannedFirst?.technique ?? template?.lastTechnique ?? activeOptions(settings.techniques)[0]?.key ?? 'rotation')
  const [location, setLocation] = useState(template?.location ?? '')
  const [focus, setFocus] = useState<string[]>(params.get('from') ? template?.focusTags ?? [] : [])
  const [showMore, setShowMore] = useState(false)
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('')

  const start = () =>
    run(async () => {
      if (!athlete) throw new Error('Kein Athletenprofil')
      let at: Date | undefined
      if (date !== today || time) {
        // Retroactive entry: interpret date/time as local wall clock time.
        at = new Date(`${date}T${time || '12:00'}:00`)
        if (Number.isNaN(at.getTime())) throw new Error('Ungültiges Datum')
      }
      const s = await startSession({ athleteId: athlete.id, type, environment: env, shotWeightG: weight, technique: tech, location, focusTags: focus, withDistance, timeZone: settings.timeZone, at, planRef })
      navigate(`/live/${s.id}`)
    })

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Neue Einheit" subtitle="Einstellungen werden für alle Stöße übernommen und können im Live-Modus jederzeit gewechselt werden." />

      {activeSession && (
        <Card className="mb-5 flex flex-wrap items-center gap-3 border-success/40 p-4">
          <span className="h-2.5 w-2.5 rounded-full bg-success" aria-hidden />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold">Laufende Einheit</div>
            <div className="text-fg-2">
              {typeLabel(settings, activeSession.type)} · {fmtDate(activeSession.localDate)}, {fmtTime(activeSession.startedAt, settings.timeZone)}
            </div>
          </div>
          <Link to={`/live/${activeSession.id}`}>
            <Button variant="success" tabIndex={-1}>
              <History size={16} /> Fortsetzen
            </Button>
          </Link>
        </Card>
      )}

      {planName ? (
        <Card className="mb-5 flex items-center gap-3 p-4 text-sm">
          <CalendarRange size={18} className="text-accent" aria-hidden />
          <span className="min-w-0 flex-1">Nach Plan <span className="font-medium">{planName}</span> – die geplanten Serien siehst du im Live-Modus.</span>
        </Card>
      ) : (
        <Link to="/kraft" className="mb-5 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-sm hover:bg-surface-2">
          <Dumbbell size={18} className="text-fg-2" aria-hidden />
          <span className="flex-1">Krafttraining erfassen? <span className="text-fg-2">Zum Kraftraum</span></span>
        </Link>
      )}

      <Card className="space-y-6 p-5">
        <div>
          <FieldLabel>Trainingsart</FieldLabel>
          <ChipSelect ariaLabel="Trainingsart" options={activeOptions(settings.sessionTypes, type).map((o) => ({ value: o.key, label: o.label }))} value={type} onChange={(t) => { setType(t); setMeasure(null) }} />
        </div>
        <div>
          <FieldLabel>Weiten</FieldLabel>
          <Segmented ariaLabel="Weiten" options={[{ value: 'yes', label: 'Weiten eintragen' }, { value: 'no', label: 'Nur zählen' }]} value={withDistance ? 'yes' : 'no'} onChange={(v) => setMeasure(v === 'yes')} />
        </div>
        <div>
          <FieldLabel>Ort</FieldLabel>
          <Segmented ariaLabel="Halle oder Freiluft" options={[{ value: 'outdoor', label: 'Freiluft' }, { value: 'indoor', label: 'Halle' }]} value={env} onChange={setEnv} />
        </div>
        <div>
          <FieldLabel>Kugelgewicht</FieldLabel>
          <ChipSelect ariaLabel="Kugelgewicht" options={weightOptions(settings, weight).map((o) => ({ ...o, label: o.value === settings.competitionShotWeightG ? <>{o.label} <span className="text-[10px] text-fg-3">WK</span></> : o.label }))} value={weight} onChange={setWeight} />
        </div>
        <div>
          <FieldLabel>Technik</FieldLabel>
          <ChipSelect ariaLabel="Technik" options={activeOptions(settings.techniques, tech).map((o) => ({ value: o.key, label: o.label }))} value={tech} onChange={setTech} />
        </div>

        <FocusPicker settings={settings} values={focus} onChange={setFocus} />

        <button type="button" onClick={() => setShowMore(!showMore)} className="flex items-center gap-1.5 text-sm text-fg-2 hover:text-fg" aria-expanded={showMore}>
          <ChevronDown size={16} className={showMore ? 'rotate-180' : ''} /> Weitere Angaben (Ort, Nachtragen)
        </button>
        {showMore && (
          <div className="space-y-5 border-t border-line pt-5">
            <Field label="Trainingsort">{(id) => <Input id={id} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="z. B. Stadion, Halle Nord" />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Datum" hint="Für nachgetragene Einheiten">{(id) => <Input id={id} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />}</Field>
              <Field label="Uhrzeit (optional)">{(id) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
            </div>
          </div>
        )}
      </Card>

      <div className="sticky bottom-20 mt-5 lg:bottom-4">
        <Button variant="primary" size="xl" className="w-full shadow-lg" disabled={busy || !date} onClick={start}>
          <Play size={20} /> Einheit starten · {fmtKg(weight)} · {techLabel(settings, tech)}
        </Button>
      </div>
    </div>
  )
}
