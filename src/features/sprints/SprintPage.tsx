import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Pencil, Plus, Timer } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { sprintHistory, sprintSeries, type SprintDay } from '@/analytics/sprints'
import { axisProps, ChartTooltip, gridProps, Legend } from '@/components/charts/chartTheme'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ChipSelect, Segmented } from '@/components/ui/Chips'
import { Badge, EmptyState, KpiCard, PageHeader } from '@/components/ui/misc'
import { useAppData } from '@/hooks/useAppData'
import type { SprintSession } from '@/types/entities'
import { fmtDate, fmtDateShort, fmtWeekday } from '@/utils/dates'
import { fmtNum } from '@/utils/units'
import { fmtSec, fmtSpeed, fmtSprint } from './format'
import { SprintDialog } from './SprintDialog'
import { SprintRuns } from './SprintRuns'

type Metric = 'speed' | 'time'
/** Both metrics as plain numbers (m/s or s). */
const METRIC: Record<Metric, { label: string; unit: string; best: (d: SprintDay) => number | null; mean: (d: SprintDay) => number | null; better: (a: number, b: number) => boolean }> = {
  speed: { label: 'Top-Speed', unit: 'm/s', best: (d) => d.topSpeed, mean: (d) => d.meanSpeed, better: (a, b) => a > b },
  time: { label: 'Zeit', unit: 's', best: (d) => d.best / 1000, mean: (d) => d.mean / 1000, better: (a, b) => a < b },
}
const signed = (v: number) => {
  const r = Math.round(v * 100) / 100
  return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${fmtNum(Math.abs(r), 2)}`
}

export function SprintPage() {
  const { sprintSessions, today, trainer } = useAppData()
  const [params, setParams] = useSearchParams()
  const day = params.get('tag')
  const onDay = day ? sprintSessions.find((s) => s.localDate === day) : undefined
  const [edit, setEdit] = useState<SprintSession | 'new' | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [wanted, setMetric] = useState<Metric>('speed')
  // coming from the daily plan: open the form right away, unless the day is already recorded
  const open = edit ?? (day && !onDay && !trainer && /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today ? 'new' : null)
  const close = () => {
    setEdit(null)
    if (day) setParams({}, { replace: true })
  }

  const series = useMemo(() => sprintSeries(sprintSessions), [sprintSessions])
  const cur = series.find((s) => s.key === picked) ?? series[0]
  const days = useMemo(() => (cur ? sprintHistory(sprintSessions, cur.key) : []), [sprintSessions, cur])
  const hasSpeed = days.some((d) => d.topSpeed !== null)
  const metric: Metric = hasSpeed ? wanted : 'time'
  const m = METRIC[metric]
  const history = useMemo(() => days.flatMap((d) => {
    const best = METRIC[metric].best(d)
    return best === null ? [] : [{ day: d, best, mean: METRIC[metric].mean(d) ?? best }]
  }), [days, metric])
  const last = history.at(-1)
  const before = history.at(-2)
  const record = history.length ? history.reduce((a, b) => (m.better(b.best, a.best) ? b : a)) : null
  const list = [...sprintSessions].sort((a, b) => b.localDate.localeCompare(a.localDate) || b.createdAt.localeCompare(a.createdAt))

  return (
    <div className="space-y-5">
      <PageHeader title="Sprints" subtitle="Läufe am 1080 mit Widerstand" actions={trainer ? undefined : <Button variant="primary" onClick={() => setEdit('new')}><Plus size={16} /> Sprints eintragen</Button>} />

      {!cur || !last || !record ? (
        <Card><EmptyState icon={Timer} title="Noch keine Sprints" text={trainer ? undefined : 'Lade ein Bild der 1080-Auswertung hoch oder tippe deine Zeiten ein.'} /></Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            {series.length > 1 && <ChipSelect ariaLabel="Strecke und Widerstand" options={series.map((s) => ({ value: s.key, label: fmtSprint(s) }))} value={cur.key} onChange={setPicked} />}
            {hasSpeed && <Segmented size="sm" ariaLabel="Kennzahl" options={(['speed', 'time'] as const).map((k) => ({ value: k, label: METRIC[k].label }))} value={metric} onChange={setMetric} />}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiCard tone="accent" label={`${m.label} · ${fmtDate(last.day.localDate)}`} value={fmtNum(last.best, 2)} unit={m.unit} sub={`Ø ${fmtNum(last.mean, 2)} ${m.unit} · ${last.day.runs.length} Läufe`} />
            <KpiCard label="Zum Mal davor" value={before ? signed(last.best - before.best) : '–'} unit={before ? m.unit : undefined} sub={before ? `${last.best === before.best ? 'gleich wie' : m.better(last.best, before.best) ? 'schneller als' : 'langsamer als'} am ${fmtDate(before.day.localDate)}` : 'erster Tag'} />
            <KpiCard label={metric === 'speed' ? 'Höchster Top-Speed' : 'Bestzeit'} value={fmtNum(record.best, 2)} unit={m.unit} sub={`${fmtSprint(cur)} · ${fmtDate(record.day.localDate)}`} />
            {metric === 'speed'
              ? <KpiCard label={`Beste Zeit · ${fmtDate(last.day.localDate)}`} value={fmtSec(last.day.best)} unit="s" sub={`Ø ${fmtSec(last.day.mean)} s`} />
              : <KpiCard label="Ø über Bestzeit des Tages" value={fmtNum(last.day.dropPct, 1)} unit={last.day.dropPct === null ? undefined : '%'} sub={last.day.dropPct === null ? 'ab 3 Läufen' : 'klein = gleichmäßige Läufe'} title="Wie viel langsamer der Durchschnitt aller Läufe ist als der schnellste Lauf des Tages" />}
          </div>
          <Card>
            <CardHeader title={metric === 'speed' ? 'Höchstgeschwindigkeit im Verlauf' : 'Zeiten im Verlauf'} subtitle={`${fmtSprint(cur)} · ${metric === 'speed' ? 'höher' : 'niedriger'} ist schneller`} />
            <CardBody><Chart history={history} metric={metric} /></CardBody>
          </Card>
        </>
      )}

      {list.length > 0 && (
        <Card>
          <CardHeader title="Alle Sprinttage" />
          <ul>
            {list.map((s) => (
              <li key={s.id} className="flex items-start gap-3 border-t border-line px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="num mb-1 flex items-center gap-2 text-sm font-semibold">{fmtWeekday(s.localDate)}, {fmtDate(s.localDate)} {s.source === 'photo' && <Badge>aus Bild</Badge>}</div>
                  <SprintRuns session={s} />
                </div>
                {!trainer && <Button variant="ghost" size="icon" aria-label={`Sprints vom ${fmtDate(s.localDate)} bearbeiten`} onClick={() => setEdit(s)}><Pencil size={16} /></Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {open && <SprintDialog session={open === 'new' ? null : open} date={day ?? today} onClose={close} />}
    </div>
  )
}

function Chart({ history, metric }: { history: { day: SprintDay; best: number; mean: number }[]; metric: Metric }) {
  const bestLabel = metric === 'speed' ? 'Schnellster Lauf' : 'Beste Zeit'
  return (
    <>
      <div className="h-60">
        <ResponsiveContainer>
          <LineChart data={history.map((h) => ({ ...h, label: fmtDateShort(h.day.localDate) }))} margin={{ top: 12, right: 12, left: -4, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} minTickGap={16} />
            <YAxis {...axisProps} width={48} domain={[(min: number) => Math.floor(min * 10) / 10, (max: number) => Math.ceil(max * 10) / 10]} tickFormatter={(v: number) => fmtNum(v, 2)} />
            <Tooltip
              content={({ active, payload }) => {
                const d = (payload?.[0]?.payload as (typeof history)[number] | undefined)?.day
                return d ? <ChartTooltip active={active} title={fmtDate(d.localDate)} rows={[{ label: 'Top-Speed', value: fmtSpeed(d.topSpeed) }, { label: 'Ø Top-Speed', value: fmtSpeed(d.meanSpeed) }, { label: 'Beste Zeit', value: `${fmtSec(d.best)} s` }, { label: 'Ø Zeit', value: `${fmtSec(d.mean)} s` }]} /> : null
              }}
            />
            <Line dataKey="mean" stroke="var(--series-2)" strokeWidth={2} dot={{ r: 3, fill: 'var(--series-2)' }} isAnimationActive={false} />
            <Line dataKey="best" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--series-1)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legend items={[{ color: 'var(--series-1)', label: bestLabel }, { color: 'var(--series-2)', label: 'Ø aller Läufe' }]} />
    </>
  )
}
