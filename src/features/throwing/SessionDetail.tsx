import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Copy, Download, Pencil, Play, Plus, Trash2, Video, X } from 'lucide-react'
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { ReflectionFields, reflectionText, reflectionValue, ReflectionView } from '@/components/shared/Reflection'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { ChipSelect, ScalePicker, Segmented } from '@/components/ui/Chips'
import { Field, FieldLabel, Input, Textarea } from '@/components/ui/Form'
import { Badge, Delta, EmptyState, Stat } from '@/components/ui/misc'
import { compareWithPrevious, groupThrows, sessionLoad, summarize } from '@/analytics/throwing'
import { deleteSession, reopenSession, updateSession } from '@/database/repositories'
import type { Environment, Scale5, Throw, TrainingSession } from '@/types/entities'
import { fmtDateLong, fmtTime } from '@/utils/dates'
import { fmtDeltaCm, fmtKg, fmtM, fmtNum, fmtPct } from '@/utils/units'
import { downloadText } from '@/utils/csv'
import { throwsToCsv } from '@/services/csvExport'
import { ENV_LABEL, FEEL_LABEL, QUALITY_LABEL, RPE_LABEL, STATUS_LABEL } from '@/i18n/labels'
import { FocusPicker } from './FocusPicker'
import { activeOptions, tagLabel, techLabel, typeLabel, weightColor } from './helpers'
import { ThrowEditDialog } from './ThrowEditDialog'
import { axisProps, ChartTooltip, gridProps } from '@/components/charts/chartTheme'
import { cn } from '@/utils/cn'

export function SessionDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { sessions, throws, settings, trainer } = useAppData()
  const { run } = useAsyncAction()
  const session = sessions.find((s) => s.id === id)
  const ts = useMemo(() => throws.filter((t) => t.sessionId === id).sort((a, b) => a.attemptNo - b.attemptNo), [throws, id])
  const [editing, setEditing] = useState<Throw | null>(null)
  const [editMeta, setEditMeta] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (!session) {
    return <EmptyState icon={X} title="Einheit nicht gefunden" action={<Link to="/training"><Button tabIndex={-1}>Zur Historie</Button></Link>} />
  }
  const groups = [...groupThrows(ts).values()].sort((a, b) => a.key.shotWeightG - b.key.shotWeightG)
  const total = summarize(ts)
  const load = sessionLoad(session)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Zurück">
          <ArrowLeft size={18} />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{typeLabel(settings, session.type)}</h1>
            <Badge>{ENV_LABEL[session.environment]}</Badge>
            {session.status === 'active' && <Badge tone="success">läuft</Badge>}
          </div>
          <p className="mt-1 text-sm text-fg-2">
            {fmtDateLong(session.localDate)} · {fmtTime(session.startedAt, settings.timeZone)}
            {session.endedAt && `–${fmtTime(session.endedAt, settings.timeZone)}`}
            {session.location && ` · ${session.location}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!trainer && <><Button onClick={() => run(async () => { if (session.status === 'completed') await reopenSession(session.id); navigate(`/live/${session.id}`) })}>
            {session.status === 'active' ? <><Play size={15} /> Fortsetzen</> : <><Plus size={15} /> Stöße ergänzen</>}
          </Button>
          <Button onClick={() => setEditMeta(true)}><Pencil size={15} /> Bearbeiten</Button>
          <Button onClick={() => navigate(`/eintragen?from=${session.id}`)} title="Neue Einheit mit denselben Einstellungen"><Copy size={15} /> Duplizieren</Button></>}
          <Button onClick={() => downloadText(`ringbuch-einheit-${session.localDate}.csv`, throwsToCsv(ts, [session], settings))} disabled={ts.length === 0}><Download size={15} /> CSV</Button>
          {!trainer && <Button variant="danger-outline" onClick={() => setConfirmDelete(true)} aria-label="Einheit löschen"><Trash2 size={15} /></Button>}
        </div>
      </div>

      <Card className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Versuche" value={total.attempts} />
        <Stat label="Gültig" value={`${total.valid} · ${fmtPct(total.validity)}`} />
        <Stat label="Dauer" value={session.durationMin !== null ? `${session.durationMin} min` : '–'} />
        <Stat label="RPE" value={session.rpe !== null ? `${session.rpe} · ${RPE_LABEL[session.rpe] ?? ''}` : '–'} />
        <Stat label="Belastung (sRPE)" value={load !== null ? fmtNum(load) : 'fehlt'} />
        <Stat label="Qualität" value={session.quality ? `${session.quality}/5` : '–'} />
        <Stat label="Schwerpunkte" value={session.focusTags.length ? session.focusTags.map((k) => tagLabel(settings, k)).join(', ') : '–'} className="col-span-2 sm:col-span-1" />
        <ReflectionView of={session} className="col-span-full space-y-1 border-t border-line pt-3 text-sm" />
        {session.notes && <p className="col-span-full whitespace-pre-wrap border-t border-line pt-3 text-sm text-fg-2">{session.notes}</p>}
      </Card>

      {ts.length === 0 ? (
        <Card><EmptyState icon={Plus} title="Keine Versuche erfasst" text={trainer ? undefined : 'Ergänze Stöße über den Live-Modus.'} /></Card>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            {groups.map((g) => (
              <GroupCard key={`${g.key.shotWeightG}|${g.key.technique}`} session={session} group={g.key} throws={g.throws} />
            ))}
          </div>
          <AttemptsChart throws={ts} />
          <Card>
            <CardHeader title="Alle Versuche" subtitle={trainer ? undefined : 'Antippen zum Bearbeiten'} />
            <CardBody className="overflow-x-auto px-0 sm:px-0">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-fg-3">
                    <th className="px-4 py-2 font-medium sm:px-5">#</th>
                    <th className="px-2 py-2 font-medium">Weite</th>
                    <th className="px-2 py-2 font-medium">Status</th>
                    <th className="px-2 py-2 font-medium">Kugel</th>
                    <th className="px-2 py-2 font-medium">Technik</th>
                    <th className="px-2 py-2 font-medium">Gefühl</th>
                    <th className="px-2 py-2 font-medium">Notiz</th>
                    <th className="px-4 py-2 sm:px-5"><span className="sr-only">Aktion</span></th>
                  </tr>
                </thead>
                <tbody>
                  {ts.map((t) => (
                    <tr key={t.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                      <td className="num px-4 py-2.5 text-fg-3 sm:px-5">{t.attemptNo}</td>
                      <td className="num px-2 py-2.5 font-semibold">{t.distanceCm !== null ? `${fmtM(t.distanceCm)} m` : <span className="font-normal text-fg-3">{t.status === 'valid' ? 'ohne' : '–'}</span>}</td>
                      <td className="px-2 py-2.5"><Badge tone={t.status === 'valid' ? 'success' : t.status === 'foul' ? 'danger' : 'neutral'}>{STATUS_LABEL[t.status]}</Badge>{t.foulReason && <span className="ml-1.5 text-xs text-fg-3">{t.foulReason}</span>}</td>
                      <td className="num px-2 py-2.5">{fmtKg(t.shotWeightG)}</td>
                      <td className="px-2 py-2.5">{techLabel(settings, t.technique)}</td>
                      <td className="px-2 py-2.5 text-fg-2">{t.feel ? FEEL_LABEL[t.feel] : '–'}</td>
                      <td className="max-w-[220px] truncate px-2 py-2.5 text-fg-2">
                        {t.videoUrl && <a href={t.videoUrl} target="_blank" rel="noopener noreferrer nofollow" className="mr-1.5 inline-flex text-accent" aria-label="Video öffnen"><Video size={14} /></a>}
                        {[...t.tags.map((k) => tagLabel(settings, k)), t.notes].filter(Boolean).join(' · ') || ''}
                      </td>
                      <td className="px-4 py-2.5 text-right sm:px-5">
                        {!trainer && <Button variant="ghost" size="sm" onClick={() => setEditing(t)} aria-label={`Versuch ${t.attemptNo} bearbeiten`}><Pencil size={14} /></Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardBody>
          </Card>
        </>
      )}

      <ThrowEditDialog t={editing} settings={settings} onClose={() => setEditing(null)} />
      {editMeta && <SessionMetaDialog session={session} onClose={() => setEditMeta(false)} />}
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title="Einheit löschen?"
        description={`Die Einheit und alle ${ts.length} Versuche werden dauerhaft gelöscht. Das kann nicht rückgängig gemacht werden (außer über ein Backup).`}
        confirmLabel="Endgültig löschen"
        onConfirm={() => run(async () => { await deleteSession(session.id); navigate('/training', { replace: true }) }, 'Einheit gelöscht')}
      />
    </div>
  )
}

function GroupCard({ session, group, throws }: { session: TrainingSession; group: { shotWeightG: number; technique: string }; throws: Throw[] }) {
  const { settings, throws: all, sessions } = useAppData()
  const s = summarize(throws)
  const cmp = compareWithPrevious(session.id, group, all, sessions)
  return (
    <Card>
      <CardHeader
        title={<span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: weightColor(settings, group.shotWeightG) }} aria-hidden />{fmtKg(group.shotWeightG)} · {techLabel(settings, group.technique)}</span>}
        subtitle={`${s.valid} gültig von ${s.executed} · Quote ${fmtPct(s.validity)}`}
        action={cmp && <span className="text-xs text-fg-2">{cmp.metric === 'top3' ? 'Top-3' : 'Bester'} vs. Vorher <Delta value={cmp.delta} format={fmtDeltaCm} /></span>}
      />
      {s.best === null && s.valid > 0 && <CardBody className="text-sm text-fg-2">Nur gezählt, ohne Weiten.</CardBody>}
      {s.best !== null && <CardBody className="grid grid-cols-3 gap-4 sm:grid-cols-6">
        <Stat label="Bester" value={fmtM(s.best)} />
        <Stat label="Top-3 Ø" value={s.top3 !== null ? fmtM(s.top3) : <span className="text-fg-3" title="Mindestens 3 gültige Stöße nötig">n &lt; 3</span>} />
        <Stat label="Ø" value={fmtM(s.mean)} />
        <Stat label="Median" value={fmtM(s.consistency.median)} />
        <Stat label="Std.-Abw." value={s.consistency.sd !== null ? `${fmtNum(s.consistency.sd)} cm` : '–'} />
        <Stat label="VarK" value={fmtPct(s.consistency.cv, 1)} />
      </CardBody>}
    </Card>
  )
}

function AttemptsChart({ throws }: { throws: Throw[] }) {
  const { settings } = useAppData()
  const data = throws.map((t) => ({ n: t.attemptNo, m: t.distanceCm !== null ? t.distanceCm / 100 : null, t }))
  const measured = data.filter((d) => d.m !== null).map((d) => d.m as number)
  if (measured.length === 0) return null
  const min = Math.floor(Math.min(...measured) - 0.5)
  const max = Math.ceil(Math.max(...measured) + 0.2)
  const best = Math.max(...throws.filter((t) => t.status === 'valid' && t.distanceCm !== null).map((t) => t.distanceCm as number))
  return (
    <Card>
      <CardHeader title="Verlauf der Versuche" subtitle="Ungültige Versuche schraffiert, Farbe = Kugelgewicht" />
      <CardBody>
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap={2}>
              <defs>
                <pattern id="foul-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" fill="var(--danger-soft)" />
                  <line x1="0" y1="0" x2="0" y2="6" stroke="var(--danger)" strokeWidth="2" />
                </pattern>
              </defs>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="n" {...axisProps} />
              <YAxis domain={[min, max]} {...axisProps} tickFormatter={(v: number) => v.toLocaleString('de-DE')} allowDataOverflow />
              {Number.isFinite(best) && <ReferenceLine y={best / 100} stroke="var(--text-3)" strokeDasharray="4 4" label={{ value: `Bester gültiger ${fmtM(best)}`, fill: 'var(--text-2)', fontSize: 11, position: 'insideTopRight' }} />}
              <Tooltip
                cursor={{ fill: 'var(--surface-2)' }}
                content={({ active, payload }) => {
                  const d = payload?.[0]?.payload as (typeof data)[number] | undefined
                  if (!d) return null
                  return <ChartTooltip active={active} title={`Versuch ${d.n}`} rows={[{ label: STATUS_LABEL[d.t.status], value: d.m !== null ? `${fmtM(d.t.distanceCm)} m` : '–', color: weightColor(settings, d.t.shotWeightG) }, { label: 'Kugel', value: fmtKg(d.t.shotWeightG) }]} />
                }}
              />
              <Bar dataKey="m" radius={[4, 4, 0, 0]} maxBarSize={36}>
                {data.map((d) => (
                  <Cell key={d.n} fill={d.t.status === 'valid' ? weightColor(settings, d.t.shotWeightG) : 'url(#foul-hatch)'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardBody>
    </Card>
  )
}

function SessionMetaDialog({ session, onClose }: { session: TrainingSession; onClose: () => void }) {
  const { settings } = useAppData()
  const { run, busy } = useAsyncAction()
  const [date, setDate] = useState(session.localDate)
  const [type, setType] = useState(session.type)
  const [env, setEnv] = useState<Environment>(session.environment)
  const [location, setLocation] = useState(session.location ?? '')
  const [weather, setWeather] = useState(session.weather ?? '')
  const [surface, setSurface] = useState(session.surface ?? '')
  const [duration, setDuration] = useState(session.durationMin?.toString() ?? '')
  const [rpe, setRpe] = useState<number | null>(session.rpe)
  const [quality, setQuality] = useState<number | null>(session.quality)
  const [focus, setFocus] = useState(session.focusTags)
  const [notes, setNotes] = useState(session.notes ?? '')
  const [reflection, setReflection] = useState(() => reflectionText(session))
  const dur = duration === '' ? null : Number(duration)
  const durErr = dur !== null && (!Number.isInteger(dur) || dur > 600) ? 'Ganze Minuten (0–600)' : null
  return (
    <Dialog
      open
      onClose={onClose}
      title="Einheit bearbeiten"
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button
            variant="primary"
            disabled={busy || !!durErr || !date}
            onClick={() =>
              run(async () => {
                await updateSession(session.id, {
                  localDate: date, type, environment: env, location: location.trim() || null, weather: weather.trim() || null, surface: surface.trim() || null,
                  durationMin: dur, rpe, quality: quality as Scale5 | null, focusTags: focus, notes: notes.trim() || null, ...reflectionValue(reflection),
                })
                onClose()
              }, 'Einheit aktualisiert')
            }
          >
            Speichern
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Datum">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="Dauer (min)" error={durErr}>{(id) => <Input id={id} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, ''))} />}</Field>
        </div>
        <div>
          <FieldLabel>Trainingsart</FieldLabel>
          <ChipSelect size="sm" ariaLabel="Trainingsart" options={activeOptions(settings.sessionTypes, type).map((o) => ({ value: o.key, label: o.label }))} value={type} onChange={setType} />
          {type !== session.type && (type === 'competition' || session.type === 'competition') && (
            <p className="mt-2 text-xs text-warning">Hinweis: Wettkampf-Einheiten zählen für offizielle PB/SB, Trainingseinheiten nicht. Alle Versuche werden entsprechend umgestellt.</p>
          )}
        </div>
        <Segmented ariaLabel="Halle oder Freiluft" options={[{ value: 'outdoor', label: 'Freiluft' }, { value: 'indoor', label: 'Halle' }]} value={env} onChange={setEnv} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Trainingsort">{(id) => <Input id={id} value={location} onChange={(e) => setLocation(e.target.value)} />}</Field>
          <Field label="Wetter">{(id) => <Input id={id} value={weather} onChange={(e) => setWeather(e.target.value)} placeholder="z. B. 18 °C, Wind" />}</Field>
          <Field label="Untergrund">{(id) => <Input id={id} value={surface} onChange={(e) => setSurface(e.target.value)} placeholder="z. B. Beton, Asphalt" />}</Field>
        </div>
        <div>
          <FieldLabel>RPE</FieldLabel>
          <ScalePicker ariaLabel="RPE" min={0} max={10} value={rpe} onChange={setRpe} labels={RPE_LABEL} />
        </div>
        <div>
          <FieldLabel>Trainingsqualität</FieldLabel>
          <ScalePicker ariaLabel="Qualität" min={1} max={5} value={quality} onChange={setQuality} labels={QUALITY_LABEL} />
        </div>
        <FocusPicker settings={settings} values={focus} onChange={setFocus} />
        <ReflectionFields value={reflection} onChange={setReflection} />
        <Field label="Notizen">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      </div>
    </Dialog>
  )
}

export function CompareSessions() {
  const { sessions, throws, settings } = useAppData()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const ids = (params.get('ids') ?? '').split(',').filter(Boolean)
  const chosen = ids.map((i) => sessions.find((s) => s.id === i)).filter((s): s is TrainingSession => !!s).sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  const groupsAvailable = useMemo(() => {
    const keys = new Map<string, { shotWeightG: number; technique: string }>()
    for (const t of throws) if (ids.includes(t.sessionId)) keys.set(`${t.shotWeightG}|${t.technique}`, { shotWeightG: t.shotWeightG, technique: t.technique })
    return [...keys.entries()].sort()
  }, [throws, ids.join(',')])
  const [gk, setGk] = useState<string | null>(null)
  const groupKey = gk ?? groupsAvailable.find(([, g]) => g.shotWeightG === settings.competitionShotWeightG)?.[0] ?? groupsAvailable[0]?.[0] ?? null
  const group = groupsAvailable.find(([k]) => k === groupKey)?.[1]
  const rows = chosen.map((s) => ({ s, sum: summarize(throws.filter((t) => t.sessionId === s.id && group && t.shotWeightG === group.shotWeightG && t.technique === group.technique)) }))
  const metrics: { label: string; get: (r: (typeof rows)[number]) => string; best?: (r: (typeof rows)[number]) => number | null; lowerBetter?: boolean }[] = [
    { label: 'Bester', get: (r) => fmtM(r.sum.best), best: (r) => r.sum.best },
    { label: 'Top-3 Ø', get: (r) => fmtM(r.sum.top3), best: (r) => r.sum.top3 },
    { label: 'Ø', get: (r) => fmtM(r.sum.mean), best: (r) => r.sum.mean },
    { label: 'Median', get: (r) => fmtM(r.sum.consistency.median) },
    { label: 'Std.-Abw.', get: (r) => (r.sum.consistency.sd !== null ? `${fmtNum(r.sum.consistency.sd)} cm` : '–'), best: (r) => r.sum.consistency.sd, lowerBetter: true },
    { label: 'Variationskoeff.', get: (r) => fmtPct(r.sum.consistency.cv, 1), best: (r) => r.sum.consistency.cv, lowerBetter: true },
    { label: 'Versuche (gültig/gesamt)', get: (r) => `${r.sum.valid}/${r.sum.executed}` },
    { label: 'Gültigkeitsquote', get: (r) => fmtPct(r.sum.validity), best: (r) => r.sum.validity },
    { label: 'RPE', get: (r) => (r.s.rpe !== null ? String(r.s.rpe) : '–') },
    { label: 'Belastung (sRPE)', get: (r) => fmtNum(sessionLoad(r.s)) },
  ]
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Zurück"><ArrowLeft size={18} /></Button>
        <h1 className="text-xl font-semibold">Einheiten vergleichen</h1>
      </div>
      {chosen.length < 2 ? (
        <Card><EmptyState icon={X} title="Mindestens zwei Einheiten wählen" action={<Link to="/training"><Button tabIndex={-1}>Zur Historie</Button></Link>} /></Card>
      ) : (
        <>
          <div>
            <FieldLabel>Vergleichsgruppe (Kugel · Technik)</FieldLabel>
            <ChipSelect size="sm" ariaLabel="Vergleichsgruppe" options={groupsAvailable.map(([k, g]) => ({ value: k, label: `${fmtKg(g.shotWeightG)} · ${techLabel(settings, g.technique)}` }))} value={groupKey} onChange={setGk} />
          </div>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="px-4 py-3 text-left text-xs font-medium text-fg-3">Kennzahl</th>
                  {rows.map((r) => (
                    <th key={r.s.id} className="px-3 py-3 text-right text-xs font-medium">
                      <Link to={`/training/${r.s.id}`} className="hover:text-accent">{fmtDateLong(r.s.localDate).replace(/^\w+, /, '')}</Link>
                      <div className="font-normal text-fg-3">{typeLabel(settings, r.s.type)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metrics.map((m) => {
                  const vals = m.best ? rows.map((r) => m.best!(r)).filter((v): v is number => v !== null) : []
                  const top = vals.length > 1 ? (m.lowerBetter ? Math.min(...vals) : Math.max(...vals)) : null
                  return (
                    <tr key={m.label} className="border-b border-line last:border-0">
                      <td className="px-4 py-2.5 text-fg-2">{m.label}</td>
                      {rows.map((r) => {
                        const isTop = top !== null && m.best!(r) === top
                        return (
                          <td key={r.s.id} className={cn('num px-3 py-2.5 text-right', isTop && 'font-semibold text-accent')}>
                            {m.get(r)}
                            {isTop && <span className="sr-only"> (bester Wert)</span>}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Card>
          <p className="text-xs text-fg-3">Hervorgehoben: bester Wert der Zeile. Bei Streuungsmaßen ist niedriger besser.</p>
        </>
      )}
    </div>
  )
}
