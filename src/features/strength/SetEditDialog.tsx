import { useEffect, useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Form'
import { deleteStrengthSet, restoreStrengthSet, updateStrengthSet } from '@/database/strength'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { useToast } from '@/components/ui/Toast'
import type { StrengthSet } from '@/types/entities'
import { fmtMps } from '@/utils/units'
import { parseSetFields, type VelocityMode } from './setInput'
import { RepVelocityInputs, VelocityModePicker } from './VelocityInput'

const str = (n: number | null) => (n === null ? '' : n.toLocaleString('de-DE', { maximumFractionDigits: 2 }))

export function SetEditDialog({ set, exerciseName, onClose }: { set: StrengthSet | null; exerciseName: string; onClose: () => void }) {
  const { run, busy } = useAsyncAction()
  const toast = useToast()
  const [kg, setKg] = useState('')
  const [reps, setReps] = useState('')
  const [mode, setMode] = useState<VelocityMode>('reps')
  const [repVels, setRepVels] = useState<string[]>([])
  const [vel, setVel] = useState('')
  const [vl, setVl] = useState('')
  const [notes, setNotes] = useState('')
  useEffect(() => {
    if (!set) return
    setKg(str(set.loadG / 1000))
    setReps(String(set.reps))
    setMode(set.repVelocitiesMps ? 'reps' : set.meanVelocityMps !== null || set.velocityLossPct !== null ? 'mean' : 'off')
    setRepVels((set.repVelocitiesMps ?? []).map((v) => (v === null ? '' : fmtMps(v))))
    setVel(set.meanVelocityMps === null ? '' : fmtMps(set.meanVelocityMps))
    setVl(str(set.velocityLossPct))
    setNotes(set.notes ?? '')
  }, [set])
  const parsed = parseSetFields({ kg, reps, mode, repVels, vel, vl })

  return (
    <Dialog
      open={!!set}
      onClose={onClose}
      title={set ? `${exerciseName} · Satz ${set.setNo}` : ''}
      footer={
        <>
          <Button
            variant="danger-outline"
            disabled={busy}
            className="mr-auto"
            onClick={() =>
              run(async () => {
                if (!set) return
                const removed = await deleteStrengthSet(set.id)
                onClose()
                if (removed) toast.show(`Satz ${removed.setNo} gelöscht`, { tone: 'info', action: { label: 'Rückgängig', onClick: () => void restoreStrengthSet(removed) } })
              })
            }
          >
            Löschen
          </Button>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button
            variant="primary"
            disabled={busy || !parsed.ok}
            onClick={() =>
              run(async () => {
                if (!set || !parsed.ok) return
                await updateStrengthSet(set.id, { ...parsed.value, notes: notes.trim() || null })
                onClose()
              }, 'Satz gespeichert')
            }
          >
            Speichern
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Gewicht (kg)" error={parsed.errors.kg}>{(id) => <Input id={id} inputMode="decimal" className="num" value={kg} onChange={(e) => setKg(e.target.value)} />}</Field>
        <Field label="Wiederholungen" error={parsed.errors.reps}>{(id) => <Input id={id} inputMode="numeric" className="num" value={reps} onChange={(e) => setReps(e.target.value.replace(/[^\d]/g, ''))} />}</Field>
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-fg-2">
          Geschwindigkeit (m/s) <VelocityModePicker value={mode} onChange={setMode} />
        </div>
        {mode === 'reps' && <div className="col-span-2"><RepVelocityInputs count={Number(reps) || 0} values={repVels} onChange={setRepVels} error={parsed.errors.repVels} targets={null} /></div>}
        {mode === 'mean' && <Field label="Ø Geschwindigkeit (m/s)" error={parsed.errors.vel}>{(id) => <Input id={id} inputMode="decimal" className="num" value={vel} onChange={(e) => setVel(e.target.value)} placeholder="optional" />}</Field>}
        {mode === 'mean' && <Field label="Geschwindigkeitsverlust (%)" error={parsed.errors.vl}>{(id) => <Input id={id} inputMode="decimal" className="num" value={vl} onChange={(e) => setVl(e.target.value)} placeholder="optional" />}</Field>}
        <Field label="Notiz" className="col-span-2">{(id) => <Input id={id} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="optional" />}</Field>
      </div>
    </Dialog>
  )
}
