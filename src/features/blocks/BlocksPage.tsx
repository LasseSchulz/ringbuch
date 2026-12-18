import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarRange } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { firstLast, perWeek, type Attendance, type BlockExercise, type BlockReport, type BlockWeek, type TopSet, type WeekRow } from '@/analytics/blocks'
import { METRIC_UNIT } from '@/analytics/jumps'
import { axisProps, ChartTooltip, gridProps } from '@/components/charts/chartTheme'
import { ReflectionView } from '@/components/shared/Reflection'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ChipSelect, Segmented } from '@/components/ui/Chips'
import { Field, Select } from '@/components/ui/Form'
import { Badge, Delta, EmptyState, KpiCard, PageHeader } from '@/components/ui/misc'
import { exerciseName, kwRange } from '@/features/plan/format'
import { fmtSec, fmtSpeed, fmtSprint } from '@/features/sprints/format'
import { fmtSleep } from '@/features/recovery/labels'
import { techLabel } from '@/features/throwing/helpers'
import { useAppData } from '@/hooks/useAppData'
import { useBlockReports, useSeasonReports } from './useBlockReports'
import type { JumpMetric } from '@/types/entities'
import { fmtDate } from '@/utils/dates'
import { fmtKg, fmtLoadKg, fmtM, fmtMps, fmtNum } from '@/utils/units'

const ratio = (a: Attendance) => (a.planned ? `${a.done}/${a.planned}` : '–')
const fmtTop = (t: TopSet | null) => (t ? `${fmtLoadKg(t.loadG)} kg × ${t.reps}${t.velocity !== null ? ` @ ${fmtMps(t.velocity)}` : ''}` : '–')
const fmtJump = (v: number, m: string) => `${fmtNum(v, m === 'rsi' ? 2 : 1)} ${METRIC_UNIT[m as JumpMetric]}`.trim()

export function BlocksPage() {
  const [params, setParams] = useSearchParams()
  const seasons = params.get('ansicht') === 'saison'
  return (
    <div className="space-y-5">
      <PageHeader title="Trainingsblöcke" subtitle={seasons ? 'Auswertung je Saison' : 'Auswertung je Trainingsplan'} actions={<Segmented ariaLabel="Ansicht" options={[{ value: 'block', label: 'Blöcke' }, { value: 'saison', label: 'Saisons' }]} value={seasons ? 'saison' : 'block'} onChange={(v) => setParams(v === 'saison' ? { ansicht: v } : {}, { replace: true })} />} />
      {seasons ? <Seasons /> : <Blocks />}
    </div>
  )
}

const pick = (reports: BlockReport[], id: string | null) => reports.find((r) => r.id === id) ?? reports.filter((r) => r.state === 'current').at(-1) ?? reports.filter((r) => r.state !== 'future').at(-1) ?? reports[0]

function Blocks() {
  const [params, setParams] = useSearchParams()
  const reports = useBlockReports()
  const started = reports.filter((r) => r.state !== 'future')
  const cur = pick(reports, params.get('block'))
  if (!cur) return <Card><EmptyState icon={CalendarRange} title="Noch kein Trainingsblock" text="Jeder Trainingsplan ist ein Block. Importiere zuerst einen Plan." action={<Link to="/plan"><Button variant="primary" tabIndex={-1}>Zum Trainingsplan</Button></Link>} /></Card>
  return (
    <>
      <ChipSelect ariaLabel="Trainingsblock" options={reports.map((r) => ({ value: r.id, label: r.name }))} value={cur.id} onChange={(v) => setParams({ block: v }, { replace: true })} />
      <BlockDetail r={cur} />
      {started.length > 1 && <Comparison title="Blöcke im Vergleich" first="Block" reports={started} />}
    </>
  )
}

function Seasons() {
  const { trainer } = useAppData()
  const [params, setParams] = useSearchParams()
  const reports = useSeasonReports()
  const blocks = useBlockReports()
  const cur = pick(reports, params.get('saison'))
  const hint = trainer ? undefined : <Link to="/einstellungen"><Button variant="primary" tabIndex={-1}>Saison anlegen</Button></Link>
  if (!cur) return <Card><EmptyState icon={CalendarRange} title="Noch keine Saison" text="Lege zum Beispiel eine Hallensaison und eine Freiluftsaison mit Beginn und Ende an." action={hint} /></Card>
  const inSeason = blocks.filter((b) => b.state !== 'future' && b.startDate <= cur.endDate && b.endDate >= cur.startDate)
  const started = reports.filter((r) => r.state !== 'future')
  return (
    <>
      <ChipSelect ariaLabel="Saison" options={reports.map((r) => ({ value: r.id, label: r.name }))} value={cur.id} onChange={(v) => setParams({ ansicht: 'saison', saison: v }, { replace: true })} />
      <BlockDetail r={cur} />
      {inSeason.length > 0 && <Comparison title="Blöcke dieser Saison" first="Block" reports={inSeason} />}
      {started.length > 1 ? <Comparison title="Saisons im Vergleich" first="Saison" reports={started} /> : !trainer && <p className="text-sm text-fg-2">Für einen Vergleich lege Hallen- und Freiluftsaison getrennt an, in den <Link to="/einstellungen" className="text-accent">Einstellungen</Link>.</p>}
    </>
  )
}

/** Same content, week by week. */
function WeekByWeek({ r }: { r: BlockReport }) {
  const { exercises, settings } = useAppData()
  if (r.weekRows.length === 0) return null
  // weeks that are still to come stay out
  const weeks = r.weeks.slice(0, Math.max(...r.weekRows.map((x) => x.cells.findLastIndex((c) => c !== null))) + 1)
  const label = (w: WeekRow) => (w.kind === 'exercise' ? exerciseName(exercises, w.exerciseId!) : w.kind === 'throw' ? `${fmtKg(w.group!.shotWeightG)} · ${techLabel(settings, w.group!.technique)}` : w.kind === 'sprint' ? fmtSprint(w.sprint!) : { load: 'Belastung (sRPE)', sleep: 'Ø Schlaf (h)', check: 'Ø Kurz-Check (1–5)' }[w.kind])
  const cell = (w: WeekRow, c: NonNullable<WeekRow['cells'][number]>) => {
    if (c.set) return <>{fmtLoadKg(c.set.loadG)} × {c.set.reps}{c.set.velocity !== null && <span className="block text-xs text-fg-3">{fmtMps(c.set.velocity)} m/s</span>}</>
    return { throw: fmtM(c.value), sprint: fmtMps(c.value), load: fmtNum(c.value), sleep: fmtSleep(c.value), check: fmtNum(c.value, 1), exercise: '' }[w.kind]
  }
  const change = (w: WeekRow) => {
    const i = firstLast(w, r.weeks)
    if (!i || w.kind === 'load' || w.kind === 'sleep' || w.kind === 'check') return '–'
    const [a, b] = [w.cells[i[0]]!, w.cells[i[1]]!]
    const sign = (v: number) => (v > 0 ? '+' : '')
    // same load and repetitions: the velocity tells the progress
    if (a.set && b.set && a.set.loadG === b.set.loadG && a.set.reps === b.set.reps && a.set.velocity !== null && b.set.velocity !== null) return <Delta value={(b.set.velocity - a.set.velocity) * 100} format={(v) => `${sign(v)}${fmtNum(v / 100, 2)} m/s`} />
    if (w.kind === 'exercise') return <Delta value={b.value - a.value} format={(v) => `${sign(v)}${fmtLoadKg(v)} kg`} />
    return w.kind === 'throw' ? <Delta value={b.value - a.value} format={(v) => `${sign(v)}${fmtNum(v / 100, 2)} m`} /> : <Delta value={(b.value - a.value) * 100} format={(v) => `${sign(v)}${fmtNum(v / 100, 2)} m/s`} />
  }
  const groups = [{ title: 'Kraft: schwerster Satz', kinds: ['exercise'] }, { title: 'Stoß: bester Trainingsstoß (m)', kinds: ['throw'] }, { title: 'Sprint: Top-Speed (m/s)', kinds: ['sprint'] }, { title: r.weekRows.some((w) => w.kind === 'sleep' || w.kind === 'check') ? 'Belastung und Erholung' : 'Belastung', kinds: ['load', 'sleep', 'check'] }]
  return (
    <Card>
      <CardHeader title="Woche für Woche" subtitle="Gleicher Trainingsinhalt, direkt vergleichbar. Grün: bester Wert im Block" />
      <div className="overflow-x-auto px-2 pb-3">
        <table className="num w-full text-sm" style={{ minWidth: `${14 + weeks.length * 5.5}rem` }}>
          <thead className="text-xs text-fg-3"><tr><Th left>Inhalt</Th>{weeks.map((w) => <Th key={w.weekStart}>{w.deload ? `${w.label} (Deload)` : w.label}</Th>)}<Th>Erste → letzte</Th></tr></thead>
          {groups.map((g) => {
            const rows = r.weekRows.filter((w) => g.kinds.includes(w.kind))
            return rows.length > 0 && (
              <tbody key={g.title}>
                <tr className="border-t border-line"><td colSpan={weeks.length + 2} className="bg-surface-2 px-3 py-1.5 text-xs font-medium text-fg-2">{g.title}</td></tr>
                {rows.map((w) => {
                  const vals = w.cells.filter((c) => c !== null).map((c) => c.value)
                  const best = ['throw', 'sprint', 'exercise'].includes(w.kind) && vals.length > 1 && Math.min(...vals) < Math.max(...vals) ? Math.max(...vals) : null
                  return (
                    <tr key={w.key} className="border-t border-line align-top">
                      <td className="sticky left-0 max-w-[9rem] bg-surface px-3 py-2 font-medium sm:max-w-[12rem]">{label(w)}</td>
                      {w.cells.slice(0, weeks.length).map((c, i) => <td key={weeks[i].weekStart} className={`whitespace-nowrap px-3 py-2 text-right ${c && c.value === best ? 'font-semibold text-success' : 'text-fg-2'}`}>{c ? cell(w, c) : '–'}</td>)}
                      <td className="whitespace-nowrap px-3 py-2 text-right">{change(w)}</td>
                    </tr>
                  )
                })}
              </tbody>
            )
          })}
        </table>
      </div>
      <p className="px-5 pb-4 text-xs text-fg-3">Erste → letzte Woche ohne Deload. Gleiches Gewicht und gleiche Wiederholungen: verglichen wird die Geschwindigkeit.</p>
    </Card>
  )
}

const KIND = { throw: 'Stoßtraining', strength: 'Kraft', sprint: 'Sprint' }
function Reflections({ r }: { r: BlockReport }) {
  const [all, setAll] = useState(false)
  if (r.reflections.length === 0) return null
  return (
    <Card>
      <CardHeader title="Was lief gut, was lief schlecht" subtitle={`${r.reflections.filter((x) => x.wentWell).length}× gut, ${r.reflections.filter((x) => x.wentBadly).length}× schlecht notiert`} />
      <ul>
        {r.reflections.slice(0, all ? undefined : 8).map((x, i) => (
          <li key={i} className="border-t border-line px-5 py-3">
            <div className="num text-xs text-fg-2">{fmtDate(x.localDate)} · {KIND[x.kind]}</div>
            <ReflectionView of={x} className="mt-1 space-y-1 text-sm" />
          </li>
        ))}
      </ul>
      {!all && r.reflections.length > 8 && <div className="border-t border-line px-5 py-3"><Button size="sm" onClick={() => setAll(true)}>Alle {r.reflections.length} anzeigen</Button></div>}
    </Card>
  )
}

function BlockDetail({ r }: { r: BlockReport }) {
  const { settings } = useAppData()
  const p = r
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-2">
        <span className="num">{fmtDate(p.startDate)} – {fmtDate(p.endDate)} · {kwRange(p.startDate, p.endDate)}</span>
        <Badge tone={r.state === 'current' ? 'accent' : 'neutral'}>{r.state === 'current' ? `Woche ${r.week} von ${r.weeks.length}` : r.state === 'past' ? 'abgeschlossen' : 'noch nicht begonnen'}</Badge>
        {r.plan && <Link to={`/plan/${p.id}`} className="text-accent">Plan und Notizen</Link>}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <KpiCard label="Stoßtage laut Plan" value={ratio(r.throwing)} sub={r.throwing.planned ? 'gemacht / geplant' : 'keine geplant'} />
        <KpiCard label="Krafttage laut Plan" value={ratio(r.strength)} sub={r.strength.planned ? 'gemacht / geplant' : 'keine geplant'} />
        <KpiCard label="Stöße" value={fmtNum(r.throwCount)} sub={`Ø ${fmtNum(perWeek(r, (w) => w.throws))} pro Woche`} />
        <KpiCard label="Kraftvolumen" value={fmtNum(r.volumeKg / 1000, 1)} unit="t" sub={`Ø ${fmtNum((perWeek(r, (w) => w.volumeKg) ?? 0) / 1000, 1)} t pro Woche`} title="Summe Gewicht × Wiederholungen" />
        <KpiCard label="Belastung" value={fmtNum(r.load)} unit={r.load !== null ? 'sRPE' : undefined} sub={r.loadMissing ? `${r.loadMissing} ohne RPE/Dauer` : 'RPE × Minuten'} />
        <KpiCard label="Wettkämpfe" value={r.competitions.length || '–'} sub={r.competitions.length ? `Bester: ${fmtM(Math.max(...r.competitions.map((c) => c.best ?? 0)) || null)} m` : r.plan ? 'keine im Block' : 'keine in der Saison'} />
      </div>

      <WeekByWeek r={r} />

      <div className="grid gap-4 xl:grid-cols-2">
        <WeekChart title="Stöße pro Woche" weeks={r.weeks} value={(w) => w.throws} fmt={(v) => `${fmtNum(v)} Stöße`} />
        <WeekChart title="Kraftvolumen pro Woche" weeks={r.weeks} value={(w) => w.volumeKg / 1000} fmt={(v) => `${fmtNum(v, 1)} t`} />
      </div>

      <Card>
        <CardHeader title="Kraft je Übung" subtitle="Schwerster Satz am ersten und letzten Trainingstag, Deload-Wochen ausgenommen" />
        {r.exercises.length === 0 ? <p className="px-5 pb-5 text-sm text-fg-2">In diesem Zeitraum wurden keine Sätze erfasst.</p> : <ExerciseTable rows={r.exercises} />}
      </Card>

      <Card>
        <CardHeader title="Stoßtraining je Kugel und Technik" subtitle="Nur Training, ohne Wettkämpfe" />
        {r.groups.length === 0 ? <p className="px-5 pb-5 text-sm text-fg-2">In diesem Zeitraum wurden keine Stöße erfasst.</p> : (
          <div className="overflow-x-auto px-2 pb-3">
            <table className="num w-full min-w-[34rem] text-sm">
              <thead className="text-xs text-fg-3"><tr><Th left>Kugel</Th><Th left>Technik</Th><Th>Stöße</Th><Th>Bester</Th><Th>Top-3 Ø</Th><Th>Ø</Th></tr></thead>
              <tbody>
                {r.groups.map((g) => (
                  <tr key={`${g.key.shotWeightG}|${g.key.technique}`} className="border-t border-line">
                    <Td left strong>{fmtKg(g.key.shotWeightG)}</Td><Td left>{techLabel(settings, g.key.technique)}</Td><Td>{g.summary.executed}</Td>
                    <Td strong>{g.summary.best !== null ? `${fmtM(g.summary.best)} m` : 'ohne Weite'}</Td><Td>{g.summary.top3 !== null ? fmtM(g.summary.top3) : '–'}</Td><Td>{g.summary.mean !== null ? fmtM(g.summary.mean) : '–'}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {r.sprints.length > 0 && (
        <Card>
          <CardHeader title={r.plan ? 'Sprints im Block' : 'Sprints der Saison'} subtitle={`Höchstgeschwindigkeit je Strecke und Widerstand${r.sprint.planned ? ` · Sprinttage laut Plan ${ratio(r.sprint)}` : ''}`} />
          <div className="overflow-x-auto px-2 pb-3">
            <table className="num w-full min-w-[36rem] text-sm">
              <thead className="text-xs text-fg-3"><tr><Th left>Sprint</Th><Th>Tage</Th><Th>Läufe</Th><Th>Top-Speed</Th><Th>Erster Tag</Th><Th>Letzter Tag</Th><Th>Beste Zeit</Th></tr></thead>
              <tbody>
                {r.sprints.map((s) => (
                  <tr key={s.key} className="border-t border-line">
                    <Td left strong>{fmtSprint(s)}</Td><Td>{s.days}</Td><Td>{s.runs}</Td><Td strong>{fmtSpeed(s.topSpeed)}</Td><Td>{s.days > 1 ? fmtSpeed(s.first.topSpeed) : '–'}</Td><Td>{fmtSpeed(s.last.topSpeed)}</Td><Td strong>{fmtSec(s.best)} s</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {r.jumps.length > 0 && (
        <Card>
          <CardHeader title={r.plan ? 'Sprungtests im Block' : 'Sprungtests der Saison'} subtitle="Bestwert am ersten und letzten Testtag" />
          <ul className="num px-5 pb-4 text-sm">
            {r.jumps.map((j) => <li key={j.key} className="flex justify-between gap-3 py-1"><span>{j.label}</span><span className="text-fg-2">{j.days > 1 ? `${fmtJump(j.first, j.metric)} → ${fmtJump(j.last, j.metric)}` : `${fmtJump(j.last, j.metric)} (ein Test)`}</span></li>)}
          </ul>
        </Card>
      )}
      <Reflections r={r} />
    </>
  )
}

const Th = ({ children, left }: { children: string; left?: boolean }) => <th className={`px-3 py-2 font-medium ${left ? 'text-left' : 'text-right'}`}>{children}</th>
const Td = ({ children, left, strong }: { children: React.ReactNode; left?: boolean; strong?: boolean }) => <td className={`whitespace-nowrap px-3 py-2 ${left ? 'text-left' : 'text-right'} ${strong ? 'font-medium' : 'text-fg-2'}`}>{children}</td>

function ExerciseTable({ rows }: { rows: BlockExercise[] }) {
  const { exercises } = useAppData()
  return (
    <div className="overflow-x-auto px-2 pb-3">
      <table className="num w-full min-w-[46rem] text-sm">
        <thead className="text-xs text-fg-3"><tr><Th left>Übung</Th><Th>Tage</Th><Th>Schwerster Satz</Th><Th>Erster Tag</Th><Th>Letzter Tag</Th><Th>Gewicht</Th><Th>Im Ziel</Th><Th>Zu schwer</Th></tr></thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.exerciseId} className="border-t border-line">
              <Td left strong>{exerciseName(exercises, e.exerciseId)}</Td><Td>{e.days}</Td><Td strong>{fmtTop(e.heaviest)}</Td><Td>{fmtTop(e.first)}</Td><Td>{fmtTop(e.last)}</Td>
              <Td>{e.first && e.last ? <Delta value={e.last.loadG - e.first.loadG} format={(v) => `${v > 0 ? '+' : ''}${fmtLoadKg(v)} kg`} /> : '–'}</Td>
              <Td>{e.measured ? `${e.inTarget}/${e.measured}` : '–'}</Td><Td>{e.measured ? (e.tooHeavy ? <span className="font-medium text-warning">{e.tooHeavy}</span> : 0) : '–'}</Td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 pt-2 text-xs text-fg-3">Im Ziel / zu schwer: Arbeitssätze mit gemessener Geschwindigkeit, verglichen mit dem Plan. Ein Gewicht allein sagt wenig, achte auch auf Wiederholungen und Geschwindigkeit.</p>
    </div>
  )
}

function WeekChart({ title, weeks, value, fmt }: { title: string; weeks: BlockWeek[]; value: (w: BlockWeek) => number; fmt: (v: number) => string }) {
  const data = weeks.map((w) => ({ ...w, v: value(w) }))
  const hasDeload = weeks.some((w) => w.deload)
  return (
    <Card>
      <CardHeader title={title} subtitle={hasDeload ? 'Helle Balken: Deload-Woche' : undefined} />
      <CardBody>
        {data.every((d) => d.v === 0) ? <p className="text-sm text-fg-2">Noch nichts erfasst.</p> : (
          <div className="h-48">
            <ResponsiveContainer>
              <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} />
                <YAxis {...axisProps} width={48} />
                <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active, payload }) => {
                  const d = payload?.[0]?.payload as (typeof data)[number] | undefined
                  return d ? <ChartTooltip active={active} title={`${d.label}${d.deload ? ' · Deload' : ''}`} rows={[{ color: 'var(--series-1)', label: title, value: fmt(d.v) }, { label: 'Trainingstage', value: d.days }]} /> : null
                }} />
                <Bar dataKey="v" radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                  {data.map((d) => <Cell key={d.weekStart} fill="var(--series-1)" fillOpacity={d.deload ? 0.45 : 1} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardBody>
    </Card>
  )
}

function Comparison({ title, first, reports }: { title: string; first: string; reports: BlockReport[] }) {
  const { exercises, settings } = useAppData()
  const ids = [...new Set(reports.flatMap((r) => r.exercises.map((e) => e.exerciseId)))]
  const weights = [...new Set(reports.flatMap((r) => [...r.groups.filter((g) => g.summary.best !== null).map((g) => g.key.shotWeightG), ...r.competitions.map((c) => c.shotWeightG)]))].sort((a, b) => a - b)
  // the sprint that most of the compared periods have in common
  const sprints = reports.flatMap((r) => r.sprints)
  const shared = (k: string) => sprints.filter((x) => x.key === k).length
  const sprintKey = [...new Set(sprints.map((x) => x.key))].sort((a, b) => shared(b) - shared(a))[0]
  const [ex, setEx] = useState('')
  const [w, setW] = useState(settings.competitionShotWeightG)
  const exId = ids.includes(ex) ? ex : ids[0]
  const weight = weights.includes(w) ? w : weights[0]
  return (
    <Card>
      <CardHeader title={title} subtitle={`Durchschnitte pro Woche zählen nur Wochen mit Training${sprints.length ? ` · Top-Speed über ${fmtSprint(sprints.find((x) => x.key === sprintKey)!)}` : ''}`} />
      <div className="flex flex-wrap gap-3 px-5 pb-3">
        {exId && <Field label="Übung" className="min-w-[180px]">{(id) => <Select id={id} value={exId} onChange={(e) => setEx(e.target.value)}>{ids.map((i) => <option key={i} value={i}>{exerciseName(exercises, i)}</option>)}</Select>}</Field>}
        {weight && <Field label="Kugel">{(id) => <Select id={id} value={weight} onChange={(e) => setW(Number(e.target.value))}>{weights.map((g) => <option key={g} value={g}>{fmtKg(g)}</option>)}</Select>}</Field>}
      </div>
      <div className="overflow-x-auto px-2 pb-3">
        <table className="num w-full min-w-[66rem] text-sm">
          <thead className="text-xs text-fg-3">
            <tr><Th left>{first}</Th><Th>Stoßtage</Th><Th>Krafttage</Th><Th>Stöße/Wo.</Th><Th>Volumen/Wo.</Th><Th>sRPE/Wo.</Th><Th>{weight ? `Training ${fmtKg(weight)}` : 'Trainingsbester'}</Th><Th>{weight ? `Wettkampf ${fmtKg(weight)}` : 'Wettkampf'}</Th><Th>Top-Speed</Th><Th>{exId ? exerciseName(exercises, exId) : 'Übung'}</Th><Th>Im Ziel</Th></tr>
          </thead>
          <tbody>
            {reports.map((r) => {
              const e = r.exercises.find((x) => x.exerciseId === exId)
              const comp = Math.max(0, ...r.competitions.filter((c) => c.shotWeightG === weight).map((c) => c.best ?? 0))
              const sprint = r.sprints.find((x) => x.key === sprintKey)
              const best = Math.max(0, ...r.groups.filter((g) => g.key.shotWeightG === weight).map((g) => g.summary.best ?? 0))
              return (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-3 py-2"><div className="font-medium">{r.name}</div><div className="text-xs text-fg-2">{kwRange(r.startDate, r.endDate)}{r.state === 'current' && ' · läuft'}</div></td>
                  <Td>{ratio(r.throwing)}</Td><Td>{ratio(r.strength)}</Td><Td>{fmtNum(perWeek(r, (x) => x.throws))}</Td><Td>{fmtNum((perWeek(r, (x) => x.volumeKg) ?? 0) / 1000, 1)} t</Td><Td>{r.load === null ? '–' : fmtNum(perWeek(r, (x) => x.load))}</Td>
                  <Td strong>{best ? `${fmtM(best)} m` : '–'}</Td><Td strong>{comp ? `${fmtM(comp)} m` : '–'}</Td><Td>{fmtSpeed(sprint?.topSpeed ?? null)}</Td><Td strong>{fmtTop(e?.heaviest ?? null)}</Td><Td>{e?.measured ? `${e.inTarget}/${e.measured}` : '–'}</Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
