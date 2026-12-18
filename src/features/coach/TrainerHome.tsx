import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarRange, CheckCircle2, ChevronLeft, ChevronRight, Circle, Upload } from 'lucide-react'
import { attendance, dayStatus, loadOf, velocityCheck } from '@/analytics/blocks'
import { JUMP_TYPE_LABEL, METRIC_LABEL, METRIC_UNIT, bestOf, metricsFor, metricValues } from '@/analytics/jumps'
import { setVelocity, totalVolumeKg } from '@/analytics/strength'
import { groupThrows, summarize } from '@/analytics/throwing'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge, KpiCard } from '@/components/ui/misc'
import { useBlockReports } from '@/features/blocks/useBlockReports'
import { NextCompetition } from '@/features/competitions/CompetitionsPage'
import { WEEKDAY_SHORT, exerciseName, fmtTargets } from '@/features/plan/format'
import { feedbackFor, fmtLoss } from '@/features/strength/feedback'
import { tagLabel, techLabel, typeLabel } from '@/features/throwing/helpers'
import { useSync } from '@/features/sync/useSync'
import { useAppData } from '@/hooks/useAppData'
import type { StrengthSession, TrainingSession, Weekday } from '@/types/entities'
import { cn } from '@/utils/cn'
import { addDays, fmtDateLong, fmtDateTime, startOfIsoWeek } from '@/utils/dates'
import { fmtKg, fmtLoadKg, fmtM, fmtMps, fmtNum } from '@/utils/units'
import { ReflectionView } from '@/components/shared/Reflection'
import { SprintRuns } from '@/features/sprints/SprintRuns'
import { WeekNote } from './NoteView'

/** Start page of the trainer: what was actually trained, not what is planned. */
export function TrainerHome() {
  const { athlete, settings, today, sessions, throws, strengthSessions, strengthSets, jumpTests, sprintSessions, plans } = useAppData()
  const sync = useSync()
  const reports = useBlockReports()
  const block = reports.filter((r) => r.state === 'current').at(-1)
  const days = useMemo(() => [...new Set([...sessions, ...strengthSessions, ...jumpTests, ...sprintSessions].map((s) => s.localDate))].sort(), [sessions, strengthSessions, jumpTests, sprintSessions])
  const lastDay = [...days].reverse().find((d) => d <= today) ?? today
  const [picked, setPicked] = useState<string | null>(null)
  const date = picked ?? lastDay

  const week = startOfIsoWeek(today)
  const stats = (from: string) => {
    const to = addDays(from, 6)
    const on = (d: string) => d >= from && d <= to
    const ss = strengthSessions.filter((s) => on(s.localDate))
    return {
      throws: throws.filter((t) => on(t.localDate) && t.status !== 'skipped').length,
      volume: totalVolumeKg(strengthSets.filter((s) => on(s.localDate))) / 1000,
      ...loadOf([...sessions.filter((s) => on(s.localDate)), ...ss]),
      att: attendance(plans, { sessions, strengthSessions, sprintSessions }, from, to, today),
      check: velocityCheck(ss, strengthSets.filter((s) => on(s.localDate))),
    }
  }
  const now = stats(week)
  const prev = stats(addDays(week, -7))
  const done = now.att.throwing.done + now.att.strength.done + now.att.sprint.done
  const planned = now.att.throwing.planned + now.att.strength.planned + now.att.sprint.planned

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-fg-2">Traineransicht</p>
          <h1 className="text-2xl font-semibold tracking-tight">{athlete?.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-2">
            {block ? <Link to={`/bloecke?block=${block.id}`} className="text-accent">{block.name} · Woche {block.week} von {block.weeks.length}</Link> : <span>Aktuell kein Trainingsplan</span>}
            {sync.lastSyncAt && <span className="num">Stand {fmtDateTime(sync.lastSyncAt, settings.timeZone)}</span>}
          </p>
        </div>
        <Link to="/plan"><Button variant="primary" tabIndex={-1}><Upload size={16} /> Plan hochladen</Button></Link>
      </div>

      <NextCompetition />
      <DayReport date={date} onDate={setPicked} days={days} />

      <section aria-label="Diese Woche" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Diese Woche</h2>
          <WeekStrip week={week} selected={date} onPick={setPicked} />
        </div>
        <WeekNote date={today} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <KpiCard label="Einheiten laut Plan" value={planned ? `${done}/${planned}` : '–'} sub="gemacht / bisher geplant" />
          <KpiCard label="Stöße" value={now.throws} sub={`Vorwoche: ${prev.throws}`} />
          <KpiCard label="Kraftvolumen" value={fmtNum(now.volume, 1)} unit="t" sub={`Vorwoche: ${fmtNum(prev.volume, 1)} t`} title="Summe Gewicht × Wiederholungen" />
          <KpiCard label="Belastung" value={fmtNum(now.load)} unit={now.load !== null ? 'sRPE' : undefined} sub={now.missing ? `${now.missing} ohne RPE/Dauer` : `Vorwoche: ${fmtNum(prev.load)}`} />
          <KpiCard label="Arbeitssätze im Ziel" value={now.check.measured ? `${now.check.inTarget}/${now.check.measured}` : '–'} sub={now.check.measured ? `${now.check.tooHeavy} zu schwer` : 'keine Messwerte'} />
        </div>
      </section>
    </div>
  )
}

function WeekStrip({ week, selected, onPick }: { week: string; selected: string; onPick: (d: string) => void }) {
  const { plans, sessions, strengthSessions, sprintSessions, today } = useAppData()
  return (
    <div className="flex gap-1" role="group" aria-label="Tage der Woche">
      {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((wd) => {
        const d = addDays(week, wd - 1)
        const s = dayStatus(plans, { sessions, strengthSessions, sprintSessions }, d)
        const did = s.throwDone || s.strengthDone || s.sprintDone
        const open = (s.throwPlanned && !s.throwDone) || (s.strengthPlanned && !s.strengthDone) || (s.sprintPlanned && !s.sprintDone)
        const label = did ? (open ? 'teilweise trainiert' : 'trainiert') : open ? (d < today ? 'geplant, nichts eingetragen' : 'geplant') : 'frei'
        return (
          <button key={d} onClick={() => onPick(d)} disabled={d > today} aria-label={`${WEEKDAY_SHORT[wd]}: ${label}`} title={label} className={cn('flex h-12 w-10 flex-col items-center justify-center gap-1 rounded-lg border text-xs disabled:opacity-60', d === selected ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}>
            {WEEKDAY_SHORT[wd]}
            {did ? <CheckCircle2 size={13} className={open ? 'text-warning' : 'text-success'} aria-hidden /> : open ? <Circle size={13} className={d < today ? 'text-warning' : 'text-fg-3'} aria-hidden /> : <span className="h-[13px] text-fg-3" aria-hidden>–</span>}
          </button>
        )
      })}
    </div>
  )
}

function DayReport({ date, onDate, days }: { date: string; onDate: (d: string) => void; days: string[] }) {
  const { today, sessions, strengthSessions, jumpTests, sprintSessions, plans } = useAppData()
  const ts = sessions.filter((s) => s.localDate === date)
  const ss = strengthSessions.filter((s) => s.localDate === date)
  const sp = sprintSessions.filter((s) => s.localDate === date)
  const js = jumpTests.filter((t) => t.localDate === date)
  const st = dayStatus(plans, { sessions, strengthSessions, sprintSessions }, date)
  const missing = [st.throwPlanned && !st.throwDone && 'Stoßtraining', st.strengthPlanned && !st.strengthDone && 'Krafttraining', st.sprintPlanned && !st.sprintDone && 'Sprints'].filter(Boolean)
  const before = [...days].reverse().find((d) => d < date)
  const after = days.find((d) => d > date && d <= today)
  return (
    <Card>
      <CardHeader
        title={date === today ? 'Heute trainiert' : `Trainiert am ${fmtDateLong(date)}`}
        subtitle={st.plan?.name}
        action={
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" disabled={!before} onClick={() => before && onDate(before)} aria-label="Vorheriger Trainingstag"><ChevronLeft size={18} /></Button>
            {date !== today && <Button variant="ghost" size="sm" onClick={() => onDate(today)}>Heute</Button>}
            <Button variant="ghost" size="icon" disabled={!after} onClick={() => after && onDate(after)} aria-label="Nächster Trainingstag"><ChevronRight size={18} /></Button>
          </div>
        }
      />
      <div className="space-y-5 px-5 pb-5">
        {ts.length + ss.length + js.length + sp.length === 0 && <p className="text-sm text-fg-2">An diesem Tag wurde nichts eingetragen.</p>}
        {ts.map((s) => <ThrowReport key={s.id} s={s} />)}
        {ss.map((s) => <StrengthReport key={s.id} s={s} />)}
        {sp.map((s) => (
          <section key={s.id} className="text-sm">
            <Link to="/sprints" className="font-semibold hover:underline">Sprints</Link>
            <SprintRuns session={s} />
          </section>
        ))}
        {js.map((t) => {
          const m = metricsFor(t.type)[0]
          const best = bestOf(metricValues(t, m), m)
          return <p key={t.id} className="num text-sm"><Link to="/sprungtests" className="font-semibold hover:underline">{JUMP_TYPE_LABEL[t.type]}{t.boxHeightCm ? ` (${t.boxHeightCm} cm)` : ''}</Link> · {METRIC_LABEL[m]} {fmtNum(best, m === 'rsi' ? 2 : 1)} {METRIC_UNIT[m]} · {t.attempts.length} Versuche</p>
        })}
        {missing.length > 0 && <p className="flex items-center gap-2 text-sm text-fg-2"><CalendarRange size={15} aria-hidden /> Laut Plan {date === today ? 'noch offen' : 'nicht eingetragen'}: {missing.join(', ')}</p>}
      </div>
    </Card>
  )
}

const meta = (s: { durationMin: number | null; rpe: number | null }) => [s.durationMin !== null && `${s.durationMin} min`, s.rpe !== null && `RPE ${s.rpe.toLocaleString('de-DE')}`].filter(Boolean).join(' · ')

function ThrowReport({ s }: { s: TrainingSession }) {
  const { throws, settings } = useAppData()
  const own = throws.filter((t) => t.sessionId === s.id)
  return (
    <section className="text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link to={`/training/${s.id}`} className="font-semibold hover:underline">{typeLabel(settings, s.type)}</Link>
        {s.status === 'active' && <Badge tone="success">läuft</Badge>}
        <span className="num text-fg-2">{[`${own.filter((t) => t.status !== 'skipped').length} Stöße`, meta(s), s.quality && `Qualität ${s.quality}/5`].filter(Boolean).join(' · ')}</span>
      </div>
      {s.focusTags.length > 0 && <p className="mt-1 text-fg-2">Schwerpunkte: {s.focusTags.map((k) => tagLabel(settings, k)).join(', ')}</p>}
      <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {[...groupThrows(own).values()].map((g) => {
          const r = summarize(g.throws)
          return (
            <li key={`${g.key.shotWeightG}|${g.key.technique}`} className="num rounded-xl border border-line px-3 py-2">
              <div className="font-medium">{fmtKg(g.key.shotWeightG)} · {techLabel(settings, g.key.technique)}</div>
              <div className="text-fg-2">{r.executed} Stöße{r.fouls > 0 && `, ${r.fouls} ungültig`}{r.best !== null && <> · Bester <span className="font-medium text-fg">{fmtM(r.best)} m</span></>}{r.top3 !== null && ` · Top-3 ${fmtM(r.top3)}`}</div>
            </li>
          )
        })}
      </ul>
      <ReflectionView of={s} />
      {s.notes && <p className="mt-2 whitespace-pre-line text-fg-2">„{s.notes}“</p>}
    </section>
  )
}

function StrengthReport({ s }: { s: StrengthSession }) {
  const { strengthSets, exercises } = useAppData()
  const sets = strengthSets.filter((x) => x.sessionId === s.id)
  const ids = [...new Set([...s.items.map((i) => i.exerciseId), ...sets.map((x) => x.exerciseId)])]
  return (
    <section className="text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link to={`/kraft/${s.id}`} className="font-semibold hover:underline">Krafttraining</Link>
        {s.status === 'active' && <Badge tone="success">läuft</Badge>}
        <span className="num text-fg-2">{[`${sets.length} Sätze`, `${fmtNum(totalVolumeKg(sets))} kg Volumen`, meta(s)].filter(Boolean).join(' · ')}</span>
      </div>
      <ul className="mt-2 space-y-2">
        {ids.map((id) => {
          const item = s.items.find((i) => i.exerciseId === id) ?? null
          const own = sets.filter((x) => x.exerciseId === id).sort((a, b) => a.setNo - b.setNo)
          const targets = item ? fmtTargets(item) : ''
          return (
            <li key={id} className="rounded-xl border border-line px-3 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium">{exerciseName(exercises, id)}</span>
                {item?.plannedSets && <span className="num text-xs text-fg-2">Plan {item.plannedSets}×{item.repsText ?? item.plannedReps}{targets && ` · ${targets}`}</span>}
              </div>
              {own.length === 0 ? <p className="text-fg-3">Keine Sätze eingetragen</p> : (
                <ol className="num mt-1 flex flex-wrap gap-x-5 gap-y-1">
                  {own.map((x) => {
                    const fb = feedbackFor(x, item)
                    const v = setVelocity(x)
                    return (
                      <li key={x.id} title={fb?.label}>
                        <span className="font-medium">{fmtLoadKg(x.loadG)} kg × {x.reps}</span>
                        {v !== null && <span className="text-fg-2"> @ {fmtMps(v)}</span>}
                        {x.velocityLossPct !== null && <span className="text-fg-3"> VL {fmtLoss(x.velocityLossPct)}</span>}
                        {fb && <span className={cn('ml-1', fb.cls)} role="img" aria-label={fb.label}>{fb.mark}</span>}
                      </li>
                    )
                  })}
                </ol>
              )}
            </li>
          )
        })}
      </ul>
      {sets.length > 0 && <p className="mt-1.5 text-xs text-fg-3">✓ im Ziel · ↑ schneller als Ziel, meist Steigerungssatz · ↓ zu langsam · ! zu wenige Wiederholungen oder zu hoher Verlust</p>}
      <ReflectionView of={s} />
      {s.notes && <p className="mt-2 whitespace-pre-line text-fg-2">„{s.notes}“</p>}
    </section>
  )
}
