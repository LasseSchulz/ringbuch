import { useEffect, useRef, useState } from 'react'
import { Camera, Plus, Trash2, X } from 'lucide-react'
import { checkSprint, planSprint } from '@/analytics/sprints'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Textarea } from '@/components/ui/Form'
import { deleteSprintSession, saveSprintSession } from '@/database/sprints'
import { planDay, planForDate, weekdayOf } from '@/database/strength'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { ParsedRun, SprintColumn } from '@/services/sprintPhoto/parse'
import type { SprintRun, SprintSession, SprintTarget } from '@/types/entities'
import { cn } from '@/utils/cn'
import { parseDecimal } from '@/utils/units'
import { fmtTarget } from './format'

type Cell = Exclude<SprintColumn, 'no'>
interface Row {
  set: number
  dist: string
  load: string
  time: string
  speed: string
  split: Pick<SprintRun, 'splitDistanceCm' | 'splitTimeMs'>
  /** Read from the photo without certainty; cleared when the user edits the cell. */
  check: Cell[]
}

const NO_SPLIT = { splitDistanceCm: null, splitTimeMs: null }
const text = (v: number | null, digits: number, min = 0) => (v === null ? '' : v.toLocaleString('de-DE', { minimumFractionDigits: min, maximumFractionDigits: digits, useGrouping: false }))
const toRow = (r: Omit<SprintRun, 'distanceCm' | 'timeMs'> & { distanceCm: number | null; timeMs: number | null }, check: Cell[] = []): Row => ({
  set: r.set, dist: text(r.distanceCm === null ? null : r.distanceCm / 100, 2), load: text(r.loadG === null ? null : r.loadG / 1000, 2), time: text(r.timeMs === null ? null : r.timeMs / 1000, 2, 2), speed: text(r.topSpeedMps, 2, 2),
  split: { splitDistanceCm: r.splitDistanceCm, splitTimeMs: r.splitTimeMs }, check,
})
const planRows = (t: SprintTarget | null): Row[] =>
  Array.from({ length: t ? Math.min(60, t.sets * t.reps) : 3 }, (_, i) => toRow({ set: t ? Math.floor(i / t.reps) + 1 : 1, distanceCm: t?.distanceCm ?? null, loadG: t?.loadG ?? null, timeMs: null, topSpeedMps: null, ...NO_SPLIT }))

/** Like the velocity fields in the weight room: "377" means 3,77. */
const hundredths = (s: string) => (/^\d{3}$/.test(s.trim()) ? `${s.trim()[0]},${s.trim().slice(1)}` : s)

const COLS: { key: Cell; label: string; unit: string; min: number; max: number }[] = [
  { key: 'dist', label: 'Strecke', unit: 'm', min: 3, max: 100 },
  { key: 'load', label: 'Gewicht', unit: 'kg', min: 0, max: 60 },
  { key: 'time', label: 'Zeit', unit: 's', min: 0.5, max: 30 },
  { key: 'speed', label: 'Top-Speed', unit: 'm/s', min: 0.5, max: 13 },
]
const GRID = 'grid grid-cols-[1.25rem_1fr_1fr_1fr_1fr_2rem] items-center gap-1.5'

export function SprintDialog({ session, date: startDate, onClose }: { session: SprintSession | null; date: string; onClose: () => void }) {
  const { athlete, plans, today } = useAppData()
  const { run, busy } = useAsyncAction()
  const fileRef = useRef<HTMLInputElement>(null)
  const targetOn = (d: string) => {
    const p = d ? planForDate(plans, d) : null
    return p ? planSprint(planDay(p, weekdayOf(d))) : null
  }
  const [date, setDate] = useState(session?.localDate ?? startDate)
  const [target, setTarget] = useState<SprintTarget | null>(() => (session ? session.target : targetOn(startDate)))
  const [targetTime, setTargetTime] = useState(text(target?.timeMs ? target.timeMs / 1000 : null, 2, 2))
  const [rows, setRows] = useState<Row[]>(() => (session ? session.runs.map((r) => toRow(r)) : planRows(target)))
  const [source, setSource] = useState<SprintSession['source']>(session?.source ?? 'manual')
  const [notes, setNotes] = useState(session?.notes ?? '')
  const [progress, setProgress] = useState<number | null>(null)
  const [info, setInfo] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      void import('@/services/sprintPhoto').then((m) => m.stopSprintPhoto())
    }
  }, [])

  const changeDate = (d: string) => {
    setDate(d)
    const t = targetOn(d)
    setTarget(t)
    setTargetTime(text(t?.timeMs ? t.timeMs / 1000 : null, 2, 2))
    if (rows.every((r) => !r.time.trim())) setRows(planRows(t))
  }

  const onPhotos = (files: File[]) =>
    run(async () => {
      if (!files.length) return
      setInfo(null)
      setProgress(0)
      try {
        const { readSprintPhoto } = await import('@/services/sprintPhoto')
        const runs: ParsedRun[] = []
        for (const [i, f] of files.entries()) {
          const found = await readSprintPhoto(f, (p) => alive.current && setProgress((i + p) / files.length))
          const base = runs.at(-1)?.set ?? 0
          runs.push(...found.map((r) => ({ ...r, set: r.set + base })))
        }
        if (!alive.current) return
        if (!runs.length) {
          setInfo({ tone: 'warn', text: 'Auf dem Bild habe ich keine 1080-Tabelle erkannt. Fotografiere sie möglichst gerade und scharf, mit der Kopfzeile (DIST, TIME, LOAD). Du kannst die Zeiten auch eintippen.' })
          return
        }
        const unsure = runs.reduce((n, r) => n + r.check.length, 0)
        setRows(runs.map((r) => toRow(r, r.check.filter((c): c is Cell => c !== 'no'))))
        setSource('photo')
        setInfo(unsure ? { tone: 'warn', text: `${runs.length} Läufe gelesen. Prüfe die gelb markierten Felder, dort war das Bild nicht eindeutig.` } : { tone: 'ok', text: `${runs.length} Läufe gelesen. Vergleiche sie kurz mit dem Bild und speichere.` })
      } finally {
        if (alive.current) setProgress(null)
      }
    })

  const setCell = (i: number, key: Cell, value: string) => setRows(rows.map((r, k) => (k === i ? { ...r, [key]: value, check: r.check.filter((c) => c !== key), ...((key === 'dist' || key === 'time') && { split: NO_SPLIT }) } : r)))
  const bad = (s: string, c: (typeof COLS)[number]) => {
    const v = parseDecimal(s)
    return v === undefined || (v !== null && (v < c.min || v > c.max))
  }
  const filled = rows.filter((r) => r.time.trim())
  const wrong = COLS.find((c) => filled.some((r) => bad(r[c.key], c) || (c.key === 'dist' && !r.dist.trim())))
  const error = wrong ? `${wrong.label} zwischen ${wrong.min.toLocaleString('de-DE')} und ${wrong.max} ${wrong.unit} eintragen.` : null
  const ms = (s: string) => { const v = parseDecimal(s); return v == null ? null : Math.round(v * 1000) }
  const runs: SprintRun[] = error ? [] : filled.map((r) => ({
    set: r.set, distanceCm: Math.round(parseDecimal(r.dist)! * 100), timeMs: ms(r.time)!, topSpeedMps: parseDecimal(r.speed) ?? null, loadG: ms(r.load), ...r.split,
  }))
  const c = checkSprint(runs, target)
  const badTarget = bad(targetTime, COLS[2])

  const save = () =>
    run(async () => {
      if (!athlete) throw new Error('Kein Athletenprofil')
      // sets without gaps, in case all runs of one were left empty
      const sets = [...new Set(runs.map((r) => r.set))]
      await saveSprintSession({ id: session?.id, athleteId: athlete.id, localDate: date, runs: runs.map((r) => ({ ...r, set: sets.indexOf(r.set) + 1 })), target: target && { ...target, timeMs: ms(targetTime) }, source, notes: notes.trim() || null })
      onClose()
    }, 'Sprints gespeichert')

  return (
    <Dialog
      open
      onClose={onClose}
      title={session ? 'Sprints bearbeiten' : 'Sprints eintragen'}
      footer={
        confirmDelete && session ? (
          <>
            <span className="mr-auto self-center text-sm text-fg-2">Sprints endgültig löschen?</span>
            <Button onClick={() => setConfirmDelete(false)}>Abbrechen</Button>
            <Button variant="danger" onClick={() => run(async () => { await deleteSprintSession(session.id); onClose() }, 'Sprints gelöscht')}>Löschen</Button>
          </>
        ) : (
          <>
            {session && <Button variant="danger-outline" className="mr-auto" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Löschen</Button>}
            <Button onClick={onClose}>Abbrechen</Button>
            <Button variant="primary" disabled={busy || !!error || badTarget || runs.length === 0 || !date} onClick={save}>Speichern</Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Datum">{(id) => <Input id={id} type="date" max={today} value={date} onChange={(e) => changeDate(e.target.value)} />}</Field>
          {target && <Field label="Zielzeit in s (optional)" error={badTarget ? '0,5–30 s' : null}>{(id) => <Input id={id} inputMode="decimal" className="num" value={targetTime} onChange={(e) => setTargetTime(e.target.value)} onBlur={() => setTargetTime(hundredths(targetTime))} placeholder="z. B. 3,80" />}</Field>}
        </div>
        <p className="num text-sm text-fg-2">{target ? `Plan: ${fmtTarget({ ...target, timeMs: null })}` : 'Für diesen Tag steht kein Sprint im Plan.'}</p>

        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" aria-label="Bild der 1080-Auswertung wählen" onChange={(e) => { void onPhotos([...(e.target.files ?? [])]); e.target.value = '' }} />
        <Button className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}><Camera size={16} /> {progress !== null ? `Bild wird gelesen … ${Math.round(progress * 100)} %` : 'Bild vom 1080 auslesen'}</Button>
        {info && <p role="status" className={cn('rounded-xl border px-3 py-2 text-sm', info.tone === 'ok' ? 'border-success/40' : 'border-warning/40 bg-warning-soft')}>{info.text}</p>}

        <div>
          <div className={cn(GRID, 'mb-1.5 text-xs font-medium text-fg-2')}><span>#</span>{COLS.map((x) => <span key={x.key} className="leading-tight">{x.label} <span className="block font-normal text-fg-3">{x.unit}</span></span>)}<span /></div>
          <ul className="space-y-1.5">
            {rows.map((r, i) => {
              const no = rows.slice(0, i + 1).filter((x) => x.set === r.set).length
              return (
                <li key={i}>
                  {no === 1 && new Set(rows.map((x) => x.set)).size > 1 && <div className="pb-1 pt-2 text-xs font-medium text-fg-2">Serie {r.set}</div>}
                  <div className={GRID}>
                    <span className="num text-sm text-fg-3">{no}</span>
                    {COLS.map((x) => (
                      <Input
                        key={x.key}
                        aria-label={`${x.label} Lauf ${i + 1}`}
                        aria-description={r.check.includes(x.key) ? 'Bitte prüfen' : undefined}
                        inputMode="decimal"
                        className={cn('num px-1.5 text-center', r.check.includes(x.key) && 'border-warning bg-warning-soft')}
                        value={r[x.key]}
                        onChange={(e) => setCell(i, x.key, e.target.value)}
                        onBlur={() => (x.key === 'time' || x.key === 'speed') && hundredths(r[x.key]) !== r[x.key] && setCell(i, x.key, hundredths(r[x.key]))}
                      />
                    ))}
                    <button type="button" aria-label={`Lauf ${i + 1} entfernen`} disabled={rows.length === 1} className="flex h-10 items-center justify-center rounded-lg text-fg-3 hover:text-fg disabled:opacity-30" onClick={() => setRows(rows.filter((_, k) => k !== i))}><X size={16} /></button>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={rows.length >= 60} onClick={() => { const l = rows[rows.length - 1]; setRows([...rows, { ...l, time: '', speed: '', split: NO_SPLIT, check: [] }]) }}><Plus size={14} /> Lauf</Button>
            <Button size="sm" disabled={rows.length >= 60} onClick={() => { const l = rows[rows.length - 1]; setRows([...rows, { ...l, set: l.set + 1, time: '', speed: '', split: NO_SPLIT, check: [] }]) }}><Plus size={14} /> Serie</Button>
            {error && <p className="text-xs text-danger" role="alert">{error}</p>}
          </div>
        </div>
        {c && runs.length > 0 && c.otherLoad > 0 && <p className="text-sm text-warning">{c.otherLoad === runs.length ? 'Alle Läufe' : `${c.otherLoad} von ${runs.length} Läufen`} mit anderem Gewicht als im Plan.</p>}
        <Field label="Notiz">{(id) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="z. B. Start noch zu hoch" />}</Field>
        <p className="text-xs text-fg-3">Das Bild wird nur auf diesem Gerät gelesen und nicht gespeichert. Leere Läufe werden weggelassen.</p>
      </div>
    </Dialog>
  )
}
