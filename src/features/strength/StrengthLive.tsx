import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Flag, Minus, Plus, X } from 'lucide-react'
import { ExerciseNote } from '@/features/coach/NoteView'
import { useAppData } from '@/hooks/useAppData'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/misc'
import { addSessionExercise, addStrengthSet, deleteStrengthSet, DuplicateSetError } from '@/database/strength'
import { exerciseHistory, isExtrapolated, loadAtVelocity, loadInTargetZone, lvProfile, setVelocity, stopVelocity, TARGET_ZONE_MPS } from '@/analytics/strength'
import { addDays, fmtDate } from '@/utils/dates'
import { fmtLoadKg, fmtMps } from '@/utils/units'
import { cn } from '@/utils/cn'
import type { StrengthSet } from '@/types/entities'
import { exerciseName, fmtTargets } from '@/features/plan/format'
import { parseSetFields, type SetFieldErrors, type VelocityMode } from './setInput'
import { fastest, feedbackFor, fmtLoss, fmtReps } from './feedback'
import { RepVelocityInputs, VelocityModePicker } from './VelocityInput'
import { SetEditDialog } from './SetEditDialog'
import { StrengthFinishDialog } from './StrengthFinishDialog'
import { ExercisePicker } from './ExercisePicker'
import { useElapsed } from './useElapsed'

const kgText = (g: number) => (g / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })

/** LV-profile window: sets of the last 8 weeks. */
const LV_WINDOW_DAYS = 56

export function StrengthLive() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { strengthSessions, strengthSets, exercises, today, athlete } = useAppData()
  const session = strengthSessions.find((s) => s.id === id)
  const sessionSets = useMemo(() => strengthSets.filter((s) => s.sessionId === id), [strengthSets, id])

  const [exId, setExId] = useState<string | null>(null)
  const [kg, setKg] = useState('')
  const [reps, setReps] = useState('')
  // Last saved set: feedback and undo are shown in place, a toast would cover the input fields.
  const [savedId, setSavedId] = useState<string | null>(null)
  const [mode, setMode] = useState<VelocityMode>('reps')
  const [repVels, setRepVels] = useState<string[]>([])
  const [vel, setVel] = useState('')
  const [vl, setVl] = useState('')
  const [errors, setErrors] = useState<SetFieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<StrengthSet | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [picking, setPicking] = useState(false)

  // Default exercise: first planned exercise with open sets, else the first one.
  useEffect(() => {
    if (!session || exId) return
    const open = session.items.find((i) => i.plannedSets === null || sessionSets.filter((s) => s.exerciseId === i.exerciseId).length < i.plannedSets)
    setExId((open ?? session.items[0])?.exerciseId ?? null)
  }, [session, exId, sessionSets])

  const item = session?.items.find((i) => i.exerciseId === exId) ?? null
  const exSets = useMemo(() => sessionSets.filter((s) => s.exerciseId === exId).sort((a, b) => a.setNo - b.setNo), [sessionSets, exId])
  const otherSets = useMemo(() => strengthSets.filter((s) => s.exerciseId === exId && s.sessionId !== id), [strengthSets, exId, id])
  const lastTime = useMemo(() => {
    const h = exerciseHistory(otherSets, exId ?? '')
    return h[h.length - 1] ?? null
  }, [otherSets, exId])
  const recent = useMemo(() => {
    const from = addDays(today, -LV_WINDOW_DAYS)
    return otherSets.filter((s) => s.localDate >= from)
  }, [otherSets, today])
  const profile = useMemo(() => lvProfile(recent), [recent])
  const estimate = profile && item?.targetVelocityMps ? loadAtVelocity(profile, item.targetVelocityMps) : null
  const zone = !profile && item?.targetVelocityMps ? loadInTargetZone(recent, item.targetVelocityMps) : null

  // Prefill when the exercise changes: weight of the last set (this session, else last session), planned reps.
  useEffect(() => {
    if (!exId || !session) return
    const prevHere = sessionSets.filter((s) => s.exerciseId === exId).sort((a, b) => b.setNo - a.setNo)[0]
    const prevOther = [...otherSets].sort((a, b) => b.localDate.localeCompare(a.localDate) || b.createdAt.localeCompare(a.createdAt) || b.setNo - a.setNo)[0]
    const p = prevHere ?? prevOther
    setKg(p ? kgText(p.loadG) : '')
    const planned = session.items.find((i) => i.exerciseId === exId)
    setReps(String(planned?.plannedReps ?? p?.reps ?? ''))
    // Sensor boxes for lifts with a velocity target or earlier sensor values; without them for e.g. rotation work.
    const hadVelocity = strengthSets.some((s) => s.exerciseId === exId && setVelocity(s) !== null)
    setMode(prevHere ? (prevHere.repVelocitiesMps ? 'reps' : prevHere.meanVelocityMps !== null ? 'mean' : planned?.targetVelocityMps ? 'reps' : 'off') : planned?.targetVelocityMps || hadVelocity || !planned?.plannedSets ? 'reps' : 'off')
    setRepVels([])
    setVel('')
    setVl('')
    setErrors({})
    // only on exercise switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exId])

  const elapsed = useElapsed(session?.startedAt ?? new Date().toISOString(), !!session && session.status === 'active' && session.localDate === today)

  if (!session) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <EmptyState icon={X} title="Krafteinheit nicht gefunden" text="Sie wurde eventuell gelöscht." action={<Link to="/kraft"><Button tabIndex={-1}>Zum Kraftraum</Button></Link>} />
      </div>
    )
  }

  const step = (setter: (v: string) => void, cur: string, d: number, min: number, digits = 2) => {
    const n = Number(cur.replace(',', '.'))
    const next = Math.max(min, (Number.isFinite(n) ? n : 0) + d)
    setter(next.toLocaleString('de-DE', { maximumFractionDigits: digits }))
  }

  const save = async () => {
    if (!exId || saving) return
    const p = parseSetFields({ kg, reps, mode, repVels, vel, vl })
    setErrors(p.errors)
    if (!p.ok) return
    setSaving(true)
    try {
      const s = await addStrengthSet({ sessionId: session.id, exerciseId: exId, ...p.value })
      setRepVels([])
      setVel('')
      setVl('')
      // after a set that was ended early the next one starts with the planned repetitions again
      if (item?.plannedReps && p.value.reps < item.plannedReps) setReps(String(item.plannedReps))
      navigator.vibrate?.(15)
      setSavedId(s.id)
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    } catch (e) {
      if (e instanceof DuplicateSetError) toast.show(e.message, { tone: 'warning' })
      else toast.show(e instanceof Error ? e.message : 'Speichern fehlgeschlagen', { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  const planned = item?.plannedSets ?? null
  const saved = exSets.find((s) => s.id === savedId)
  const savedFb = saved ? feedbackFor(saved, item) : null
  const targets = item ? fmtTargets(item) : ''

  return (
    <div className="mx-auto flex h-dvh max-w-3xl flex-col bg-bg">
      <header className="live-header flex shrink-0 items-center gap-2 border-b border-line px-2 sm:px-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/kraft')} aria-label="Live-Modus minimieren (Einheit läuft weiter)">
          <ArrowLeft size={20} />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">Krafttraining</div>
          <div className="num truncate text-xs text-fg-2">
            {session.localDate === today && session.status === 'active' ? elapsed : fmtDate(session.localDate)} · {sessionSets.length} Sätze
            {session.status === 'completed' && ' · abgeschlossen'}
          </div>
        </div>
        <Button variant="secondary" onClick={() => setFinishing(true)}>
          <Flag size={16} /> {session.status === 'completed' ? 'Speichern' : 'Beenden'}
        </Button>
      </header>

      {/* exercise tabs */}
      <nav className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-line px-3 py-2" aria-label="Übungen">
        {session.items.map((i) => {
          const done = sessionSets.filter((s) => s.exerciseId === i.exerciseId).length
          const complete = i.plannedSets !== null && done >= i.plannedSets
          return (
            <button
              key={i.exerciseId}
              onClick={() => setExId(i.exerciseId)}
              aria-pressed={i.exerciseId === exId}
              className={cn(
                'flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium',
                i.exerciseId === exId ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-surface text-fg-2',
              )}
            >
              {complete && <Check size={14} className="text-success" aria-label="erledigt" />}
              {exerciseName(exercises, i.exerciseId)}
              <span className="num text-xs text-fg-3">{done}{i.plannedSets !== null && `/${i.plannedSets}`}</span>
            </button>
          )
        })}
        <button onClick={() => setPicking(true)} className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-dashed border-line px-3 text-sm text-fg-2 hover:text-fg">
          <Plus size={15} /> Übung
        </button>
      </nav>

      {!exId ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState icon={Plus} title="Noch keine Übung" text="Wähle die erste Übung dieser Einheit." action={<Button variant="primary" onClick={() => setPicking(true)}>Übung wählen</Button>} />
        </div>
      ) : (
        <>
          {/* info + sets */}
          <section className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4" aria-label="Sätze">
            <div className="rounded-2xl border border-line bg-surface p-3 sm:p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h1 className="text-lg font-semibold">{exerciseName(exercises, exId)}</h1>
                {item?.plannedSets && <span className="num text-sm text-fg-2">Plan {item.plannedSets}×{item.repsText ?? item.plannedReps}{targets && ` · ${targets}`}</span>}
              </div>
              {item?.note && <p className="mt-1 text-sm text-fg-2">{item.note}</p>}
              <ExerciseNote exerciseId={exId} date={session.localDate} planId={session.planRef?.planId ?? null} withWeek className="mt-2" />
              <dl className="mt-2 space-y-1 text-xs text-fg-2">
                {lastTime ? (
                  <div>
                    <dt className="inline">Letztes Mal ({fmtDate(lastTime.localDate)}): </dt>
                    <dd className="num inline">schwerster Satz {fmtLoadKg(lastTime.topLoadKg * 1000)} kg{lastTime.topVelocityMps !== null && ` @ ${fmtMps(lastTime.topVelocityMps)} m/s`}, {lastTime.sets} Sätze</dd>
                  </div>
                ) : (
                  <div>Noch keine frühere Einheit mit dieser Übung.</div>
                )}
                {zone && item?.targetVelocityMps && (
                  <div>
                    <dt className="inline">Zielbereich (8 Wochen): </dt>
                    <dd className="num inline">Ø {fmtLoadKg(Math.round(zone.kg * 2) * 500)} kg bei {fmtMps(item.targetVelocityMps)} ± {fmtMps(TARGET_ZONE_MPS)} m/s ({zone.n} Sätze)</dd>
                  </div>
                )}
                {estimate !== null && profile && item?.targetVelocityMps && (
                  <div>
                    <dt className="inline">Profil (8 Wochen, {profile.n} Sätze): </dt>
                    <dd className="num inline">
                      ≈ {fmtLoadKg(Math.round(estimate * 2) * 500)} kg bei {fmtMps(item.targetVelocityMps)} m/s – Schätzung
                      {isExtrapolated(profile, estimate) && ', außerhalb der gemessenen Lasten'}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            <ol className="space-y-1.5">
              {exSets.map((s) => {
                const fb = feedbackFor(s, item)
                const best = fastest(s)
                return (
                  <li key={s.id}>
                    <button onClick={() => setEditing(s)} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-left text-sm hover:bg-surface-2" aria-label={`Satz ${s.setNo} bearbeiten`}>
                      <span className="flex items-center gap-3">
                        <span className="num w-8 text-xs text-fg-3">#{s.setNo}</span>
                        <span className="num min-w-0 flex-1 font-semibold">{fmtLoadKg(s.loadG)} kg × {s.reps}</span>
                        <span className="num text-right">{best !== null ? `${fmtMps(best)} m/s` : s.meanVelocityMps !== null ? `Ø ${fmtMps(s.meanVelocityMps)} m/s` : ''}</span>
                        {s.velocityLossPct !== null && <span className="num w-16 text-right text-xs text-fg-2">VL {fmtLoss(s.velocityLossPct)}</span>}
                      </span>
                      {(s.repVelocitiesMps || fb) && (
                        <span className="mt-0.5 flex items-baseline justify-between gap-3 pl-11 text-xs text-fg-2">
                          <span className="num min-w-0">{s.repVelocitiesMps && fmtReps(s.repVelocitiesMps)}</span>
                          {fb && <span className={cn('shrink-0 font-medium', fb.cls)}>{fb.mark} {fb.label}</span>}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
              {exSets.length === 0 && <li className="px-1 text-xs text-fg-3">Noch kein Satz.{item?.targetVelocityMps ? ' Leichtere erste Sätze dürfen schneller sein als das Ziel.' : ''}</li>}
            </ol>
            {item?.targetVelocityMps != null && exSets.length > 0 && (
              <p className="text-[11px] text-fg-3">Verglichen wird die schnellste Wiederholung mit dem Ziel (± {fmtMps(TARGET_ZONE_MPS)} m/s). VL = Verlust von der schnellsten (meist der ersten) zur letzten Wiederholung. Nicht alle Wiederholungen geschafft = Gewicht zu schwer.</p>
            )}
          </section>

          {/* input */}
          <section className="pb-safe-3 shrink-0 space-y-3 border-t border-line bg-surface p-3 sm:p-4" aria-label="Satz eingeben">
            <div className="flex items-center justify-between text-xs text-fg-2">
              <span className="font-medium text-fg">Satz {exSets.length + 1}{planned !== null && ` von ${planned}`}</span>
              {planned !== null && exSets.length >= planned && <span className="text-success">Geplante Sätze erledigt</span>}
            </div>
            {saved && (
              <div className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1 text-xs" role="status">
                <span className="min-w-0 flex-1">
                  {savedFb ? <><span className={cn('font-medium', savedFb.cls)}>Satz {saved.setNo}: {savedFb.label}.</span> {savedFb.text}</> : `Satz ${saved.setNo} gespeichert`}
                </span>
                <Button variant="ghost" size="sm" onClick={() => deleteStrengthSet(saved.id)}>Rückgängig</Button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <NumberBox label="Gewicht" unit="kg" value={kg} onChange={setKg} error={errors.kg} onMinus={() => step(setKg, kg, -2.5, 0)} onPlus={() => step(setKg, kg, 2.5, 0)} />
              <NumberBox label="Wdh." value={reps} numeric onChange={(v) => setReps(v.replace(/[^\d]/g, ''))} error={errors.reps} onMinus={() => step(setReps, reps, -1, 1, 0)} onPlus={() => step(setReps, reps, 1, 1, 0)} />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-fg-2">
              <span className="num">{item?.targetVelocityMps ? `Ziel ${fmtMps(item.targetVelocityMps)}${item.velocityLossPct !== null ? ` · Stopp < ${fmtMps(stopVelocity(item.targetVelocityMps, item.velocityLossPct))}` : ' m/s'}` : 'Tempo (m/s)'}</span>
              <VelocityModePicker value={mode} onChange={setMode} />
            </div>
            {mode === 'reps' && <RepVelocityInputs count={Number(reps) || 0} values={repVels} onChange={setRepVels} error={errors.repVels} targets={item} onStopped={(n) => setReps(String(n))} onEnter={save} />}
            {mode === 'mean' && <div className="grid grid-cols-2 gap-2">
              <NumberBox label="Ø Geschw." unit="m/s" value={vel} onChange={setVel} error={errors.vel} placeholder={item?.targetVelocityMps ? `Ziel ${fmtMps(item.targetVelocityMps)}` : 'optional'} onEnter={save} />
              <NumberBox label="Geschw.-Verlust" unit="%" value={vl} onChange={setVl} error={errors.vl} placeholder={item?.velocityLossPct != null ? `max. ${item.velocityLossPct.toLocaleString('de-DE')}` : 'optional'} onEnter={save} />
            </div>}
            <Button variant="primary" size="xl" className="w-full" disabled={saving} onClick={save}>
              <Check size={22} /> Satz speichern
            </Button>
          </section>
        </>
      )}

      <SetEditDialog set={editing} exerciseName={editing ? exerciseName(exercises, editing.exerciseId) : ''} onClose={() => setEditing(null)} />
      <StrengthFinishDialog open={finishing} session={session} onClose={() => setFinishing(false)} onDone={() => navigate(`/kraft/${session.id}`, { replace: true })} />
      {athlete && (
        <ExercisePicker
          open={picking}
          onClose={() => setPicking(false)}
          exercises={exercises}
          athleteId={athlete.id}
          exclude={session.items.map((i) => i.exerciseId)}
          onPick={async (e) => {
            await addSessionExercise(session.id, e.id)
            setExId(e.id)
            setPicking(false)
          }}
        />
      )}
    </div>
  )
}

function NumberBox({ label, unit, value, onChange, error, onMinus, onPlus, placeholder, numeric, onEnter }: {
  label: string
  unit?: string
  value: string
  onChange: (v: string) => void
  error?: string
  onMinus?: () => void
  onPlus?: () => void
  placeholder?: string
  numeric?: boolean
  onEnter?: () => void
}) {
  return (
    <div className={cn('rounded-xl border bg-bg px-2 py-1.5', error ? 'border-danger' : 'border-line')}>
      <div className="flex items-center justify-between px-1 text-[11px] font-medium text-fg-2">
        <span>{label}{unit && <span className="text-fg-3"> ({unit})</span>}</span>
        {error && <span className="text-danger" role="alert">{error}</span>}
      </div>
      <div className="flex items-center gap-1">
        {onMinus && (
          <button type="button" onClick={onMinus} className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 active:bg-surface-3" aria-label={`${label} verringern`}>
            <Minus size={18} />
          </button>
        )}
        <input
          inputMode={numeric ? 'numeric' : 'decimal'}
          enterKeyHint="done"
          aria-label={label}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault()
              onEnter()
            }
          }}
          className="num h-11 w-full min-w-0 bg-transparent text-center text-2xl font-semibold outline-none placeholder:text-sm placeholder:font-normal placeholder:text-fg-3"
        />
        {onPlus && (
          <button type="button" onClick={onPlus} className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 active:bg-surface-3" aria-label={`${label} erhöhen`}>
            <Plus size={18} />
          </button>
        )}
      </div>
    </div>
  )
}

