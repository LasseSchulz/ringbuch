import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Play, History, ChevronDown } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { startSession } from '@/database/repositories'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ChipMulti, ChipSelect, Segmented } from '@/components/ui/Chips'
import { Field, FieldLabel, Input } from '@/components/ui/Form'
import { PageHeader } from '@/components/ui/misc'
import type { Environment } from '@/types/entities'
import { activeOptions, typeLabel, weightOptions, techLabel } from './helpers'
import { fmtDate, fmtTime } from '@/utils/dates'
import { fmtKg } from '@/utils/units'

export function StartSession() {
  const { settings, sessions, athlete, activeSession, today } = useAppData()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { run, busy } = useAsyncAction()

  const template = useMemo(() => {
    const fromId = params.get('from')
    if (fromId) return sessions.find((s) => s.id === fromId) ?? null
    return [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null
  }, [params, sessions])

  const [type, setType] = useState(template?.type ?? 'technique')
  const [env, setEnv] = useState<Environment>(template?.environment ?? 'outdoor')
  const [weight, setWeight] = useState(template?.lastShotWeightG ?? settings.competitionShotWeightG)
  const [tech, setTech] = useState(template?.lastTechnique ?? activeOptions(settings.techniques)[0]?.key ?? 'rotation')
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
      const s = await startSession({ athleteId: athlete.id, type, environment: env, shotWeightG: weight, technique: tech, location, focusTags: focus, timeZone: settings.timeZone, at })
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

      <Card className="space-y-6 p-5">
        <div>
          <FieldLabel>Trainingsart</FieldLabel>
          <ChipSelect ariaLabel="Trainingsart" options={activeOptions(settings.sessionTypes, type).map((o) => ({ value: o.key, label: o.label }))} value={type} onChange={setType} />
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

        <button type="button" onClick={() => setShowMore(!showMore)} className="flex items-center gap-1.5 text-sm text-fg-2 hover:text-fg" aria-expanded={showMore}>
          <ChevronDown size={16} className={showMore ? 'rotate-180' : ''} /> Weitere Angaben (Ort, Schwerpunkte, Nachtragen)
        </button>
        {showMore && (
          <div className="space-y-5 border-t border-line pt-5">
            <Field label="Trainingsort">{(id) => <Input id={id} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="z. B. Stadion, Halle Nord" />}</Field>
            <div>
              <FieldLabel>Technikschwerpunkte</FieldLabel>
              <ChipMulti size="sm" ariaLabel="Technikschwerpunkte" options={activeOptions(settings.techniqueTags).map((o) => ({ value: o.key, label: o.label }))} values={focus} onChange={setFocus} />
            </div>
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
