import { useEffect, useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { ScalePicker } from '@/components/ui/Chips'
import { Field, FieldLabel, Input, Textarea } from '@/components/ui/Form'
import { ReflectionFields, reflectionText, reflectionValue } from '@/components/shared/Reflection'
import { completeStrengthSession, updateStrengthSession } from '@/database/strength'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { StrengthSession } from '@/types/entities'
import { RPE_LABEL } from '@/i18n/labels'
import { fmtNum } from '@/utils/units'

/** Finish a running weight-room session, or edit the details of a finished one. */
export function StrengthFinishDialog({ open, session, onClose, onDone }: { open: boolean; session: StrengthSession; onClose: () => void; onDone: () => void }) {
  const { run, busy } = useAsyncAction()
  const [duration, setDuration] = useState('')
  const [rpe, setRpe] = useState<number | null>(session.rpe)
  const [notes, setNotes] = useState(session.notes ?? '')
  const [reflection, setReflection] = useState(() => reflectionText(session))
  const [date, setDate] = useState(session.localDate)
  const finishing = session.status === 'active'

  useEffect(() => {
    if (!open) return
    const mins = Math.round((Date.now() - new Date(session.startedAt).getTime()) / 60000)
    setDuration(session.durationMin !== null ? String(session.durationMin) : finishing && mins > 0 && mins <= 600 ? String(mins) : '')
    setRpe(session.rpe)
    setNotes(session.notes ?? '')
    setReflection(reflectionText(session))
    setDate(session.localDate)
  }, [open, session, finishing])

  const dur = duration.trim() === '' ? null : Number(duration)
  const durError = dur !== null && (!Number.isInteger(dur) || dur < 0 || dur > 600) ? 'Ganze Minuten zwischen 0 und 600' : null
  const load = dur !== null && rpe !== null && !durError ? dur * rpe : null

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={finishing ? 'Krafteinheit abschließen' : 'Krafteinheit bearbeiten'}
      description="Alle Angaben sind optional und später änderbar."
      footer={
        <>
          <Button onClick={onClose}>Zurück</Button>
          <Button
            variant="primary"
            disabled={busy || !!durError || !date}
            onClick={() =>
              run(async () => {
                const input = { durationMin: dur, rpe, notes: notes.trim() || null, ...reflectionValue(reflection) }
                if (finishing) {
                  if (date !== session.localDate) await updateStrengthSession(session.id, { localDate: date })
                  await completeStrengthSession(session.id, input)
                } else await updateStrengthSession(session.id, { ...input, localDate: date })
                onDone()
              }, 'Krafteinheit gespeichert')
            }
          >
            {finishing ? 'Abschließen' : 'Speichern'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Datum">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="Dauer (Minuten)" error={durError}>
            {(id) => <Input id={id} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, ''))} className="num" />}
          </Field>
        </div>
        <div>
          <FieldLabel>Anstrengung (RPE 0–10)</FieldLabel>
          <ScalePicker ariaLabel="RPE" min={0} max={10} value={rpe} onChange={setRpe} labels={RPE_LABEL} />
          <p className="text-xs text-fg-3">Trainingsbelastung (sRPE = RPE × Minuten): <span className="num font-medium text-fg-2">{load === null ? 'fehlt' : fmtNum(load)}</span></p>
        </div>
        <ReflectionFields value={reflection} onChange={setReflection} />
        <Field label="Notizen">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Wie ging es? Auffälligkeiten?" />}</Field>
      </div>
    </Dialog>
  )
}
