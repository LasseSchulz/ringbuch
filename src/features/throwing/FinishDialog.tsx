import { useEffect, useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { ChipSelect, ScalePicker } from '@/components/ui/Chips'
import { Field, FieldLabel, Input, Textarea } from '@/components/ui/Form'
import { ReflectionFields, reflectionText, reflectionValue } from '@/components/shared/Reflection'
import type { AppSettings, Scale5, TrainingSession } from '@/types/entities'
import { completeSession } from '@/database/repositories'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { FocusPicker } from './FocusPicker'
import { activeOptions } from './helpers'
import { QUALITY_LABEL, RPE_LABEL } from '@/i18n/labels'
import { fmtNum } from '@/utils/units'

export function FinishDialog({ open, session, settings, onClose, onDone }: { open: boolean; session: TrainingSession; settings: AppSettings; onClose: () => void; onDone: () => void }) {
  const { run, busy } = useAsyncAction()
  const [duration, setDuration] = useState('')
  const [rpe, setRpe] = useState<number | null>(session.rpe)
  const [quality, setQuality] = useState<number | null>(session.quality)
  const [type, setType] = useState(session.type)
  const [focus, setFocus] = useState<string[]>(session.focusTags)
  const [notes, setNotes] = useState(session.notes ?? '')
  const [reflection, setReflection] = useState(() => reflectionText(session))

  useEffect(() => {
    if (!open) return
    setFocus(session.focusTags)
    setType(session.type)
    const mins = Math.round((Date.now() - new Date(session.startedAt).getTime()) / 60000)
    setDuration(session.durationMin !== null ? String(session.durationMin) : mins > 0 && mins <= 600 ? String(mins) : '')
  }, [open, session])

  const dur = duration.trim() === '' ? null : Number(duration)
  const durError = dur !== null && (!Number.isInteger(dur) || dur < 0 || dur > 600) ? 'Ganze Minuten zwischen 0 und 600' : null
  const load = dur !== null && rpe !== null && !durError ? dur * rpe : null

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Einheit abschließen"
      description="Alle Angaben sind optional und später änderbar."
      footer={
        <>
          <Button onClick={onClose}>Zurück</Button>
          <Button
            variant="primary"
            disabled={busy || !!durError}
            onClick={() =>
              run(async () => {
                await completeSession(session.id, { durationMin: dur, rpe, quality: quality as Scale5 | null, focusTags: focus, type, notes, ...reflectionValue(reflection) })
                onDone()
              }, 'Einheit gespeichert')
            }
          >
            Abschließen
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="Dauer (Minuten)" error={durError} hint="Vorschlag aus Start- und Endzeit">
          {(id) => <Input id={id} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, ''))} className="num" />}
        </Field>
        <div>
          <FieldLabel>Anstrengung (RPE 0–10)</FieldLabel>
          <ScalePicker ariaLabel="RPE" min={0} max={10} value={rpe} onChange={setRpe} labels={RPE_LABEL} />
          <p className="text-xs text-fg-3">Trainingsbelastung (sRPE = RPE × Minuten): <span className="num font-medium text-fg-2">{load === null ? 'fehlt' : fmtNum(load)}</span></p>
        </div>
        <div>
          <FieldLabel>Trainingsqualität</FieldLabel>
          <ScalePicker ariaLabel="Trainingsqualität" min={1} max={5} value={quality} onChange={setQuality} labels={QUALITY_LABEL} />
        </div>
        <div>
          <FieldLabel>Trainingsart</FieldLabel>
          <ChipSelect size="sm" ariaLabel="Trainingsart" options={activeOptions(settings.sessionTypes, type).map((o) => ({ value: o.key, label: o.label }))} value={type} onChange={setType} />
        </div>
        <FocusPicker settings={settings} values={focus} onChange={setFocus} />
        <ReflectionFields value={reflection} onChange={setReflection} />
        <Field label="Notizen">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Alles andere, z. B. woran du weiter arbeiten willst" />}</Field>
      </div>
    </Dialog>
  )
}
