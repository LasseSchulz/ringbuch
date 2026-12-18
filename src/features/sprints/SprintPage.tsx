import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Pencil, Plus, Timer } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { sprintHistory, sprintSeries, type SprintDay } from '@/analytics/sprints'
import { axisProps, ChartTooltip, gridProps, Legend } from '@/components/charts/chartTheme'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ChipSelect } from '@/components/ui/Chips'
import { Badge, EmptyState, KpiCard, PageHeader } from '@/components/ui/misc'
import { useAppData } from '@/hooks/useAppData'
import type { SprintSession } from '@/types/entities'
import { fmtDate, fmtDateShort, fmtWeekday } from '@/utils/dates'
import { fmtMps, fmtNum, fmtPct } from '@/utils/units'
import { fmtSec, fmtSprint } from './format'
import { SprintDialog } from './SprintDialog'
import { SprintRuns } from './SprintRuns'

const signed = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : '±'}${fmtSec(Math.abs(ms))}`

export function SprintPage() {
  const { sprintSessions, today, trainer } = useAppData()
  const [params, setParams] = useSearchParams()
  const day = params.get('tag')
  const onDay = day ? sprintSessions.find((s) => s.localDate === day) : undefined
  const [edit, setEdit] = useState<SprintSession | 'new' | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  // coming from the daily plan: open the form right away, unless the day is already recorded
  const open = edit ?? (day && !onDay && !trainer && /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today ? 'new' : null)
  const close = () => {
    setEdit(null)
    if (day) setParams({}, { replace: true })
  }

  const series = useMemo(() => sprintSeries(sprintSessions), [sprintSessions])
  const cur = series.find((s) => s.key === picked) ?? series[0]
  const history = useMemo(() => (cur ? sprintHistory(sprintSessions, cur.key) : []), [sprintSessions, cur])
  const last = history.at(-1)
  const before = history.at(-2)
  const best = history.length ? history.reduce((a, b) => (b.best < a.best ? b : a)) : null
  const list = [...sprintSessions].sort((a, b) => b.localDate.localeCompare(a.localDate) || b.createdAt.localeCompare(a.createdAt))

  return (
    <div className="space-y-5">
      <PageHeader title="Sprints" subtitle="Läufe am 1080 mit Widerstand" actions={trainer ? undefined : <Button variant="primary" onClick={() => setEdit('new')}><Plus size={16} /> Sprints eintragen</Button>} />

      {!cur || !last || !best ? (
        <Card><EmptyState icon={Timer} title="Noch keine Sprints" text={trainer ? undefined : 'Lade ein Bild der 1080-Auswertung hoch oder tippe deine Zeiten ein.'} /></Card>
      ) : (
        <>
          {series.length > 1 && <ChipSelect ariaLabel="Strecke und Widerstand" options={series.map((s) => ({ value: s.key, label: fmtSprint(s) }))} value={cur.key} onChange={setPicked} />}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiCard tone="accent" label={`Letzter Tag · ${fmtDate(last.localDate)}`} value={fmtSec(last.best)} unit="s" sub={`Ø ${fmtSec(last.mean)} s · ${last.runs.length} Läufe`} />
            <KpiCard label="Ø zum Mal davor" value={before ? signed(last.mean - before.mean) : '–'} unit={before ? 's' : undefined} sub={before ? `${last.mean < before.mean ? 'schneller als' : last.mean > before.mean ? 'langsamer als' : 'gleich wie'} am ${fmtDate(before.localDate)}` : 'erster Tag'} />
            <KpiCard label="Bestzeit" value={fmtSec(best.best)} unit="s" sub={`${fmtSprint(cur)} · ${fmtDate(best.localDate)}`} />
            <KpiCard label="Ø über Bestzeit des Tages" value={last.dropPct === null ? '–' : fmtNum(last.dropPct, 1)} unit={last.dropPct === null ? undefined : '%'} sub={last.dropPct === null ? 'ab 3 Läufen' : 'klein = gleichmäßige Läufe'} title="Wie viel langsamer der Durchschnitt aller Läufe ist als der schnellste Lauf des Tages" />
          </div>
          <Card>
            <CardHeader title="Zeiten im Verlauf" subtitle={`${fmtSprint(cur)} · niedriger ist schneller`} />
            <CardBody><Chart history={history} /></CardBody>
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

function Chart({ history }: { history: SprintDay[] }) {
  return (
    <>
      <div className="h-60">
        <ResponsiveContainer>
          <LineChart data={history.map((h) => ({ ...h, label: fmtDateShort(h.localDate) }))} margin={{ top: 12, right: 12, left: -4, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} minTickGap={16} />
            <YAxis {...axisProps} width={48} domain={[(min: number) => Math.floor(min / 100) * 100, (max: number) => Math.ceil(max / 100) * 100]} tickFormatter={(v: number) => fmtSec(v)} />
            <Tooltip
              content={({ active, payload }) => {
                const d = payload?.[0]?.payload as SprintDay | undefined
                return d ? <ChartTooltip active={active} title={fmtDate(d.localDate)} rows={[{ color: 'var(--series-1)', label: 'Beste Zeit', value: `${fmtSec(d.best)} s` }, { color: 'var(--series-2)', label: 'Ø aller Läufe', value: `${fmtSec(d.mean)} s` }, { label: 'Top-Speed', value: d.topSpeed === null ? '–' : `${fmtMps(d.topSpeed)} m/s` }, { label: 'Ø über Bestzeit', value: fmtPct(d.dropPct, 1) }]} /> : null
              }}
            />
            <Line dataKey="mean" stroke="var(--series-2)" strokeWidth={2} dot={{ r: 3, fill: 'var(--series-2)' }} isAnimationActive={false} />
            <Line dataKey="best" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--series-1)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legend items={[{ color: 'var(--series-1)', label: 'Beste Zeit' }, { color: 'var(--series-2)', label: 'Ø aller Läufe' }]} />
    </>
  )
}
