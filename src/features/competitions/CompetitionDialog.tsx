import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Chips'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/Form'
import { deleteCompetition, saveCompetition } from '@/database/coaching'
import { weightOptions } from '@/features/throwing/helpers'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { Competition } from '@/types/entities'
import { IMPORTANCE_LABEL } from './labels'

export function CompetitionDialog({ competition: c, onClose }: { competition: Competition | null; onClose: () => void }) {
  const { athlete, settings, today } = useAppData()
  const { run, busy } = useAsyncAction()
  const [name, setName] = useState(c?.name ?? '')
  const [date, setDate] = useState(c?.localDate ?? '')
  const [time, setTime] = useState(c?.startTime ?? '')
  const [location, setLocation] = useState(c?.location ?? '')
  const [env, setEnv] = useState(c?.environment ?? 'outdoor')
  const [importance, setImportance] = useState(c?.importance ?? 'regular')
  const [weight, setWeight] = useState(c?.shotWeightG ?? settings.competitionShotWeightG)
  const [cancelled, setCancelled] = useState(c?.status === 'cancelled')
  const [placement, setPlacement] = useState(c?.placement?.toString() ?? '')
  const [goals, setGoals] = useState(c?.goals ?? '')
  const [notes, setNotes] = useState(c?.notes ?? '')
  const [confirm, setConfirm] = useState(false)

  const save = () =>
    run(async () => {
      if (!athlete) throw new Error('Kein Athletenprofil')
      await saveCompetition({
        id: c?.id, athleteId: athlete.id, name, localDate: date, startTime: time || null, location: location.trim() || null, environment: env, importance, shotWeightG: weight,
        status: cancelled ? 'cancelled' : date < today ? 'completed' : 'planned', placement: placement ? Number(placement) : null, goals: goals.trim() || null, notes: notes.trim() || null,
      })
      onClose()
    }, 'Wettkampf gespeichert')

  return (
    <Dialog
      open
      onClose={onClose}
      title={c ? 'Wettkampf bearbeiten' : 'Neuer Wettkampf'}
      footer={
        <>
          {c && (
            <Button variant="danger-outline" className="mr-auto" disabled={busy} onClick={() => (confirm ? run(async () => { await deleteCompetition(c.id); onClose() }, 'Wettkampf gelöscht') : setConfirm(true))}>
              <Trash2 size={16} /> {confirm ? 'Wirklich löschen' : 'Löschen'}
            </Button>
          )}
          <Button onClick={onClose}>Abbrechen</Button>
          <Button variant="primary" disabled={busy || !name.trim() || !date} onClick={save}>Speichern</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Landesmeisterschaft Halle" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Datum">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="Uhrzeit (optional)">{(id) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
        </div>
        <Field label="Ort">{(id) => <Input id={id} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Stadt, Halle oder Stadion" />}</Field>
        <Segmented ariaLabel="Halle oder Freiluft" options={[{ value: 'indoor', label: 'Halle' }, { value: 'outdoor', label: 'Freiluft' }]} value={env} onChange={setEnv} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bedeutung">
            {(id) => (
              <Select id={id} value={importance} onChange={(e) => setImportance(e.target.value as Competition['importance'])}>
                {Object.entries(IMPORTANCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Kugelgewicht">
            {(id) => (
              <Select id={id} value={weight} onChange={(e) => setWeight(Number(e.target.value))}>
                {weightOptions(settings, weight).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Ziel (optional)">{(id) => <Input id={id} value={goals} onChange={(e) => setGoals(e.target.value)} placeholder="z. B. sicherer erster Versuch" />}</Field>
        <Field label="Notizen (optional)">{(id) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="z. B. Meldeschluss, Anreise" />}</Field>
        {c && (
          <div className="flex flex-wrap items-end gap-4">
            {date && date <= today && <Field label="Platzierung (optional)" className="w-40">{(id) => <Input id={id} inputMode="numeric" value={placement} onChange={(e) => setPlacement(e.target.value.replace(/\D/g, '').slice(0, 3))} />}</Field>}
            <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} /> Abgesagt</label>
          </div>
        )}
      </div>
    </Dialog>
  )
}
