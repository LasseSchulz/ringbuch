import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Form'
import { startOver } from '@/database/repositories'
import { useSync } from '@/features/sync/useSync'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { syncNow } from '@/services/sync/manager'

const WORD = 'NEUSTART'

/** Empties the training data everywhere, accounts and trainer access stay. */
export function StartOverCard({ onBackup }: { onBackup: () => void }) {
  const d = useAppData()
  const sync = useSync()
  const { run, busy } = useAsyncAction()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const counts = [
    [d.sessions.length, 'Stoßeinheiten'], [d.strengthSessions.length, 'Krafteinheiten'], [d.sprintSessions.length, 'Sprinttage'], [d.jumpTests.length, 'Sprungtests'],
    [d.competitions.length, 'Wettkämpfe'], [d.plans.length, 'Trainingspläne'], [d.coachNotes.length, 'Trainernotizen'], [d.checkIns.length, 'Kurz-Checks'],
  ].filter(([n]) => Number(n) > 0)
  const blocked = sync.signedIn && (sync.problem !== null || sync.error !== null)
  const close = () => { setOpen(false); setText('') }
  return (
    <Card className="border-danger/40">
      <CardHeader title="Neu anfangen" subtitle="Löscht alle Trainingsdaten und Pläne. Konten, Trainerzugang, Profil, Saisons, Übungen und Einstellungen bleiben." />
      <CardBody>
        <Button variant="danger-outline" disabled={counts.length === 0} onClick={() => { void syncNow(); setOpen(true) }}><RotateCcw size={16} /> Neu anfangen …</Button>
        {counts.length === 0 && <p className="mt-2 text-xs text-fg-3">Es gibt keine Trainingsdaten.</p>}
      </CardBody>
      <Dialog
        open={open}
        onClose={close}
        title="Alle Trainingsdaten löschen?"
        size="sm"
        footer={
          <>
            <Button onClick={close}>Abbrechen</Button>
            <Button variant="danger" disabled={busy || blocked || text.trim().toUpperCase() !== WORD} onClick={() => run(async () => { await startOver(); close(); await syncNow() }, 'Alle Trainingsdaten gelöscht')}>Endgültig löschen</Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-fg-2">
          <p>Gelöscht wird:</p>
          <ul className="num list-disc pl-5">{counts.map(([n, l]) => <li key={l}><span className="font-medium text-fg">{n}</span> {l}</li>)}</ul>
          <p>{sync.signedIn ? 'Das gilt auch in der Cloud, auf deinen anderen Geräten und bei deinem Trainer.' : 'Dieses Gerät ist nicht angemeldet. Gelöscht wird nur hier.'} Das kann nicht rückgängig gemacht werden, nur ein Backup bringt die Daten zurück.</p>
          <Button size="sm" onClick={onBackup}>Vorher Backup erstellen</Button>
          {blocked && <p className="text-warning" role="alert">Der Abgleich funktioniert gerade nicht. Lösche erst, wenn oben „Zuletzt abgeglichen“ steht, sonst bleiben Daten auf anderen Geräten übrig.</p>}
          <Field label={`Tippe ${WORD} zur Bestätigung`}>{(id) => <Input id={id} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCapitalize="characters" />}</Field>
        </div>
      </Dialog>
    </Card>
  )
}
