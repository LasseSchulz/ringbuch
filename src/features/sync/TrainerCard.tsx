import { useState } from 'react'
import { UserRound } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Form'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { addTrainer, removeTrainer, type TrainerAccess } from '@/services/sync/manager'
import { useSync } from './useSync'

export const SETUP_URL = 'https://github.com/LasseSchulz/ringbuch/blob/main/supabase/setup.sql'

/** The athlete gives and takes away the access of the trainer. */
export function TrainerCard() {
  const { trainer } = useAppData()
  const sync = useSync()
  const { run, busy } = useAsyncAction()
  const [email, setEmail] = useState('')
  const [remove, setRemove] = useState<TrainerAccess | null>(null)
  if (!sync.signedIn || trainer || sync.trainer || sync.problem) return null
  if (sync.serverOutdated) {
    return (
      <Card>
        <CardHeader title="Trainerzugang" />
        <CardBody className="text-sm text-fg-2">Für den Trainerzugang muss deine Datenbank einmal aktualisiert werden: den Inhalt <a href={SETUP_URL} target="_blank" rel="noopener noreferrer" className="text-accent">dieser Datei</a> in Supabase im SQL Editor ausführen. Deine Daten bleiben dabei erhalten.</CardBody>
      </Card>
    )
  }
  if (!sync.trainers) return null
  return (
    <Card>
      <CardHeader title="Trainerzugang" subtitle="Dein Trainer sieht deine Trainingsdaten, aber nicht Schlaf und Kurz-Check. Ändern kann er nur Pläne, Wettkämpfe, Notizen und Übungen." />
      <CardBody className="space-y-4 text-sm">
        {sync.trainers.map((t) => (
          <div key={t.id} className="flex items-center gap-3">
            <UserRound size={18} className="shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1 break-all">{t.email}</span>
            <Button size="sm" variant="danger-outline" disabled={busy} onClick={() => setRemove(t)}>Zugang beenden</Button>
          </div>
        ))}
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await addTrainer(email); setEmail('') }, 'Trainer freigeschaltet') }}>
          <Field label="E-Mail des Trainers" hint="Das Konto legst du vorher in Supabase unter Authentication → Users an.">{(id) => <Input id={id} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required />}</Field>
          <Button type="submit" disabled={busy || !email.trim()}>Trainer freischalten</Button>
        </form>
      </CardBody>
      <ConfirmDialog
        open={remove !== null}
        onClose={() => setRemove(null)}
        danger
        title="Trainerzugang beenden?"
        description="Dein Trainer sieht ab sofort keine neuen Daten mehr. Die Kopie auf seinem Gerät wird entfernt, sobald es wieder online ist. Pläne, Wettkämpfe und Notizen von ihm bleiben bei dir."
        confirmLabel="Zugang beenden"
        onConfirm={() => run(() => removeTrainer(remove!.id), 'Zugang beendet')}
      />
    </Card>
  )
}
