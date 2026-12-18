import { useState } from 'react'
import { HeartPulse, Lock, Pencil, Plus } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHECK_KEYS, checkScore, recoveryTrend } from '@/analytics/recovery'
import { axisProps, ChartTooltip, gridProps } from '@/components/charts/chartTheme'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Segmented } from '@/components/ui/Chips'
import { EmptyState, KpiCard, PageHeader } from '@/components/ui/misc'
import { SETUP_URL } from '@/features/sync/TrainerCard'
import { useSync } from '@/features/sync/useSync'
import { useAppData } from '@/hooks/useAppData'
import { addDays, fmtDate, fmtDateShort, fmtWeekday } from '@/utils/dates'
import { CheckInDialog } from './CheckInDialog'
import { HealthGuide } from './HealthGuide'
import { CHECK_LABEL, fmtScore, fmtSleep } from './labels'

const diff = (now: number | null, before: number | null, fmt: (v: number) => string) => (now === null || before === null ? null : `${now - before >= 0 ? '+' : '−'}${fmt(Math.abs(now - before))} zu sonst`)

export function RecoveryPage() {
  const { checkIns, today } = useAppData()
  const sync = useSync()
  const [edit, setEdit] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const [guide, setGuide] = useState(false)
  const [days, setDays] = useState<'28' | '90'>('28')
  const { week, usual } = recoveryTrend(checkIns, today)
  const last = checkIns.filter((c) => c.sleepMin !== null).at(-1)
  const n = Number(days)
  const byDate = new Map(checkIns.map((c) => [c.localDate, c]))
  const data = Array.from({ length: n }, (_, i) => {
    const d = addDays(today, i - n + 1)
    const c = byDate.get(d)
    return { date: d, label: fmtDateShort(d), hours: c?.sleepMin != null ? c.sleepMin / 60 : null, score: c ? checkScore(c) : null, c }
  })
  return (
    <div className="space-y-5">
      <PageHeader title="Erholung" subtitle="Schlaf und täglicher Kurz-Check" actions={<><Button onClick={() => setGuide(true)}>Apple Watch</Button><Button variant="primary" onClick={() => setEdit(today)}><Plus size={16} /> Kurz-Check</Button></>} />
      <p className="flex items-start gap-2 text-xs text-fg-2"><Lock size={14} className="mt-0.5 shrink-0" aria-hidden /> Nur du siehst diese Seite, dein Trainer nicht. Die Werte sind ein Tagebuch und keine medizinische Bewertung.</p>
      {sync.signedIn && sync.privateHeld && (
        <p className="rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-sm">Diese Einträge bleiben vorerst nur auf diesem Gerät. Damit sie abgeglichen werden und dein Trainer sie trotzdem nicht sieht, führe <a href={SETUP_URL} target="_blank" rel="noopener noreferrer" className="text-accent">diese Datei</a> einmal in Supabase im SQL Editor aus.</p>
      )}
      {checkIns.length === 0 ? (
        <Card><EmptyState icon={HeartPulse} title="Noch kein Kurz-Check" text="Jeden Morgen ein paar Antworten, das dauert unter 30 Sekunden." action={<Button onClick={() => setGuide(true)}>Schlaf von der Apple Watch</Button>} /></Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <KpiCard tone="accent" label={last ? `Schlaf · ${fmtDate(last.localDate)}` : 'Schlaf'} value={fmtSleep(last?.sleepMin ?? null)} unit={last ? 'h' : undefined} sub={last?.sleepFrom ? `${last.sleepFrom}–${last.sleepTo} Uhr` : undefined} />
            <KpiCard label="Ø Schlaf, 7 Tage" value={fmtSleep(week.sleepMin)} unit={week.sleepMin !== null ? 'h' : undefined} sub={diff(week.sleepMin, usual.sleepMin, (v) => `${fmtSleep(v)} h`) ?? `${week.sleepDays} Nächte`} title="Verglichen mit den 28 Tagen davor, ab 7 erfassten Nächten" />
            <KpiCard label="Ø Kurz-Check, 7 Tage" value={fmtScore(week.score)} unit={week.score !== null ? 'von 5' : undefined} sub={diff(week.score, usual.score, (v) => fmtScore(v)) ?? `${week.scoreDays} Tage`} title="Durchschnitt deiner Antworten, 5 = am besten" />
          </div>
          <Segmented size="sm" ariaLabel="Zeitraum" options={[{ value: '28', label: '4 Wochen' }, { value: '90', label: '3 Monate' }]} value={days} onChange={setDays} />
          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Schlafdauer" subtitle={usual.sleepMin !== null ? `Stunden pro Nacht · Linie: dein Durchschnitt davor (${fmtSleep(usual.sleepMin)} h)` : 'Stunden pro Nacht'} />
              <CardBody>
                <div className="h-56">
                  <ResponsiveContainer>
                    <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="label" {...axisProps} minTickGap={20} />
                      <YAxis {...axisProps} width={44} domain={[0, (m: number) => Math.max(10, Math.ceil(m))]} allowDecimals={false} />
                      <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active, payload }) => {
                        const d = payload?.[0]?.payload as (typeof data)[number] | undefined
                        return d?.c ? <ChartTooltip active={active} title={fmtDate(d.date)} rows={[{ color: 'var(--series-1)', label: 'Schlaf', value: `${fmtSleep(d.c.sleepMin)} h` }, { label: 'Tief', value: fmtSleep(d.c.deepMin) }, { label: 'REM', value: fmtSleep(d.c.remMin) }]} /> : null
                      }} />
                      {usual.sleepMin !== null && <ReferenceLine y={usual.sleepMin / 60} stroke="var(--text-3)" strokeWidth={1.5} />}
                      <Bar dataKey="hours" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Kurz-Check" subtitle="Durchschnitt der Antworten, 5 = am besten" />
              <CardBody>
                <div className="h-56">
                  <ResponsiveContainer>
                    <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="label" {...axisProps} minTickGap={20} />
                      <YAxis {...axisProps} width={44} domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} />
                      <Tooltip content={({ active, payload }) => {
                        const c = (payload?.[0]?.payload as (typeof data)[number] | undefined)?.c
                        return c ? <ChartTooltip active={active} title={fmtDate(c.localDate)} rows={CHECK_KEYS.map((k) => ({ label: CHECK_LABEL[k].title, value: c[k] ?? '–' }))} /> : null
                      }} />
                      <Line dataKey="score" stroke="var(--series-1)" strokeWidth={2} connectNulls dot={{ r: 3, fill: 'var(--series-1)' }} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </CardBody>
            </Card>
          </div>
          <Card>
            <CardHeader title="Alle Einträge" />
            <ul>
              {[...checkIns].reverse().slice(0, all ? undefined : 10).map((c) => (
                <li key={c.id} className="flex items-center gap-3 border-t border-line px-4 py-2.5 text-sm sm:px-5">
                  <div className="num min-w-0 flex-1">
                    <span className="font-medium">{fmtWeekday(c.localDate)}, {fmtDate(c.localDate)}</span>
                    <span className="text-fg-2"> · Schlaf {fmtSleep(c.sleepMin)} h{checkScore(c) !== null && ` · Check ${fmtScore(checkScore(c))}`}</span>
                    {c.notes && <p className="whitespace-pre-line text-fg-2">{c.notes}</p>}
                  </div>
                  <Button variant="ghost" size="icon" aria-label={`Kurz-Check vom ${fmtDate(c.localDate)} bearbeiten`} onClick={() => setEdit(c.localDate)}><Pencil size={16} /></Button>
                </li>
              ))}
            </ul>
            {!all && checkIns.length > 10 && <div className="border-t border-line px-5 py-3"><Button size="sm" onClick={() => setAll(true)}>Alle {checkIns.length} anzeigen</Button></div>}
          </Card>
        </>
      )}
      {edit && <CheckInDialog date={edit} onClose={() => setEdit(null)} />}
      {guide && <HealthGuide onClose={() => setGuide(false)} />}
    </div>
  )
}
