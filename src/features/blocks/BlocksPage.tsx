import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarRange } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { perWeek, type Attendance, type BlockExercise, type BlockReport, type BlockWeek, type TopSet } from '@/analytics/blocks'
import { METRIC_UNIT } from '@/analytics/jumps'
import { axisProps, ChartTooltip, gridProps } from '@/components/charts/chartTheme'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ChipSelect } from '@/components/ui/Chips'
import { Field, Select } from '@/components/ui/Form'
import { Badge, Delta, EmptyState, KpiCard, PageHeader } from '@/components/ui/misc'
import { exerciseName, kwRange } from '@/features/plan/format'
import { fmtSec, fmtSpeed, fmtSprint } from '@/features/sprints/format'
import { techLabel } from '@/features/throwing/helpers'
import { useAppData } from '@/hooks/useAppData'
import { useBlockReports } from './useBlockReports'
import type { JumpMetric } from '@/types/entities'
import { fmtDate } from '@/utils/dates'
import { fmtKg, fmtLoadKg, fmtM, fmtMps, fmtNum } from '@/utils/units'

const ratio = (a: Attendance) => (a.planned ? `${a.done}/${a.planned}` : '–')
const fmtTop = (t: TopSet | null) => (t ? `${fmtLoadKg(t.loadG)} kg × ${t.reps}${t.velocity !== null ? ` @ ${fmtMps(t.velocity)}` : ''}` : '–')
const fmtJump = (v: number, m: string) => `${fmtNum(v, m === 'rsi' ? 2 : 1)} ${METRIC_UNIT[m as JumpMetric]}`.trim()

export function BlocksPage() {
  const [params, setParams] = useSearchParams()
  const reports = useBlockReports()
  const started = reports.filter((r) => r.state !== 'future')
  const id = params.get('block')
  const cur = reports.find((r) => r.plan.id === id) ?? reports.filter((r) => r.state === 'current').at(-1) ?? started[started.length - 1] ?? reports[0]
  if (!cur) {
    return (
      <div>
        <PageHeader title="Trainingsblöcke" />
        <Card><EmptyState icon={CalendarRange} title="Noch kein Trainingsblock" text="Jeder Trainingsplan ist ein Block. Importiere zuerst einen Plan." action={<Link to="/plan"><Button variant="primary" tabIndex={-1}>Zum Trainingsplan</Button></Link>} /></Card>
      </div>
    )
  }
  return (
    <div className="space-y-5">
      <PageHeader title="Trainingsblöcke" subtitle="Auswertung je Trainingsplan" />
      <ChipSelect ariaLabel="Trainingsblock" options={reports.map((r) => ({ value: r.plan.id, label: r.plan.name }))} value={cur.plan.id} onChange={(v) => setParams({ block: v }, { replace: true })} />
      <BlockDetail r={cur} />
      {started.length > 1 && <Comparison reports={started} />}
    </div>
  )
}

function BlockDetail({ r }: { r: BlockReport }) {
  const { settings } = useAppData()
  const p = r.plan
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-2">
        <span className="num">{fmtDate(p.startDate)} – {fmtDate(p.endDate)} · {kwRange(p.startDate, p.endDate)}</span>
        <Badge tone={r.state === 'current' ? 'accent' : 'neutral'}>{r.state === 'current' ? `Woche ${r.week} von ${r.weeks.length}` : r.state === 'past' ? 'abgeschlossen' : 'noch nicht begonnen'}</Badge>
        <Link to={`/plan/${p.id}`} className="text-accent">Plan und Notizen</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <KpiCard label="Stoßtage laut Plan" value={ratio(r.throwing)} sub={r.throwing.planned ? 'gemacht / geplant' : 'keine geplant'} />
        <KpiCard label="Krafttage laut Plan" value={ratio(r.strength)} sub={r.strength.planned ? 'gemacht / geplant' : 'keine geplant'} />
        <KpiCard label="Stöße" value={fmtNum(r.throwCount)} sub={`Ø ${fmtNum(perWeek(r, (w) => w.throws))} pro Woche`} />
        <KpiCard label="Kraftvolumen" value={fmtNum(r.volumeKg / 1000, 1)} unit="t" sub={`Ø ${fmtNum((perWeek(r, (w) => w.volumeKg) ?? 0) / 1000, 1)} t pro Woche`} title="Summe Gewicht × Wiederholungen" />
        <KpiCard label="Belastung" value={fmtNum(r.load)} unit={r.load !== null ? 'sRPE' : undefined} sub={r.loadMissing ? `${r.loadMissing} ohne RPE/Dauer` : 'RPE × Minuten'} />
        <KpiCard label="Wettkämpfe" value={r.competitions.length || '–'} sub={r.competitions.length ? `Bester: ${fmtM(Math.max(...r.competitions.map((c) => c.best ?? 0)) || null)} m` : 'keine im Block'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <WeekChart title="Stöße pro Woche" weeks={r.weeks} value={(w) => w.throws} fmt={(v) => `${fmtNum(v)} Stöße`} />
        <WeekChart title="Kraftvolumen pro Woche" weeks={r.weeks} value={(w) => w.volumeKg / 1000} fmt={(v) => `${fmtNum(v, 1)} t`} />
      </div>

      <Card>
        <CardHeader title="Kraft je Übung" subtitle="Schwerster Satz am ersten und letzten Trainingstag des Blocks, Deload-Wochen ausgenommen" />
        {r.exercises.length === 0 ? <p className="px-5 pb-5 text-sm text-fg-2">In diesem Block wurden keine Sätze erfasst.</p> : <ExerciseTable rows={r.exercises} />}
      </Card>

      <Card>
        <CardHeader title="Stoßtraining je Kugel und Technik" subtitle="Nur Training, ohne Wettkämpfe" />
        {r.groups.length === 0 ? <p className="px-5 pb-5 text-sm text-fg-2">In diesem Block wurden keine Stöße erfasst.</p> : (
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
          <CardHeader title="Sprints im Block" subtitle={`Höchstgeschwindigkeit je Strecke und Widerstand${r.sprint.planned ? ` · Sprinttage laut Plan ${ratio(r.sprint)}` : ''}`} />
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
          <CardHeader title="Sprungtests im Block" subtitle="Bestwert am ersten und letzten Testtag" />
          <ul className="num px-5 pb-4 text-sm">
            {r.jumps.map((j) => <li key={j.key} className="flex justify-between gap-3 py-1"><span>{j.label}</span><span className="text-fg-2">{j.days > 1 ? `${fmtJump(j.first, j.metric)} → ${fmtJump(j.last, j.metric)}` : `${fmtJump(j.last, j.metric)} (ein Test)`}</span></li>)}
          </ul>
        </Card>
      )}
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

function Comparison({ reports }: { reports: BlockReport[] }) {
  const { exercises, settings } = useAppData()
  const ids = [...new Set(reports.flatMap((r) => r.exercises.map((e) => e.exerciseId)))]
  const weights = [...new Set(reports.flatMap((r) => r.groups.filter((g) => g.summary.best !== null).map((g) => g.key.shotWeightG)))].sort((a, b) => a - b)
  const [ex, setEx] = useState('')
  const [w, setW] = useState(settings.competitionShotWeightG)
  const exId = ids.includes(ex) ? ex : ids[0]
  const weight = weights.includes(w) ? w : weights[0]
  return (
    <Card>
      <CardHeader title="Blöcke im Vergleich" subtitle="Durchschnitte pro Woche zählen nur Wochen mit Training" />
      <div className="flex flex-wrap gap-3 px-5 pb-3">
        {exId && <Field label="Übung" className="min-w-[180px]">{(id) => <Select id={id} value={exId} onChange={(e) => setEx(e.target.value)}>{ids.map((i) => <option key={i} value={i}>{exerciseName(exercises, i)}</option>)}</Select>}</Field>}
        {weight && <Field label="Kugel">{(id) => <Select id={id} value={weight} onChange={(e) => setW(Number(e.target.value))}>{weights.map((g) => <option key={g} value={g}>{fmtKg(g)}</option>)}</Select>}</Field>}
      </div>
      <div className="overflow-x-auto px-2 pb-3">
        <table className="num w-full min-w-[52rem] text-sm">
          <thead className="text-xs text-fg-3">
            <tr><Th left>Block</Th><Th>Stoßtage</Th><Th>Krafttage</Th><Th>Stöße/Wo.</Th><Th>Volumen/Wo.</Th><Th>sRPE/Wo.</Th><Th>{weight ? `Bester ${fmtKg(weight)}` : 'Bester Stoß'}</Th><Th>{exId ? exerciseName(exercises, exId) : 'Übung'}</Th><Th>Im Ziel</Th></tr>
          </thead>
          <tbody>
            {reports.map((r) => {
              const e = r.exercises.find((x) => x.exerciseId === exId)
              const best = Math.max(0, ...r.groups.filter((g) => g.key.shotWeightG === weight).map((g) => g.summary.best ?? 0))
              return (
                <tr key={r.plan.id} className="border-t border-line">
                  <td className="px-3 py-2"><div className="font-medium">{r.plan.name}</div><div className="text-xs text-fg-2">{kwRange(r.plan.startDate, r.plan.endDate)}{r.state === 'current' && ' · läuft'}</div></td>
                  <Td>{ratio(r.throwing)}</Td><Td>{ratio(r.strength)}</Td><Td>{fmtNum(perWeek(r, (x) => x.throws))}</Td><Td>{fmtNum((perWeek(r, (x) => x.volumeKg) ?? 0) / 1000, 1)} t</Td><Td>{r.load === null ? '–' : fmtNum(perWeek(r, (x) => x.load))}</Td>
                  <Td strong>{best ? `${fmtM(best)} m` : '–'}</Td><Td strong>{fmtTop(e?.heaviest ?? null)}</Td><Td>{e?.measured ? `${e.inTarget}/${e.measured}` : '–'}</Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
