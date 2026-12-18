import { useState } from 'react'
import { ClipboardPaste, Trash2 } from 'lucide-react'
import { CHECK_KEYS, parseHealthSleep, type CheckKey, type SleepNight } from '@/analytics/recovery'
import { Button } from '@/components/ui/Button'
import { ScalePicker } from '@/components/ui/Chips'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FieldLabel, Input, Textarea } from '@/components/ui/Form'
import { deleteCheckIn, saveCheckIn } from '@/database/checkIns'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { DailyCheckIn, Scale5 } from '@/types/entities'
import { fmtDate } from '@/utils/dates'
import { HealthGuide } from './HealthGuide'
import { CHECK_LABEL, fmtSleep } from './labels'

type Scores = Record<CheckKey, Scale5 | null>
const digits = (s: string) => s.replace(/[^\d]/g, '').slice(0, 2)
const nightOf = (c: DailyCheckIn | undefined): SleepNight | null =>
  c?.sleepSource === 'health' && c.sleepMin !== null && c.sleepFrom && c.sleepTo ? { sleepMin: c.sleepMin, deepMin: c.deepMin, remMin: c.remMin, awakeMin: c.awakeMin, from: c.sleepFrom, to: c.sleepTo } : null

/** Opens the check of a day; an existing one is edited. */
export function CheckInDialog({ date: startDate, onClose }: { date: string; onClose: () => void }) {
  const { athlete, checkIns, today } = useAppData()
  const first = checkIns.find((c) => c.localDate === startDate)
  const { run, busy } = useAsyncAction()
  const [date, setDate] = useState(startDate)
  const [hours, setHours] = useState('')
  const [mins, setMins] = useState('')
  const [night, setNight] = useState<SleepNight | null>(null)
  const [scores, setScores] = useState<Scores>({ sleepQuality: null, bodyFeel: null, soreness: null, mood: null, stress: null })
  const [notes, setNotes] = useState('')
  const [loaded, setLoaded] = useState<string | null>(null)
  const [paste, setPaste] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [guide, setGuide] = useState(false)
  const [confirm, setConfirm] = useState(false)

  const showSleep = (min: number | null) => {
    setHours(min === null ? '' : String(Math.floor(min / 60)))
    setMins(min === null ? '' : String(min % 60))
  }
  const load = (d: string, c: DailyCheckIn | undefined) => {
    setLoaded(d)
    showSleep(c?.sleepMin ?? null)
    setNight(nightOf(c))
    setScores({ sleepQuality: c?.sleepQuality ?? null, bodyFeel: c?.bodyFeel ?? null, soreness: c?.soreness ?? null, mood: c?.mood ?? null, stress: c?.stress ?? null })
    setNotes(c?.notes ?? '')
  }
  if (loaded === null) load(startDate, first)
  const changeDate = (d: string) => {
    setDate(d)
    setPaste(null)
    setError(null)
    if (d && d <= today) load(d, checkIns.find((c) => c.localDate === d))
  }

  const take = (text: string) => {
    const n = parseHealthSleep(text, date)
    if (!n) {
      setPaste(text.slice(0, 20_000))
      setError(text.trim() ? `In diesem Text steht kein Schlaf, der am ${fmtDate(date)} geendet hat. Starte zuerst den Kurzbefehl.` : 'Die Zwischenablage ist leer. Starte zuerst den Kurzbefehl.')
      return
    }
    setNight(n)
    showSleep(n.sleepMin)
    setPaste(null)
    setError(null)
  }
  const onPaste = async () => {
    try {
      take(await navigator.clipboard.readText())
    } catch {
      setPaste('')
      setError('Der Browser gibt die Zwischenablage nicht frei. Füge den Text hier ein.')
    }
  }

  const typed = hours !== '' || mins !== ''
  const sleepMin = typed ? Number(hours || 0) * 60 + Number(mins || 0) : null
  const sleepError = Number(mins || 0) > 59 ? 'Minuten zwischen 0 und 59' : sleepMin !== null && sleepMin > 1200 ? 'Höchstens 20 Stunden' : null
  const health = night && night.sleepMin === sleepMin ? night : null
  const empty = sleepMin === null && CHECK_KEYS.every((k) => scores[k] === null) && !notes.trim()
  const exists = checkIns.some((c) => c.localDate === date)

  const save = () =>
    run(async () => {
      if (!athlete) throw new Error('Kein Athletenprofil')
      await saveCheckIn({
        athleteId: athlete.id, localDate: date, sleepMin, deepMin: health?.deepMin ?? null, remMin: health?.remMin ?? null, awakeMin: health?.awakeMin ?? null,
        sleepFrom: health?.from ?? null, sleepTo: health?.to ?? null, sleepSource: sleepMin === null ? null : health ? 'health' : 'manual', ...scores, notes: notes.trim() || null,
      })
      onClose()
    }, 'Kurz-Check gespeichert')

  if (guide) return <HealthGuide onClose={() => setGuide(false)} />
  return (
    <Dialog
      open
      onClose={onClose}
      title="Kurz-Check"
      description="Alles ist freiwillig. Nur du siehst diese Angaben, dein Trainer nicht."
      footer={
        confirm ? (
          <>
            <span className="mr-auto self-center text-sm text-fg-2">Kurz-Check löschen?</span>
            <Button onClick={() => setConfirm(false)}>Abbrechen</Button>
            <Button variant="danger" onClick={() => run(async () => { await deleteCheckIn(date); onClose() }, 'Kurz-Check gelöscht')}>Löschen</Button>
          </>
        ) : (
          <>
            {exists && <Button variant="danger-outline" className="mr-auto" aria-label="Kurz-Check löschen" onClick={() => setConfirm(true)}><Trash2 size={15} /></Button>}
            <Button onClick={onClose}>Abbrechen</Button>
            <Button variant="primary" disabled={busy || empty || !!sleepError || !date || date > today} onClick={save}>Speichern</Button>
          </>
        )
      }
    >
      <div className="space-y-5">
        <Field label="Tag">{(id) => <Input id={id} type="date" max={today} value={date} onChange={(e) => changeDate(e.target.value)} />}</Field>
        <div className="space-y-2">
          <FieldLabel>Schlaf</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="Schlaf Stunden" inputMode="numeric" className="num w-16 text-center" placeholder="7" value={hours} onChange={(e) => setHours(digits(e.target.value))} />
            <span className="text-sm text-fg-2">Std.</span>
            <Input aria-label="Schlaf Minuten" inputMode="numeric" className="num w-16 text-center" placeholder="30" value={mins} onChange={(e) => setMins(digits(e.target.value))} />
            <span className="text-sm text-fg-2">Min.</span>
            <Button onClick={onPaste}><ClipboardPaste size={15} /> Schlaf einfügen</Button>
          </div>
          {sleepError && <p className="text-xs text-danger" role="alert">{sleepError}</p>}
          {health && <p className="num text-xs text-fg-2" role="status">Aus Apple Health: {health.from}–{health.to} Uhr{health.deepMin !== null && ` · Tief ${fmtSleep(health.deepMin)}`}{health.remMin !== null && ` · REM ${fmtSleep(health.remMin)}`}{!!health.awakeMin && ` · wach ${fmtSleep(health.awakeMin)}`}</p>}
          {error && <p className="text-xs text-warning" role="alert">{error}</p>}
          {paste !== null && <Textarea aria-label="Text aus dem Kurzbefehl" rows={3} value={paste} onChange={(e) => (parseHealthSleep(e.target.value, date) ? take(e.target.value) : setPaste(e.target.value))} placeholder="Hier einfügen" />}
          <button type="button" className="text-xs text-accent" onClick={() => setGuide(true)}>So kommt der Schlaf von der Apple Watch hierher</button>
        </div>
        {CHECK_KEYS.map((k) => (
          <div key={k}>
            <FieldLabel>{CHECK_LABEL[k].title}</FieldLabel>
            <ScalePicker ariaLabel={CHECK_LABEL[k].title} min={1} max={5} value={scores[k]} onChange={(v) => setScores({ ...scores, [k]: v as Scale5 | null })} labels={CHECK_LABEL[k].values} />
          </div>
        ))}
        <Field label="Notiz">{(id) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="z. B. spät gegessen, Halskratzen" />}</Field>
      </div>
    </Dialog>
  )
}
