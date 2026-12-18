import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CalendarClock, HardDriveDownload, History, LineChart as LineIcon, Play, Plus, Target } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { useAppData } from '@/hooks/useAppData'
import { TodayPlan } from '@/features/plan/TodayPlan'
import { NextCompetition } from '@/features/competitions/CompetitionsPage'
import { CheckInCard } from '@/features/recovery/CheckInCard'
import { TrainerHome } from '@/features/coach/TrainerHome'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Input, Select } from '@/components/ui/Form'
import { Delta, EmptyState, KpiCard } from '@/components/ui/misc'
import { axisProps, ChartTooltip, gridProps, Legend } from '@/components/charts/chartTheme'
import { bests, bestsByWeight, compareWithPrevious, filterThrows, sessionSeries, validityRate, weeklyLoad, weeklyThrowVolume } from '@/analytics/throwing'
import { RANGE_LABELS, resolveRange, weekStartsBetween, type DateRange, type RangePreset } from '@/analytics/ranges'
import { addDays, diffDays, fmtDate, fmtDateShort, startOfIsoWeek, toLocalDate } from '@/utils/dates'
import { fmtDeltaCm, fmtKg, fmtM, fmtNum, fmtPct } from '@/utils/units'
import { activeOptions, techLabel, typeLabel, weightColor } from '@/features/throwing/helpers'
import { cn } from '@/utils/cn'

const PRESETS: RangePreset[] = ['7d', '30d', '90d', '6m', 'season', '1y', 'all', 'custom']

export function Dashboard() {
  const { settings, throws, sessions, season, today, activeSession, athlete, strengthSessions, activeStrengthSession, trainer } = useAppData()
  // Load (sRPE) counts throwing and weight-room sessions.
  const allSessions = useMemo(() => [...sessions, ...strengthSessions], [sessions, strengthSessions])
  const [preset, setPreset] = useState<RangePreset>(() => (localStorage.getItem('ringbuch.dashRange') as RangePreset) || '90d')
  const [custom, setCustom] = useState<DateRange>({ from: addDays(today, -60), to: today })
  const [weight, setWeight] = useState(settings.competitionShotWeightG)
  const [tech, setTech] = useState<string>('')
  const setPreset2 = (p: RangePreset) => {
    localStorage.setItem('ringbuch.dashRange', p)
    setPreset(p)
  }

  const range = resolveRange(preset, today, season, custom)
  const seasonRange = season ? { from: season.startDate, to: season.endDate } : null
  const technique = tech || null

  const b = useMemo(() => bests(throws, weight, seasonRange, technique), [throws, weight, seasonRange?.from, seasonRange?.to, technique])
  const inRange = useMemo(() => filterThrows(throws, { from: range.from, to: range.to }), [throws, range.from, range.to])
  const focus = useMemo(() => filterThrows(inRange, { shotWeightG: weight, technique }), [inRange, weight, technique])
  const series = useMemo(() => sessionSeries(focus, sessions), [focus, sessions])

  // latest session with throws in the focus group, compared with the previous comparable session
  const latest = useMemo(() => {
    const allFocus = filterThrows(throws, { shotWeightG: weight, technique })
    const s = sessionSeries(allFocus, sessions).filter((p) => p.best !== null)
    const last = s[s.length - 1]
    if (!last) return null
    const lastThrows = allFocus.filter((t) => t.sessionId === last.sessionId)
    const techUsed = technique ?? mostCommon(lastThrows.map((t) => t.technique))
    return { point: last, cmp: compareWithPrevious(last.sessionId, { shotWeightG: weight, technique: techUsed }, throws, sessions), technique: techUsed }
  }, [throws, sessions, weight, technique])

  const weekStart = startOfIsoWeek(today)
  const thisWeekThrows = throws.filter((t) => t.localDate >= weekStart && t.status !== 'skipped').length
  const lastWeekThrows = throws.filter((t) => t.localDate >= addDays(weekStart, -7) && t.localDate < weekStart && t.status !== 'skipped').length
  const loadWeeks = weeklyLoad(allSessions, [addDays(weekStart, -7), weekStart])
  const volFrom = range.from ?? (throws.length ? throws.reduce((m, t) => (t.localDate < m ? t.localDate : m), today) : today)
  const volWeeks = weekStartsBetween(maxDate(volFrom, addDays(today, -7 * 25)), range.to ?? today)
  const volume = useMemo(() => weeklyThrowVolume(inRange, volWeeks), [inRange, volWeeks.join()])
  const loads = useMemo(() => weeklyLoad(allSessions.filter((s) => (!range.from || s.localDate >= range.from) && (!range.to || s.localDate <= range.to)), volWeeks), [allSessions, volWeeks.join(), range.from, range.to])
  const byWeight = useMemo(() => bestsByWeight(filterThrows(inRange, { technique, context: 'training' })), [inRange, technique])
  const weightsInRange = [...new Set(inRange.map((t) => t.shotWeightG))].sort((a, x) => a - x)

  const lastBackup = settings.lastBackupAt ? diffDays(today, toLocalDate(new Date(settings.lastBackupAt), settings.timeZone)) : null
  const backupDue = settings.backupReminderDays > 0 && (throws.length > 0 || strengthSessions.length > 0) && (lastBackup === null || lastBackup >= settings.backupReminderDays)
  const peakIn = season?.peakDate ? diffDays(season.peakDate, today) : null

  return (
    <div className="space-y-5">
      {trainer ? <><TrainerHome /><h2 className="pt-2 text-base font-semibold">Stoßleistung</h2></> : <>
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-fg-2">Hallo {athlete?.name.split(' ')[0]}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Performance Overview</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-2">
            {season ? <span>{season.name} · {fmtDate(season.startDate)} – {fmtDate(season.endDate)}</span> : <Link to="/einstellungen" className="text-accent">Saison anlegen</Link>}
            {peakIn !== null && peakIn >= 0 && (
              <span className="flex items-center gap-1 text-fg"><CalendarClock size={14} className="text-accent" /> Saisonhöhepunkt in <span className="num font-semibold">{peakIn}</span> Tagen</span>
            )}
          </p>
        </div>
        <Link to={activeSession ? `/live/${activeSession.id}` : '/eintragen'} className="hidden sm:block">
          <Button variant="primary" size="lg" tabIndex={-1}>{activeSession ? <><Play size={18} /> Einheit fortsetzen</> : <><Plus size={18} /> Einheit starten</>}</Button>
        </Link>
      </div>

      {activeSession && (
        <Link to={`/live/${activeSession.id}`} className="flex items-center gap-3 rounded-2xl border border-success/40 bg-success-soft px-4 py-3 text-sm">
          <History size={18} className="text-success" />
          <span className="flex-1"><span className="font-semibold">Laufende Einheit:</span> {typeLabel(settings, activeSession.type)} seit {fmtDateShort(activeSession.localDate)} – antippen zum Fortsetzen</span>
        </Link>
      )}
      {activeStrengthSession && (
        <Link to={`/kraft/live/${activeStrengthSession.id}`} className="flex items-center gap-3 rounded-2xl border border-success/40 bg-success-soft px-4 py-3 text-sm">
          <span className="h-2.5 w-2.5 rounded-full bg-success" aria-hidden />
          <span className="flex-1"><span className="font-semibold">Laufende Krafteinheit</span> seit {fmtDateShort(activeStrengthSession.localDate)} – antippen zum Fortsetzen</span>
        </Link>
      )}
      <CheckInCard />
      <NextCompetition />
      <TodayPlan />
      {backupDue && (
        <Link to="/daten" className="flex items-center gap-3 rounded-2xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm">
          <HardDriveDownload size={18} className="text-warning" />
          <span className="flex-1">{lastBackup === null ? 'Du hast noch kein Backup erstellt.' : `Letztes Backup vor ${lastBackup} Tagen.`} Jetzt sichern.</span>
        </Link>
      )}
      </>}

      {throws.length === 0 ? (
        <Card>
          <EmptyState icon={Target} title="Noch keine Stöße erfasst" text={trainer ? 'Hier erscheinen Bestleistungen, Verläufe und Trends.' : 'Sobald du deine erste Einheit einträgst, erscheinen hier Bestleistungen, Verläufe und Trends.'} action={trainer ? undefined : <Link to="/eintragen"><Button variant="primary" tabIndex={-1}><Plus size={16} /> Erste Einheit starten</Button></Link>} />
        </Card>
      ) : (
        <>
          {/* filters (one row above the charts) */}
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Kugelgewicht" value={weight} onChange={(e) => setWeight(Number(e.target.value))} className="w-auto">
              {settings.shotWeightsG.map((w) => <option key={w} value={w}>{fmtKg(w)}{w === settings.competitionShotWeightG ? ' (WK)' : ''}</option>)}
            </Select>
            <Select aria-label="Technik" value={tech} onChange={(e) => setTech(e.target.value)} className="w-auto">
              <option value="">Alle Techniken</option>
              {activeOptions(settings.techniques).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </Select>
            <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface-2 p-0.5" role="radiogroup" aria-label="Zeitraum">
              {PRESETS.map((p) => (
                <button key={p} role="radio" aria-checked={preset === p} onClick={() => setPreset2(p)} className={cn('h-8 rounded-md px-2.5 text-xs font-medium', preset === p ? 'bg-surface text-fg ring-1 ring-line' : 'text-fg-2 hover:text-fg')}>
                  {RANGE_LABELS[p]}
                </button>
              ))}
            </div>
            {preset === 'custom' && (
              <div className="flex items-center gap-2">
                <Input type="date" aria-label="Von" value={custom.from ?? ''} onChange={(e) => setCustom({ ...custom, from: e.target.value || null })} className="h-9 w-auto" />
                <span className="text-fg-3">–</span>
                <Input type="date" aria-label="Bis" value={custom.to ?? ''} onChange={(e) => setCustom({ ...custom, to: e.target.value || null })} className="h-9 w-auto" />
              </div>
            )}
            {preset === 'season' && !season && <span className="text-xs text-warning">Keine Saison angelegt – zeigt alles.</span>}
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
            <KpiCard tone="accent" label="Wettkampf-PB" value={fmtM(b.competitionPb?.distanceCm)} unit={b.competitionPb ? 'm' : undefined} sub={b.competitionPb ? `${fmtKg(weight)} · ${fmtDate(b.competitionPb.localDate)}` : `${fmtKg(weight)} · noch kein Wettkampf`} title="Offizielle Bestleistung: nur Einheiten vom Typ Wettkampf, alle Techniken" />
            <KpiCard label="Saisonbest (WK)" value={fmtM(b.competitionSb?.distanceCm)} unit={b.competitionSb ? 'm' : undefined} sub={season ? season.name : 'Keine Saison'} />
            <KpiCard label="Trainingsbest Saison" value={fmtM(b.trainingSeasonBest?.distanceCm)} unit={b.trainingSeasonBest ? 'm' : undefined} sub={b.trainingBest ? `Allzeit Training: ${fmtM(b.trainingBest.distanceCm)} m` : 'Keine Trainingsstöße'} />
            <KpiCard
              label="Letzte Einheit Top-3"
              value={latest ? fmtM(latest.point.top3 ?? latest.point.best) : '–'}
              unit={latest ? 'm' : undefined}
              sub={latest ? `${fmtDate(latest.point.localDate)}${latest.point.top3 === null ? ' · Bester (n<3)' : ''} · ${techLabel(settings, latest.technique)}` : 'Keine Daten'}
              footer={latest?.cmp ? <span className="text-fg-2">vs. vorher <Delta value={latest.cmp.delta} format={fmtDeltaCm} /></span> : <span className="text-fg-3">Kein Vergleich verfügbar</span>}
            />
            {!trainer && <>
            <KpiCard label="Stöße diese Woche" value={thisWeekThrows} sub={`Vorwoche: ${lastWeekThrows}`} />
            <KpiCard
              label="Belastung diese Woche"
              value={loadWeeks[1].load !== null ? fmtNum(loadWeeks[1].load) : '–'}
              unit={loadWeeks[1].load !== null ? 'sRPE' : undefined}
              sub={`Vorwoche: ${loadWeeks[0].load !== null ? fmtNum(loadWeeks[0].load) : '–'}`}
              footer={loadWeeks[1].missing > 0 ? <span className="flex items-center gap-1 text-warning"><AlertTriangle size={12} /> {loadWeeks[1].missing} Einheit(en) ohne RPE/Dauer</span> : undefined}
            />
            </>}
          </div>

          <ProgressChart series={series} weight={weight} techniqueLabel={technique ? techLabel(settings, technique) : 'alle Techniken'} validity={validityRate(focus)} competitionIds={new Set(sessions.filter((s) => s.type === 'competition').map((s) => s.id))} />

          <div className="grid gap-4 xl:grid-cols-2">
            <VolumeChart data={volume} weights={weightsInRange} />
            <LoadChart data={loads} />
          </div>
          <WeightCompareChart data={byWeight} competitionWeight={settings.competitionShotWeightG} />
        </>
      )}
    </div>
  )
}

function mostCommon(xs: string[]): string {
  const m = new Map<string, number>()
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}
const maxDate = (a: string, b: string) => (a > b ? a : b)

function ProgressChart({ series, weight, techniqueLabel, validity, competitionIds }: { series: ReturnType<typeof sessionSeries>; weight: number; techniqueLabel: string; validity: number | null; competitionIds: Set<string> }) {
  const data = series.map((p) => ({
    ...p,
    label: fmtDateShort(p.localDate),
    bestM: p.best !== null ? p.best / 100 : null,
    top3M: p.top3 !== null ? p.top3 / 100 : null,
    compM: competitionIds.has(p.sessionId) && p.best !== null ? p.best / 100 : null,
  }))
  const vals = data.flatMap((d) => [d.bestM, d.top3M]).filter((v): v is number => v !== null)
  return (
    <Card>
      <CardHeader title="Entwicklung der Stoßweiten" subtitle={`${fmtKg(weight)} · ${techniqueLabel} · ${series.length} Einheiten · Gültigkeitsquote ${fmtPct(validity)}`} action={<Legend items={[{ color: 'var(--series-1)', label: 'Bester Stoß', shape: 'line' }, { color: 'var(--series-2)', label: 'Top-3 Ø', shape: 'line' }, { color: 'var(--warning)', label: 'Wettkampf', shape: 'diamond' }]} />} />
      <CardBody>
        {vals.length === 0 ? (
          <EmptyState icon={LineIcon} title="Keine gültigen Stöße im Zeitraum" text="Wähle einen längeren Zeitraum oder ein anderes Kugelgewicht." />
        ) : (
          <div className="h-72">
            <ResponsiveContainer>
              <ComposedChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} minTickGap={24} />
                <YAxis {...axisProps} domain={[Math.floor(Math.min(...vals) * 2) / 2 - 0.25, Math.ceil(Math.max(...vals) * 2) / 2]} tickFormatter={(v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: 1 })} width={48} />
                <Tooltip
                  cursor={{ stroke: 'var(--border-strong)' }}
                  content={({ active, payload }) => {
                    const d = payload?.[0]?.payload as (typeof data)[number] | undefined
                    if (!d) return null
                    return (
                      <ChartTooltip
                        active={active}
                        title={`${fmtDate(d.localDate)}${competitionIds.has(d.sessionId) ? ' · Wettkampf' : ''}`}
                        rows={[
                          { color: 'var(--series-1)', label: 'Bester', value: `${fmtM(d.best)} m` },
                          { color: 'var(--series-2)', label: 'Top-3 Ø', value: d.top3 !== null ? `${fmtM(d.top3)} m` : 'n < 3' },
                          { label: 'Gültig', value: `${d.valid}/${d.executed}` },
                        ]}
                      />
                    )
                  }}
                />
                <Line type="monotone" dataKey="bestM" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: 'var(--series-1)' }} activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} connectNulls isAnimationActive={false} />
                <Line type="monotone" dataKey="top3M" stroke="var(--series-2)" strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} connectNulls isAnimationActive={false} />
                <Scatter dataKey="compM" fill="var(--warning)" shape="diamond" isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardBody>
    </Card>
  )
}

function VolumeChart({ data, weights }: { data: ReturnType<typeof weeklyThrowVolume>; weights: number[] }) {
  const { settings } = useAppData()
  const rows = data.map((w) => ({ label: w.label, total: w.total, ...Object.fromEntries(weights.map((g) => [`w${g}`, w.byWeight[g] ?? 0])) }))
  return (
    <Card>
      <CardHeader title="Stoßvolumen pro Woche" subtitle="Ausgeführte Versuche nach Kugelgewicht" action={<Legend items={weights.map((g) => ({ color: weightColor(settings, g), label: fmtKg(g), shape: 'square' as const }))} />} />
      <CardBody>
        <div className="h-60">
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} minTickGap={12} />
              <YAxis {...axisProps} allowDecimals={false} />
              <Tooltip
                cursor={{ fill: 'var(--surface-2)' }}
                content={({ active, payload }) => {
                  const d = payload?.[0]?.payload as (typeof rows)[number] | undefined
                  if (!d) return null
                  return <ChartTooltip active={active} title={`${d.label} · ${d.total} Versuche`} rows={weights.map((g) => ({ color: weightColor(settings, g), label: fmtKg(g), value: (d as Record<string, unknown>)[`w${g}`] as number }))} />
                }}
              />
              {weights.map((g, i) => (
                <Bar key={g} dataKey={`w${g}`} stackId="v" fill={weightColor(settings, g)} stroke="var(--surface)" strokeWidth={1} radius={i === weights.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={28} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardBody>
    </Card>
  )
}

function LoadChart({ data }: { data: ReturnType<typeof weeklyLoad> }) {
  const rows = data.map((w) => ({ ...w, value: w.load }))
  const missing = data.reduce((a, w) => a + w.missing, 0)
  return (
    <Card>
      <CardHeader title="Trainingsbelastung pro Woche" subtitle="Session-RPE (RPE × Minuten) aus Stoß- und Krafteinheiten" />
      <CardBody>
        <div className="h-60">
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} minTickGap={12} />
              <YAxis {...axisProps} allowDecimals={false} width={44} />
              <Tooltip
                cursor={{ fill: 'var(--surface-2)' }}
                content={({ active, payload }) => {
                  const d = payload?.[0]?.payload as (typeof rows)[number] | undefined
                  if (!d) return null
                  return <ChartTooltip active={active} title={d.label} rows={[{ color: 'var(--series-1)', label: 'Belastung', value: d.load !== null ? fmtNum(d.load) : 'keine Angaben' }, { label: 'Einheiten', value: d.sessions }, { label: 'ohne RPE/Dauer', value: d.missing }]} />
                }}
              />
              <Bar dataKey="value" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {missing > 0 && <p className="mt-2 flex items-center gap-1.5 text-xs text-warning"><AlertTriangle size={12} /> {missing} Einheit(en) ohne RPE oder Dauer – sie fehlen in der Summe (nicht als 0 gezählt).</p>}
      </CardBody>
    </Card>
  )
}

function WeightCompareChart({ data, competitionWeight }: { data: ReturnType<typeof bestsByWeight>; competitionWeight: number }) {
  const { settings } = useAppData()
  const comp = data.find((d) => d.shotWeightG === competitionWeight)?.best.distanceCm ?? null
  const rows = data.map((d) => ({ label: fmtKg(d.shotWeightG), g: d.shotWeightG, m: d.best.distanceCm / 100, cm: d.best.distanceCm, date: d.best.localDate, ratio: comp ? (d.best.distanceCm / comp) * 100 : null }))
  return (
    <Card>
      <CardHeader title="Vergleich der Kugelgewichte" subtitle={`Trainingsbestleistung pro Gewicht im Zeitraum · Verhältnis zur ${fmtKg(competitionWeight)}-Kugel`} />
      <CardBody>
        {rows.length === 0 ? (
          <p className="text-sm text-fg-2">Keine gültigen Trainingsstöße im Zeitraum.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }} barCategoryGap={8}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} domain={[0, (max: number) => Math.ceil(max)]} allowDecimals={false} tickFormatter={(v: number) => `${v.toLocaleString('de-DE')} m`} />
                  <YAxis type="category" dataKey="label" {...axisProps} width={64} />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-2)' }}
                    content={({ active, payload }) => {
                      const d = payload?.[0]?.payload as (typeof rows)[number] | undefined
                      if (!d) return null
                      return <ChartTooltip active={active} title={d.label} rows={[{ color: weightColor(settings, d.g), label: 'Bester', value: `${fmtM(d.cm)} m` }, { label: 'Datum', value: fmtDate(d.date) }, { label: 'Verhältnis', value: fmtPct(d.ratio, 1) }]} />
                    }}
                  />
                  <Bar dataKey="m" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false} shape={(props: unknown) => {
                    const p = props as { x: number; y: number; width: number; height: number; payload: (typeof rows)[number] }
                    return <rect x={p.x} y={p.y} width={Math.max(0, p.width)} height={p.height} rx={4} fill={weightColor(settings, p.payload.g)} />
                  }} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <table className="self-start text-sm">
              <thead><tr className="text-left text-xs text-fg-3"><th className="py-1 font-medium">Gewicht</th><th className="py-1 text-right font-medium">Bester</th><th className="py-1 text-right font-medium">Verhältnis</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.g} className="border-t border-line">
                    <td className="py-1.5"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-[3px] align-middle" style={{ background: weightColor(settings, r.g) }} />{r.label}</td>
                    <td className="num py-1.5 text-right font-semibold">{fmtM(r.cm)}</td>
                    <td className="num py-1.5 text-right text-fg-2">{r.ratio !== null ? fmtPct(r.ratio, 1) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-fg-3">Das Verhältnis beschreibt die Weiten, es ist kein Nachweis für einen Trainingseffekt.</p>
      </CardBody>
    </Card>
  )
}
