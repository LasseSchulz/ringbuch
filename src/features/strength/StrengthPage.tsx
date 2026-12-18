import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ChevronRight, Dumbbell, Pencil, Play, Plus } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Segmented } from '@/components/ui/Chips'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Select } from '@/components/ui/Form'
import { Badge, EmptyState, KpiCard, PageHeader } from '@/components/ui/misc'
import { ChartTooltip, Legend, axisProps, gridProps } from '@/components/charts/chartTheme'
import { planForDate, saveExercise, startStrengthSession } from '@/database/strength'
import { EXERCISE_CATEGORY_LABELS } from '@/database/defaults'
import { exerciseHistory, isExtrapolated, loadAtVelocity, loadInTargetZone, lvProfile, phaseMatrix, setVelocity, TARGET_ZONE_MPS, targetHitRate, totalVolumeKg, weeklyVolume } from '@/analytics/strength'
import { weekStartsBetween } from '@/analytics/ranges'
import { addDays, fmtDate, fmtDateShort, startOfIsoWeek } from '@/utils/dates'
import { fmtLoadKg, fmtMps, fmtNum, parseDecimal } from '@/utils/units'
import type { Exercise, ExerciseCategory } from '@/types/entities'
import { exerciseName } from '@/features/plan/format'

type Tab = 'einheiten' | 'analyse' | 'uebungen'

export function StrengthPage() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'einheiten'
  const { activeStrengthSession, athlete, settings, trainer } = useAppData()
  const navigate = useNavigate()
  const { run, busy } = useAsyncAction()
  return (
    <div>
      <PageHeader
        title="Kraftraum"
        subtitle={trainer ? 'Alle Krafteinheiten mit Gewichten und Geschwindigkeiten' : 'Sätze mit Gewicht und Enode-Werten erfassen und auswerten'}
        actions={
          trainer ? undefined : activeStrengthSession ? (
            <Link to={`/kraft/live/${activeStrengthSession.id}`}><Button variant="primary" tabIndex={-1}><Play size={16} /> Laufende Einheit</Button></Link>
          ) : (
            <Button
              variant="primary"
              disabled={busy || !athlete}
              onClick={() =>
                run(async () => {
                  const s = await startStrengthSession({ athleteId: athlete!.id, timeZone: settings.timeZone, items: [], planRef: null })
                  navigate(`/kraft/live/${s.id}`)
                })
              }
            >
              <Plus size={16} /> Freie Krafteinheit
            </Button>
          )
        }
      />
      <Segmented
        className="mb-5"
        ariaLabel="Bereich"
        options={[{ value: 'einheiten', label: 'Einheiten' }, { value: 'analyse', label: 'Analyse' }, { value: 'uebungen', label: 'Übungen' }]}
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
      />
      {tab === 'einheiten' && <SessionsTab />}
      {tab === 'analyse' && <AnalysisTab />}
      {tab === 'uebungen' && <ExercisesTab />}
    </div>
  )
}

function SessionsTab() {
  const { strengthSessions, strengthSets, exercises, plans, trainer } = useAppData()
  const rows = useMemo(
    () =>
      [...strengthSessions]
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .map((s) => {
          const sets = strengthSets.filter((x) => x.sessionId === s.id)
          const exIds = [...new Set(sets.map((x) => x.exerciseId))]
          return { s, sets, exIds, hit: targetHitRate(s, sets), plan: s.planRef ? plans.find((p) => p.id === s.planRef?.planId) : undefined }
        }),
    [strengthSessions, strengthSets, plans],
  )
  if (rows.length === 0) {
    return <EmptyState icon={Dumbbell} title="Noch keine Krafteinheit" text={trainer ? undefined : 'Starte eine Einheit über „Heute laut Plan“ auf dem Dashboard oder als freie Krafteinheit.'} />
  }
  return (
    <Card>
      <ul>
        {rows.map(({ s, sets, exIds, hit, plan }) => (
          <li key={s.id} className="border-b border-line last:border-0">
            <Link to={s.status === 'active' && !trainer ? `/kraft/live/${s.id}` : `/kraft/${s.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-surface-2 sm:px-5">
              <div className="w-20 shrink-0">
                <div className="text-sm font-semibold">{fmtDateShort(s.localDate)}</div>
                <div className="text-xs text-fg-3">{new Date(`${s.localDate}T12:00:00`).getFullYear()}</div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{exIds.length ? exIds.map((e) => exerciseName(exercises, e)).join(' · ') : 'Keine Sätze'}</div>
                <div className="num truncate text-xs text-fg-2">
                  {sets.length} Sätze · {fmtNum(totalVolumeKg(sets))} kg Volumen
                  {hit.measured > 0 && ` · Ziel ${hit.hit}/${hit.measured}`}
                  {plan && ` · ${plan.name}`}
                </div>
              </div>
              {s.status === 'active' && <Badge tone="success">läuft</Badge>}
              <ChevronRight size={16} className="shrink-0 text-fg-3" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

const WINDOWS = [
  { value: '28', label: '4 Wo.' },
  { value: '56', label: '8 Wo.' },
  { value: '84', label: '12 Wo.' },
  { value: 'all', label: 'Alles' },
] as const

function AnalysisTab() {
  const { exercises, strengthSets, strengthSessions, today, plans } = useAppData()
  const used = useMemo(() => exercises.filter((e) => strengthSets.some((s) => s.exerciseId === e.id)), [exercises, strengthSets])
  const [exId, setExId] = useState<string>('')
  const [win, setWin] = useState<(typeof WINDOWS)[number]['value']>('56')
  const ex = used.find((e) => e.id === exId) ?? used[0]
  const lastTarget = useMemo(() => {
    if (!ex) return null
    const s = [...strengthSessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).find((x) => x.items.some((i) => i.exerciseId === ex.id && i.targetVelocityMps !== null))
    return s?.items.find((i) => i.exerciseId === ex.id)?.targetVelocityMps ?? null
  }, [strengthSessions, ex])
  const [velText, setVelText] = useState('')
  const vel = parseDecimal(velText) ?? lastTarget

  const from = win === 'all' ? null : addDays(today, -Number(win))
  const sets = useMemo(() => (ex ? strengthSets.filter((s) => s.exerciseId === ex.id && (!from || s.localDate >= from)) : []), [strengthSets, ex, from])
  const history = useMemo(() => (ex ? exerciseHistory(sets, ex.id) : []), [sets, ex])
  const profile = useMemo(() => lvProfile(sets), [sets])
  const estimate = profile && vel ? loadAtVelocity(profile, vel) : null
  const zone = !profile && vel ? loadInTargetZone(sets, vel) : null

  // Training phases are always compared over the whole history, independent of the chosen window.
  const matrix = useMemo(() => {
    const own = ex ? strengthSets.filter((s) => s.exerciseId === ex.id) : []
    return phaseMatrix(own, (d) => {
      const p = planForDate(plans, d)
      return p ? { key: p.id, label: p.name, startDate: p.startDate } : null
    })
  }, [strengthSets, ex, plans])

  const weeks = weekStartsBetween(addDays(startOfIsoWeek(today), -11 * 7), today)
  const volume = useMemo(() => weeklyVolume(strengthSets, weeks), [strengthSets, weeks.join()])

  if (used.length === 0 || !ex) {
    return <EmptyState icon={Dumbbell} title="Noch keine Daten" text="Sobald du Sätze erfasst hast, siehst du hier Verlauf und Last-Geschwindigkeits-Profil." />
  }

  const pts = sets.filter((s) => setVelocity(s) !== null).map((s) => ({ kg: s.loadG / 1000, v: setVelocity(s) as number, date: s.localDate, reps: s.reps }))
  const line = profile ? [profile.minKg, profile.maxKg].map((kg) => ({ kg, v: profile.intercept + profile.slope * kg })) : []

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Übung" className="min-w-[200px]">
          {(id) => (
            <Select id={id} value={ex.id} onChange={(e) => { setExId(e.target.value); setVelText('') }}>
              {used.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </Select>
          )}
        </Field>
        <Segmented size="sm" ariaLabel="Zeitraum" options={WINDOWS.map((w) => ({ ...w }))} value={win} onChange={setWin} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Einheiten" value={history.length} sub={`${sets.length} Sätze`} />
        <KpiCard label="Schwerster Satz" value={history.length ? fmtLoadKg(Math.max(...history.map((h) => h.topLoadKg)) * 1000) : '–'} unit="kg" />
        <KpiCard label="Letzter Top-Satz" value={history.length ? fmtLoadKg(history[history.length - 1].topLoadKg * 1000) : '–'} unit="kg" sub={history.length ? fmtDate(history[history.length - 1].localDate) : undefined} />
        {zone ? (
          <KpiCard
            label={`Ø Last bei ${fmtMps(vel)} ± ${fmtMps(TARGET_ZONE_MPS)} m/s`}
            value={fmtLoadKg(Math.round(zone.kg * 2) * 500)}
            unit="kg"
            sub={`Mittel aus ${zone.n} Sätzen im Zielbereich`}
            title="Durchschnittliche Last der Sätze, deren Geschwindigkeit nahe am Ziel lag"
          />
        ) : (
          <KpiCard
            label={vel ? `Last bei ${fmtMps(vel)} m/s` : 'Last bei Zielgeschw.'}
            value={estimate !== null ? `≈ ${fmtLoadKg(Math.round(estimate * 2) * 500)}` : '–'}
            unit={estimate !== null ? 'kg' : undefined}
            sub={estimate !== null && profile ? `Schätzung · R² ${fmtNum(profile.r2, 2)}${isExtrapolated(profile, estimate) ? ' · extrapoliert' : ''}` : profile || !vel ? 'Zielgeschwindigkeit eingeben' : 'keine Sätze nahe am Ziel'}
          />
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Top-Satz pro Einheit" subtitle="Schwerster Satz jeder Einheit" />
          <CardBody>
            <div className="h-60">
              <ResponsiveContainer>
                <LineChart data={history.map((h) => ({ ...h, label: fmtDateShort(h.localDate) }))} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} minTickGap={16} />
                  <YAxis {...axisProps} width={48} domain={['auto', 'auto']} tickFormatter={(v: number) => `${v.toLocaleString('de-DE')}`} />
                  <Tooltip
                    content={({ active, payload }) => {
                      const d = payload?.[0]?.payload as (typeof history)[number] | undefined
                      if (!d) return null
                      return <ChartTooltip active={active} title={fmtDate(d.localDate)} rows={[{ color: 'var(--series-1)', label: 'Top-Satz', value: `${fmtLoadKg(d.topLoadKg * 1000)} kg` }, { label: 'Geschw. Top-Satz', value: d.topVelocityMps !== null ? `${fmtMps(d.topVelocityMps)} m/s` : '–' }, { label: 'Sätze', value: d.sets }]} />
                    }}
                  />
                  <Line dataKey="topLoadKg" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--series-1)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs text-fg-3">Achse in kg. Der Top-Satz hängt auch vom Plan ab (Zielgeschwindigkeit, Wiederholungen) – kein reiner Leistungsindikator.</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Last-Geschwindigkeits-Profil"
            subtitle="Schnellste Wiederholung je Satz über dem Gewicht (sonst Ø des Satzes)"
            action={
              <Input aria-label="Zielgeschwindigkeit in m/s" inputMode="decimal" className="num h-8 w-28 text-sm" placeholder={lastTarget ? `${fmtMps(lastTarget)} m/s` : 'Ziel m/s'} value={velText} onChange={(e) => setVelText(e.target.value)} />
            }
          />
          <CardBody>
            {pts.length === 0 ? (
              <p className="text-sm text-fg-2">Keine Sätze mit Geschwindigkeit im Zeitraum.</p>
            ) : (
              <>
                <div className="h-60">
                  <ResponsiveContainer>
                    <ScatterChart margin={{ top: 8, right: 24, left: -8, bottom: 0 }}>
                      <CartesianGrid {...gridProps} vertical />
                      <XAxis type="number" dataKey="kg" {...axisProps} domain={['auto', 'auto']} tickFormatter={(v: number) => `${v.toLocaleString('de-DE')} kg`} />
                      <YAxis type="number" dataKey="v" {...axisProps} width={48} domain={['auto', 'auto']} tickFormatter={(v: number) => fmtMps(v)} />
                      {vel && <ReferenceLine y={vel} stroke="var(--text-3)" strokeDasharray="4 4" />}
                      <Tooltip
                        cursor={false}
                        content={({ active, payload }) => {
                          const d = payload?.[0]?.payload as (typeof pts)[number] | undefined
                          if (!d || !('date' in d)) return null
                          return <ChartTooltip active={active} title={fmtDate(d.date)} rows={[{ color: 'var(--series-1)', label: 'Gewicht', value: `${fmtLoadKg(d.kg * 1000)} kg × ${d.reps}` }, { label: 'Geschwindigkeit', value: `${fmtMps(d.v)} m/s` }]} />
                        }}
                      />
                      <Scatter data={pts} fill="var(--series-1)" isAnimationActive={false} />
                      {line.length > 0 && <Scatter data={line} line={{ stroke: 'var(--series-2)', strokeWidth: 2 }} shape={() => <g />} isAnimationActive={false} />}
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 space-y-1">
                  <Legend items={[{ color: 'var(--series-1)', label: 'Satz', shape: 'dot' }, ...(line.length ? [{ color: 'var(--series-2)', label: `Regression (n = ${profile!.n})`, shape: 'line' as const }] : []), ...(vel ? [{ color: 'var(--text-3)', label: 'Zielgeschwindigkeit', shape: 'dashed' as const }] : [])]} />
                  <p className="text-xs text-fg-3">
                    {profile
                      ? 'Lineares Modell über alle Sätze im Zeitraum. Schätzungen gelten nur im gemessenen Lastbereich verlässlich.'
                      : 'Kein Profil: Es braucht mindestens 4 Sätze mit Geschwindigkeit und deutlich unterschiedlichen Lasten (Spanne ≥ 15 %). Tipp: Aufwärmsätze mit Enode-Wert mit erfassen.'}
                  </p>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      {matrix.rows.length > 0 && (
        <Card>
          <CardHeader title="Gewicht und Geschwindigkeit je Trainingsphase" subtitle={`${ex.name} · schnellste Geschwindigkeit in m/s, gesamter Zeitraum`} />
          <div className="overflow-x-auto px-2 pb-3">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-fg-3">
                <tr>
                  <th className="px-3 py-2 font-medium">Gewicht</th>
                  {matrix.phases.map((p) => <th key={p.key} className="px-3 py-2 text-right font-medium">{p.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {matrix.rows.map((r) => (
                  <tr key={r.loadG} className="num border-t border-line">
                    <td className="whitespace-nowrap px-3 py-2 font-medium">{fmtLoadKg(r.loadG)} kg</td>
                    {matrix.phases.map((p) => {
                      const c = r.cells[p.key]
                      return <td key={p.key} className="whitespace-nowrap px-3 py-2 text-right">{c ? <>{fmtMps(c.velocity)} <span className="text-xs text-fg-3">({c.sets})</span></> : <span className="text-fg-3">–</span>}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-5 pb-4 text-xs text-fg-3">Phasen sind deine Trainingspläne. In Klammern: Anzahl Sätze. Gleiches Gewicht schneller bewegt heißt: stärker oder frischer.</p>
        </Card>
      )}

      <Card>
        <CardHeader title="Volumen pro Woche" subtitle="Alle Übungen · Summe Gewicht × Wiederholungen (kg), letzte 12 Wochen" />
        <CardBody>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={volume} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} minTickGap={12} />
                <YAxis {...axisProps} width={52} allowDecimals={false} tickFormatter={(v: number) => fmtNum(v)} />
                <Tooltip
                  cursor={{ fill: 'var(--surface-2)' }}
                  content={({ active, payload }) => {
                    const d = payload?.[0]?.payload as (typeof volume)[number] | undefined
                    if (!d) return null
                    return <ChartTooltip active={active} title={d.label} rows={[{ color: 'var(--series-1)', label: 'Volumen', value: `${fmtNum(d.volumeKg)} kg` }, { label: 'Sätze', value: d.sets }]} />
                  }}
                />
                <Bar dataKey="volumeKg" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Verlauf als Tabelle" subtitle={ex.name} />
        <div className="overflow-x-auto px-2 pb-3">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-fg-3">
              <tr>
                <th className="px-3 py-2 font-medium">Datum</th>
                <th className="px-3 py-2 text-right font-medium">Top-Satz</th>
                <th className="px-3 py-2 text-right font-medium">m/s Top-Satz</th>
                <th className="px-3 py-2 text-right font-medium">Ø m/s</th>
                <th className="px-3 py-2 text-right font-medium">Sätze</th>
                <th className="px-3 py-2 text-right font-medium">Volumen</th>
              </tr>
            </thead>
            <tbody>
              {[...history].reverse().map((h) => (
                <tr key={h.sessionId} className="num border-t border-line">
                  <td className="px-3 py-2">{h.sessionId.length > 12 ? <Link className="hover:underline" to={`/kraft/${h.sessionId}`}>{fmtDate(h.localDate)}</Link> : fmtDate(h.localDate)}</td>
                  <td className="px-3 py-2 text-right font-medium">{fmtLoadKg(h.topLoadKg * 1000)} kg</td>
                  <td className="px-3 py-2 text-right">{fmtMps(h.topVelocityMps)}</td>
                  <td className="px-3 py-2 text-right">{fmtMps(h.avgVelocityMps)}</td>
                  <td className="px-3 py-2 text-right">{h.sets}</td>
                  <td className="px-3 py-2 text-right">{fmtNum(h.volumeKg)} kg</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

function ExercisesTab() {
  const { exercises, strengthSets, athlete } = useAppData()
  const { run, busy } = useAsyncAction()
  const [edit, setEdit] = useState<Exercise | 'new' | null>(null)
  const [name, setName] = useState('')
  const [cat, setCat] = useState<ExerciseCategory>('other')
  const open = (e: Exercise | 'new') => {
    setEdit(e)
    setName(e === 'new' ? '' : e.name)
    setCat(e === 'new' ? 'other' : e.category)
  }
  const active = exercises.filter((e) => !e.archived)
  const archived = exercises.filter((e) => e.archived)
  const count = (id: string) => strengthSets.filter((s) => s.exerciseId === id).length
  const row = (e: Exercise) => (
    <li key={e.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0 sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{e.name}</div>
        <div className="text-xs text-fg-3">{EXERCISE_CATEGORY_LABELS[e.category]} · {count(e.id)} Sätze</div>
      </div>
      <Button variant="ghost" size="icon" aria-label={`${e.name} bearbeiten`} onClick={() => open(e)}><Pencil size={16} /></Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={e.archived ? `${e.name} wiederherstellen` : `${e.name} archivieren`}
        title={e.archived ? 'Wiederherstellen' : 'Archivieren (Daten bleiben erhalten)'}
        disabled={busy}
        onClick={() => run(() => saveExercise({ ...e, archived: !e.archived }))}
      >
        {e.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
      </Button>
    </li>
  )
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Übungen" subtitle="Archivierte Übungen behalten ihre Sätze, erscheinen aber nicht mehr in der Auswahl." action={<Button onClick={() => open('new')}><Plus size={16} /> Neue Übung</Button>} />
        <ul>{active.map(row)}</ul>
      </Card>
      {archived.length > 0 && (
        <Card>
          <CardHeader title="Archiviert" />
          <ul>{archived.map(row)}</ul>
        </Card>
      )}
      <Dialog
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit === 'new' ? 'Neue Übung' : 'Übung bearbeiten'}
        footer={
          <>
            <Button onClick={() => setEdit(null)}>Abbrechen</Button>
            <Button
              variant="primary"
              disabled={busy || !name.trim() || !athlete}
              onClick={() =>
                run(async () => {
                  await saveExercise({ id: edit === 'new' || !edit ? undefined : edit.id, athleteId: athlete!.id, name, category: cat })
                  setEdit(null)
                }, 'Übung gespeichert')
              }
            >
              Speichern
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
          <Field label="Kategorie">
            {(id) => (
              <Select id={id} value={cat} onChange={(e) => setCat(e.target.value as ExerciseCategory)}>
                {Object.entries(EXERCISE_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            )}
          </Field>
        </div>
      </Dialog>
    </div>
  )
}
