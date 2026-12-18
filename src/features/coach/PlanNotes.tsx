import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/Form'
import { Badge } from '@/components/ui/misc'
import { deleteCoachNote, saveCoachNote } from '@/database/coaching'
import { exerciseName } from '@/features/plan/format'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { CoachNote, TrainingPlan } from '@/types/entities'
import { addDays, fmtDateShort, isoWeek, startOfIsoWeek } from '@/utils/dates'
import { NoteText } from './NoteView'

function weeksOf(plan: TrainingPlan): string[] {
  const out: string[] = []
  for (let w = startOfIsoWeek(plan.startDate); w <= plan.endDate && out.length < 60; w = addDays(w, 7)) out.push(w)
  return out
}
const weekLabel = (w: string) => `KW ${isoWeek(w).week} · ${fmtDateShort(w)} – ${fmtDateShort(addDays(w, 6))}`

/** Notes for the weeks and exercises of a plan. They appear in the daily plan and in the weight room. */
export function PlanNotes({ plan }: { plan: TrainingPlan }) {
  const { coachNotes, exercises, today, trainer } = useAppData()
  const [edit, setEdit] = useState<Partial<CoachNote> | null>(null)
  const weeks = weeksOf(plan)
  const thisWeek = startOfIsoWeek(today)
  const exIds = [...new Set(plan.days.flatMap((d) => d.blocks.flatMap((b) => b.strengthItems.map((i) => i.exerciseId))))]
  const exNotes = coachNotes
    .filter((n) => n.exerciseId !== null && (n.weekStart ? weeks.includes(n.weekStart) : n.planId === plan.id))
    .sort((a, b) => (a.weekStart ?? '').localeCompare(b.weekStart ?? '') || exerciseName(exercises, a.exerciseId!).localeCompare(exerciseName(exercises, b.exerciseId!), 'de'))

  return (
    <Card className="mb-5">
      <CardHeader title="Notizen zu Wochen und Übungen" subtitle={trainer ? 'Dein Athlet sieht sie im Tagesplan und beim Krafttraining.' : 'Erscheinen in deinem Tagesplan und beim Krafttraining.'} />
      <ul>
        {weeks.map((w, i) => {
          const notes = coachNotes.filter((n) => n.exerciseId === null && n.weekStart === w)
          return (
            <li key={w} className="flex items-start gap-3 border-t border-line px-4 py-2.5 text-sm sm:px-5">
              <div className="w-36 shrink-0">
                <div className="font-medium">Woche {i + 1} {w === thisWeek && <Badge tone="accent">aktuell</Badge>}</div>
                <div className="num text-xs text-fg-2">{weekLabel(w)}</div>
              </div>
              <div className="min-w-0 flex-1 space-y-1">{notes.length ? notes.map((n) => <div key={n.id}><NoteText note={n} /></div>) : <span className="text-fg-3">Keine Notiz</span>}</div>
              <Button variant="ghost" size="icon" aria-label={`Notiz Woche ${i + 1} ${notes.length ? 'bearbeiten' : 'anlegen'}`} onClick={() => setEdit(notes[0] ?? { weekStart: w, exerciseId: null })}>{notes.length ? <Pencil size={16} /> : <Plus size={16} />}</Button>
            </li>
          )
        })}
        {exNotes.map((n) => (
          <li key={n.id} className="flex items-start gap-3 border-t border-line px-4 py-2.5 text-sm sm:px-5">
            <div className="w-36 shrink-0">
              <div className="font-medium">{exerciseName(exercises, n.exerciseId!)}</div>
              <div className="num text-xs text-fg-2">{n.weekStart ? weekLabel(n.weekStart) : 'ganzer Block'}</div>
            </div>
            <div className="min-w-0 flex-1"><NoteText note={n} /></div>
            <Button variant="ghost" size="icon" aria-label={`Notiz ${exerciseName(exercises, n.exerciseId!)} bearbeiten`} onClick={() => setEdit(n)}><Pencil size={16} /></Button>
          </li>
        ))}
      </ul>
      {exIds.length > 0 && (
        <div className="border-t border-line p-4 sm:px-5">
          <Button size="sm" onClick={() => setEdit({ exerciseId: exIds[0], weekStart: null })}><Plus size={15} /> Notiz zu einer Übung</Button>
        </div>
      )}
      {edit && <NoteDialog key={edit.id ?? 'new'} plan={plan} weeks={weeks} exIds={exIds} note={edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}

function NoteDialog({ plan, weeks, exIds, note, onClose }: { plan: TrainingPlan; weeks: string[]; exIds: string[]; note: Partial<CoachNote>; onClose: () => void }) {
  const { exercises } = useAppData()
  const { run, busy } = useAsyncAction()
  const [exerciseId, setExerciseId] = useState(note.exerciseId ?? null)
  const [week, setWeek] = useState(note.weekStart ?? '')
  const [deload, setDeload] = useState(note.deload ?? false)
  const [pct, setPct] = useState(note.loadPct?.toString() ?? '')
  const [text, setText] = useState(note.text ?? '')
  const isExercise = exerciseId !== null
  const choices = exerciseId && !exIds.includes(exerciseId) ? [exerciseId, ...exIds] : exIds

  return (
    <Dialog
      open
      onClose={onClose}
      title={isExercise ? 'Notiz zu einer Übung' : `Notiz zur Woche ${weeks.indexOf(week) + 1}`}
      description={isExercise ? undefined : week && weekLabel(week)}
      footer={
        <>
          {note.id && <Button variant="danger-outline" className="mr-auto" disabled={busy} onClick={() => run(async () => { await deleteCoachNote(note.id!); onClose() }, 'Notiz gelöscht')}><Trash2 size={16} /> Löschen</Button>}
          <Button onClick={onClose}>Abbrechen</Button>
          <Button
            variant="primary"
            disabled={busy || (!text.trim() && !deload && !pct)}
            onClick={() =>
              run(async () => {
                await saveCoachNote({ id: note.id, athleteId: plan.athleteId, planId: plan.id, weekStart: week || null, exerciseId, deload: !isExercise && deload, loadPct: pct ? Number(pct) : null, text })
                onClose()
              }, 'Notiz gespeichert')
            }
          >
            Speichern
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {isExercise && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Übung">{(id) => <Select id={id} value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}>{choices.map((e) => <option key={e} value={e}>{exerciseName(exercises, e)}</option>)}</Select>}</Field>
            <Field label="Gilt für">{(id) => <Select id={id} value={week} onChange={(e) => setWeek(e.target.value)}><option value="">den ganzen Block</option>{weeks.map((w, i) => <option key={w} value={w}>Woche {i + 1} ({weekLabel(w)})</option>)}</Select>}</Field>
          </div>
        )}
        {!isExercise && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={deload} onChange={(e) => setDeload(e.target.checked)} /> Deload-Woche</label>}
        <Field label="Gewicht in % vom üblichen (optional)" className="max-w-xs">{(id) => <Input id={id} inputMode="numeric" value={pct} onChange={(e) => setPct(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="z. B. 80" />}</Field>
        <Field label="Text">{(id) => <Textarea id={id} rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={isExercise ? 'z. B. Tiefe sauber halten, lieber 5 kg weniger' : 'z. B. Gewichte um 20 % reduzieren, Geschwindigkeit hoch halten'} />}</Field>
      </div>
    </Dialog>
  )
}
