import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Crosshair, Delete, Flag, Plus, Undo2, X, SkipForward } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { ChipSelect } from '@/components/ui/Chips'
import { Delta, EmptyState } from '@/components/ui/misc'
import { addThrow, DuplicateThrowError, setSessionDefaults, undoLastThrow, updateSession, updateThrow } from '@/database/repositories'
import { getDb } from '@/database/db'
import { compareWithPrevious, summarize } from '@/analytics/throwing'
import { fmtDeltaCm, fmtKg, fmtM, fmtPct, parseDistance } from '@/utils/units'
import { fmtDate } from '@/utils/dates'
import { cn } from '@/utils/cn'
import type { Throw } from '@/types/entities'
import { Dialog } from '@/components/ui/Dialog'
import { FocusPicker } from './FocusPicker'
import { activeOptions, tagLabel, techLabel, typeLabel, weightOptions } from './helpers'
import { ThrowEditDialog } from './ThrowEditDialog'
import { FinishDialog } from './FinishDialog'
import { COMPETITION_TYPE_KEY } from '@/database/defaults'
import { planDay } from '@/database/strength'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'] as const

function useElapsed(startIso: string, enabled: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!enabled) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [enabled])
  const s = Math.max(0, Math.floor((now - new Date(startIso).getTime()) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h > 0 ? `${h}:` : ''}${String(m).padStart(h > 0 ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function LiveMode() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { sessions, throws, settings, today, plans } = useAppData()
  const toast = useToast()
  const session = sessions.find((s) => s.id === id)
  const measured = session?.withDistance !== false
  const sessionThrows = useMemo(() => throws.filter((t) => t.sessionId === id).sort((a, b) => a.attemptNo - b.attemptNo), [throws, id])

  const [input, setInputState] = useState('')
  // The ref is the source of truth so fast key sequences (digits + Enter) never read a stale value.
  const inputRef = useRef('')
  const setInput = useCallback((v: string | ((cur: string) => string)) => {
    inputRef.current = typeof v === 'function' ? v(inputRef.current) : v
    setInputState(inputRef.current)
  }, [])
  const [error, setError] = useState<string | null>(null)
  const [weight, setWeight] = useState<number | null>(null)
  const [tech, setTech] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [flash, setFlash] = useState<'valid' | 'foul' | null>(null)
  const [reasonFor, setReasonFor] = useState<Throw | null>(null)
  const [editing, setEditing] = useState<Throw | null>(null)
  const [choosingFocus, setChoosingFocus] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const savingRef = useRef(false)
  const stripRef = useRef<HTMLDivElement>(null)

  // Resume: restore last used weight/technique of this session.
  useEffect(() => {
    if (session && weight === null) {
      setWeight(session.lastShotWeightG)
      setTech(session.lastTechnique)
    }
  }, [session, weight])

  useEffect(() => {
    stripRef.current?.scrollTo({ left: stripRef.current.scrollWidth, behavior: 'smooth' })
  }, [sessionThrows.length])

  const isToday = session?.localDate === today
  const elapsed = useElapsed(session?.startedAt ?? new Date().toISOString(), !!session && isToday && session.status === 'active')

  const group = weight !== null && tech !== null ? { shotWeightG: weight, technique: tech } : null
  const groupThrows = useMemo(() => (group ? sessionThrows.filter((t) => t.shotWeightG === group.shotWeightG && t.technique === group.technique) : []), [sessionThrows, group?.shotWeightG, group?.technique])
  const sum = summarize(groupThrows)
  const allSum = summarize(sessionThrows)
  const comparison = useMemo(() => (group && id ? compareWithPrevious(id, group, throws, sessions) : null), [group?.shotWeightG, group?.technique, id, throws, sessions])
  const previous = useMemo(() => {
    if (!group || !session) return null
    // last earlier session with valid throws in this group (for reference before own throws exist)
    const earlier = sessions.filter((s) => s.id !== session.id && s.startedAt < session.startedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    for (const s of earlier) {
      const ts = throws.filter((t) => t.sessionId === s.id && t.shotWeightG === group.shotWeightG && t.technique === group.technique)
      const r = summarize(ts)
      if (r.best !== null) return { date: s.localDate, ...r }
    }
    return null
  }, [group?.shotWeightG, group?.technique, session, sessions, throws])

  const lastThrow = sessionThrows[sessionThrows.length - 1]

  // Planned throw series of the plan day this session was started from.
  const planned = useMemo(() => {
    const ref = session?.planRef
    const p = ref ? plans.find((x) => x.id === ref.planId) : undefined
    if (!ref || !p) return []
    const items = planDay(p, ref.weekday).blocks.flatMap((b) => (b.kind === 'throw' ? b.throwItems : []))
    return items.map((i) => ({ ...i, done: sessionThrows.filter((t) => t.status !== 'skipped' && t.shotWeightG === i.shotWeightG && t.technique === i.technique).length }))
  }, [session?.planRef, plans, sessionThrows])

  const save = useCallback(
    async (status: 'valid' | 'foul' | 'skipped') => {
      if (!session || weight === null || tech === null || savingRef.current) return
      const input = inputRef.current
      let distanceCm: number | null = null
      if (measured && status !== 'skipped' && input.trim() !== '') {
        const p = parseDistance(input)
        if (!p.ok) {
          setError(p.error)
          return
        }
        distanceCm = p.cm
      } else if (status === 'valid' && measured) {
        setError('Bitte eine Weite eingeben.')
        return
      }
      savingRef.current = true
      setSaving(true)
      // Clear optimistically so the next attempt can be typed while saving; restore on failure.
      setInput('')
      try {
        const t = await addThrow({ sessionId: session.id, status, distanceCm, shotWeightG: weight, technique: tech, allowRepeat: !measured })
        setError(null)
        setFlash(status === 'skipped' ? null : status)
        setTimeout(() => setFlash(null), 450)
        setReasonFor(status === 'foul' ? t : null)
        navigator.vibrate?.(status === 'valid' ? 15 : [20, 40, 20])
      } catch (e) {
        if (inputRef.current === '') setInput(input)
        if (e instanceof DuplicateThrowError) toast.show(e.message, { tone: 'warning' })
        else toast.show(e instanceof Error ? e.message : 'Speichern fehlgeschlagen', { tone: 'error' })
      } finally {
        savingRef.current = false
        setSaving(false)
      }
    },
    [session, weight, tech, toast, setInput, measured],
  )

  /** Counts n throws without distance. */
  const saveSeries = useCallback(
    async (n: number) => {
      if (!session || weight === null || tech === null || savingRef.current) return
      savingRef.current = true
      setSaving(true)
      setReasonFor(null)
      try {
        for (let i = 0; i < n; i++) await addThrow({ sessionId: session.id, status: 'valid', distanceCm: null, shotWeightG: weight, technique: tech, allowRepeat: true })
        setFlash('valid')
        setTimeout(() => setFlash(null), 450)
        navigator.vibrate?.(15)
      } catch (e) {
        toast.show(e instanceof Error ? e.message : 'Speichern fehlgeschlagen', { tone: 'error' })
      } finally {
        savingRef.current = false
        setSaving(false)
      }
    },
    [session, weight, tech, toast],
  )

  const undo = useCallback(async () => {
    if (!session) return
    const removed = await undoLastThrow(session.id)
    if (!removed) return
    setReasonFor(null)
    toast.show(`Versuch ${removed.attemptNo} (${removed.distanceCm !== null ? fmtM(removed.distanceCm) + ' m' : 'ohne Weite'}) entfernt`, {
      tone: 'info',
      action: { label: 'Wiederherstellen', onClick: () => void getDb().throws.add(removed) },
    })
  }, [session, toast])

  const press = useCallback((k: string) => {
    setError(null)
    setReasonFor(null)
    setInput((cur: string) => {
      if (k === 'del') return cur.slice(0, -1)
      if (k === ',' || k === '.') return cur.includes(',') || cur === '' ? cur : cur + ','
      const [w, f] = cur.split(',')
      if (f !== undefined ? f.length >= 2 : w.length >= 2) return cur
      return cur + k
    })
  }, [setInput])

  // Physical keyboard support (tablet/desktop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || finishing || choosingFocus || (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))) return
      if (!measured) {
        if (e.key !== 'Enter') return
        if (e.shiftKey) void save('foul')
        else void saveSeries(1)
      } else if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === ',' || e.key === '.') press(',')
      else if (e.key === 'Backspace') press('del')
      else if (e.key === 'Enter') {
        e.preventDefault()
        void save(e.shiftKey ? 'foul' : 'valid')
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press, save, saveSeries, measured, editing, finishing, choosingFocus])

  if (!session) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <EmptyState icon={X} title="Einheit nicht gefunden" text="Sie wurde eventuell gelöscht." action={<Link to="/training"><Button tabIndex={-1}>Zur Historie</Button></Link>} />
      </div>
    )
  }

  const changeWeight = (w: number) => {
    setWeight(w)
    void setSessionDefaults(session.id, w, tech ?? session.lastTechnique)
  }
  const changeTech = (t: string) => {
    setTech(t)
    void setSessionDefaults(session.id, weight ?? session.lastShotWeightG, t)
  }

  const plannedHere = planned.find((i) => i.shotWeightG === weight && i.technique === tech)
  const seriesSize = plannedHere && plannedHere.reps > 1 ? plannedHere.reps : 5
  const isCompetition = session.type === COMPETITION_TYPE_KEY
  const display = input === '' ? '0,00' : input

  return (
    <div className="mx-auto flex h-dvh max-w-6xl flex-col bg-bg">
      {/* top bar */}
      <header className="live-header flex shrink-0 items-center gap-2 border-b border-line px-2 sm:px-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/')} aria-label="Live-Modus minimieren (Einheit läuft weiter)">
          <ArrowLeft size={20} />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{typeLabel(settings, session.type)}</div>
          <div className="num truncate text-xs text-fg-2">
            {isToday ? elapsed : fmtDate(session.localDate)} · {allSum.attempts} Versuche
            {session.status === 'completed' && ' · abgeschlossen'}
          </div>
        </div>
        <Button variant="secondary" onClick={() => setFinishing(true)}>
          <Flag size={16} /> {session.status === 'completed' ? 'Speichern' : 'Beenden'}
        </Button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* stats + attempts */}
        <section className="min-h-[96px] shrink space-y-3 overflow-y-auto p-3 sm:p-4 lg:w-[46%] lg:shrink-0 lg:border-r lg:border-line" aria-label="Statistik">
          <div className="rounded-2xl border border-line bg-surface p-3 sm:p-4">
            <div className="mb-2 flex items-center justify-between text-xs text-fg-2">
              <span className="font-medium text-fg">{weight !== null && fmtKg(weight)} · {tech && techLabel(settings, tech)}</span>
              <span className="num">{sum.valid}/{sum.executed} gültig · {fmtPct(sum.validity)}</span>
            </div>
            {(measured || sum.best !== null) && <>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                ['Letzter', lastThrow && lastThrow.shotWeightG === weight && lastThrow.technique === tech ? (lastThrow.status === 'valid' ? fmtM(lastThrow.distanceCm) : 'X') : '–'],
                ['Bester', fmtM(sum.best)],
                ['Top-3 Ø', fmtM(sum.top3)],
                ['Ø', fmtM(sum.mean)],
              ].map(([l, v]) => (
                <div key={l} className="min-w-0">
                  <div className="text-[10px] font-medium uppercase tracking-wide text-fg-3">{l}</div>
                  <div className={cn('num truncate text-lg font-semibold sm:text-xl', l === 'Bester' && sum.best !== null && 'text-accent')}>{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-xs text-fg-2">
              {comparison ? (
                <>
                  <span>vs. {fmtDate(comparison.previousDate)} ({comparison.metric === 'top3' ? 'Top-3' : 'Bester'} {fmtM(comparison.previous)})</span>
                  <Delta value={comparison.delta} format={fmtDeltaCm} />
                </>
              ) : previous ? (
                <span>Letzte vergleichbare Einheit {fmtDate(previous.date)}: Bester {fmtM(previous.best)}{previous.top3 !== null && ` · Top-3 ${fmtM(previous.top3)}`}</span>
              ) : (
                <span>Noch keine vergleichbare frühere Einheit</span>
              )}
            </div>
            </>}
          </div>

          {planned.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Plan – antippen zum Auswählen">
              {planned.map((i) => {
                const total = i.sets * i.reps
                const active = i.shotWeightG === weight && i.technique === tech
                return (
                  <button
                    key={i.id}
                    onClick={() => { setWeight(i.shotWeightG); setTech(i.technique); void setSessionDefaults(session.id, i.shotWeightG, i.technique) }}
                    className={cn('num shrink-0 rounded-lg border px-2.5 py-1.5 text-left text-xs', active ? 'border-accent bg-accent-soft' : 'border-line bg-surface', i.done >= total && 'opacity-60')}
                  >
                    <div className="font-medium">{i.sets}×{i.reps} {techLabel(settings, i.technique)}</div>
                    <div className="text-fg-2">{fmtKg(i.shotWeightG)} · {Math.min(i.done, total)}/{total}{i.done >= total && ' ✓'}</div>
                  </button>
                )
              })}
            </div>
          )}

          {/* attempt strip */}
          <div ref={stripRef} className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:px-4 lg:mx-0 lg:flex-wrap lg:px-0" aria-label="Versuche – antippen zum Bearbeiten">
            {sessionThrows.length === 0 && <p className="py-2 text-xs text-fg-3">Noch keine Versuche. {measured ? 'Weite eingeben und speichern.' : 'Jeden Stoß antippen oder ganze Serien zählen.'}</p>}
            {sessionThrows.map((t) => {
              const isBest = t.status === 'valid' && t.distanceCm !== null && t.distanceCm === sum.best && t.shotWeightG === weight && t.technique === tech
              return (
                <button
                  key={t.id}
                  onClick={() => setEditing(t)}
                  className={cn(
                    'num flex h-12 min-w-[60px] shrink-0 flex-col items-center justify-center rounded-lg border px-2 text-xs',
                    t.status === 'valid' ? 'border-line bg-surface' : 'border-danger/40 bg-danger-soft',
                    isBest && 'border-accent',
                    (t.shotWeightG !== weight || t.technique !== tech) && 'opacity-55',
                  )}
                  aria-label={`Versuch ${t.attemptNo}: ${t.status === 'valid' ? (t.distanceCm === null ? 'ohne Weite' : fmtM(t.distanceCm) + ' m') : t.status === 'foul' ? 'ungültig' : 'ausgelassen'}, ${fmtKg(t.shotWeightG)}`}
                >
                  <span className="text-[10px] text-fg-3">#{t.attemptNo}{t.shotWeightG !== weight && ` · ${fmtKg(t.shotWeightG)}`}</span>
                  <span className={cn('font-semibold', t.status !== 'valid' && 'text-danger')}>
                    {t.status === 'valid' ? (t.distanceCm === null ? '✓' : fmtM(t.distanceCm)) : t.status === 'foul' ? (t.distanceCm ? `X ${fmtM(t.distanceCm)}` : 'X') : '–'}
                  </span>
                </button>
              )
            })}
          </div>

          <button onClick={() => setChoosingFocus(true)} className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-left text-xs hover:bg-surface-2">
            <Crosshair size={14} className="shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{session.focusTags.length ? session.focusTags.map((k) => tagLabel(settings, k)).join(', ') : <span className="text-fg-2">Technikschwerpunkte wählen</span>}</span>
          </button>

          {reasonFor && (
            <div className="animate-pop rounded-xl border border-line bg-surface-2 p-2.5">
              <div className="mb-1.5 text-xs text-fg-2">Grund für ungültigen Versuch #{reasonFor.attemptNo}? (optional)</div>
              <ChipSelect
                size="sm"
                scroll
                ariaLabel="Grund"
                options={settings.foulReasons.map((r) => ({ value: r, label: r }))}
                value={reasonFor.foulReason}
                onChange={async (r) => {
                  await updateThrow(reasonFor.id, { foulReason: r })
                  setReasonFor(null)
                }}
              />
            </div>
          )}

        </section>

        {/* input */}
        <section className="pb-safe-3 flex shrink-0 flex-col justify-end gap-2 border-t border-line p-3 sm:p-4 lg:flex-1 lg:border-t-0" aria-label="Eingabe">
          <div className="space-y-2 pb-1">
            <ChipSelect scroll size="sm" ariaLabel="Kugelgewicht" options={weightOptions(settings, weight ?? undefined)} value={weight} onChange={changeWeight} />
            <ChipSelect scroll size="sm" ariaLabel="Technik" options={activeOptions(settings.techniques, tech ?? undefined).map((o) => ({ value: o.key, label: o.label }))} value={tech} onChange={changeTech} />
          </div>
          {measured ? (
            <>
          <div
            className={cn(
              'flex h-20 shrink-0 items-center justify-between rounded-2xl border bg-surface px-5 transition-colors',
              error ? 'border-danger' : flash === 'valid' ? 'border-success bg-success-soft' : flash === 'foul' ? 'border-danger bg-danger-soft' : 'border-line',
            )}
          >
            <div className="flex items-baseline gap-2">
              <output aria-live="polite" aria-label="Eingegebene Weite" className={cn('num text-5xl font-semibold tracking-tight', input === '' && 'text-fg-3')}>{display}</output>
              <span className="text-xl text-fg-2">m</span>
            </div>
            {error ? <span className="max-w-[45%] text-right text-xs text-danger" role="alert">{error}</span> : <span className="text-right text-xs text-fg-3">Versuch {(lastThrow?.attemptNo ?? 0) + 1}</span>}
          </div>

          <div className="grid shrink grid-cols-3 gap-2" role="group" aria-label="Ziffernblock">
            {KEYS.map((k) => (
              <button
                key={k}
                onClick={() => press(k)}
                className="num flex h-[clamp(44px,7.5dvh,72px)] items-center justify-center rounded-xl border border-line bg-surface-2 text-2xl font-medium active:bg-surface-3"
                aria-label={k === 'del' ? 'Löschen' : k === ',' ? 'Komma' : k}
              >
                {k === 'del' ? <Delete size={24} /> : k}
              </button>
            ))}
          </div>
            </>
          ) : (
            <div className={cn('flex items-center gap-4 rounded-2xl border bg-surface px-5 py-4 transition-colors', flash === 'valid' ? 'border-success bg-success-soft' : flash === 'foul' ? 'border-danger bg-danger-soft' : 'border-line')}>
              <output aria-live="polite" aria-label="Gezählte Stöße" className="num text-5xl font-semibold tracking-tight">{sum.executed}</output>
              <span className="text-sm text-fg-2">Stöße mit {weight !== null && fmtKg(weight)} · {tech && techLabel(settings, tech)}</span>
            </div>
          )}

          <div className="grid grid-cols-[1fr_2fr] gap-2">
            <Button variant="danger-outline" size="xl" className="h-[clamp(52px,8dvh,72px)]" disabled={saving} onClick={() => save('foul')}>
              <X size={22} /> Ungültig
            </Button>
            <Button variant="primary" size="xl" className="h-[clamp(52px,8dvh,72px)]" disabled={saving} onClick={() => (measured ? save('valid') : saveSeries(1))}>
              {measured ? <><Check size={24} /> Speichern</> : <><Plus size={24} /> 1 Stoß</>}
            </Button>
          </div>
          {!measured && (
            <Button size="lg" disabled={saving} onClick={() => saveSeries(seriesSize)}><Plus size={18} /> Serie mit {seriesSize} Stößen</Button>
          )}
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" disabled={!lastThrow} onClick={undo}>
              <Undo2 size={15} /> Letzten rückgängig
            </Button>
            {isCompetition && (
              <Button variant="ghost" size="sm" disabled={saving} onClick={() => save('skipped')}>
                <SkipForward size={15} /> Auslassen
              </Button>
            )}
            {!isCompetition && (
              <Button variant="ghost" size="sm" onClick={() => { setInput(''); setError(null); void updateSession(session.id, { withDistance: !measured }) }}>
                {measured ? 'Nur zählen' : 'Weiten eintragen'}
              </Button>
            )}
            <span className="hidden text-[11px] text-fg-3 lg:block">Enter = {measured ? 'gültig' : '1 Stoß'} · Shift+Enter = ungültig</span>
          </div>
        </section>
      </div>

      <ThrowEditDialog t={editing} settings={settings} onClose={() => setEditing(null)} />
      <Dialog open={choosingFocus} onClose={() => setChoosingFocus(false)} title="Woran arbeitest du?" footer={<Button variant="primary" onClick={() => setChoosingFocus(false)}>Fertig</Button>}>
        <FocusPicker settings={settings} values={session.focusTags} onChange={(v) => void updateSession(session.id, { focusTags: v })} />
      </Dialog>
      <FinishDialog open={finishing} session={session} settings={settings} onClose={() => setFinishing(false)} onDone={() => navigate(`/training/${session.id}`, { replace: true })} />
    </div>
  )
}
