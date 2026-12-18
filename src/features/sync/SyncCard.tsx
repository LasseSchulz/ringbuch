import { useState } from 'react'
import { Field, Input } from '@/components/ui/Form'
import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { changePassword, deleteCloudCopy, signOut, syncAvailable, syncNow, takeOverCloud, uploadAgain } from '@/services/sync/manager'
import type { SyncProblem } from '@/services/sync/engine'
import { fmtDateTime } from '@/utils/dates'
import { SignInForm } from './SignInForm'
import { useSync } from './useSync'

const PROBLEM: Record<SyncProblem, string> = {
  'other-profile': 'Auf diesem Gerät ist ein anderes Profil eingerichtet als in der Cloud. Es wurde nichts verändert.',
  wiped: 'Die Cloud-Kopie wurde von einem anderen Gerät gelöscht. Die Daten auf diesem Gerät sind noch da.',
  'app-outdated': 'Ein anderes Gerät nutzt schon eine neuere Version. Aktualisiere die App hier, dann geht der Abgleich weiter.',
}

type Confirm = 'takeover' | 'delete'

export function SyncCard() {
  const { settings, trainer } = useAppData()
  const sync = useSync()
  const { run, busy } = useAsyncAction()
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [pw, setPw] = useState<string | null>(null)
  if (!syncAvailable()) return null
  const working = busy || sync.busy

  return (
    <Card>
      <CardHeader title={trainer ? 'Trainerkonto' : 'Geräteabgleich'} subtitle={trainer ? 'Neue Trainingsdaten kommen automatisch. Offline siehst du den letzten Stand.' : 'Dieselben Daten auf iPhone und MacBook. Offline geht alles weiter.'} />
      <CardBody className="space-y-3 text-sm">
        {!sync.signedIn ? (
          <SignInForm />
        ) : (
          <>
            <p className="flex items-start gap-2 text-fg-2" role="status">
              {sync.problem ? <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" /> : sync.error ? <CloudOff size={16} className="mt-0.5 shrink-0 text-warning" /> : sync.busy || !sync.lastSyncAt ? <RefreshCw size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" />}
              <span>
                {sync.problem ? PROBLEM[sync.problem] : sync.error ?? (sync.lastSyncAt ? `Zuletzt abgeglichen: ${fmtDateTime(sync.lastSyncAt, settings.timeZone)}` : 'Wird abgeglichen …')}
              </span>
            </p>
            {sync.email && <p className="break-all text-fg-3">Angemeldet als {sync.email}</p>}
            <div className="flex flex-wrap gap-2">
              {!sync.problem && <Button disabled={working} onClick={() => run(syncNow)}><RefreshCw size={16} /> Jetzt abgleichen</Button>}
              {(sync.problem === 'other-profile' || (trainer && sync.problem === 'wiped')) && <Button disabled={working} onClick={() => setConfirm('takeover')}>Daten aus der Cloud übernehmen …</Button>}
              {!trainer && sync.problem === 'wiped' && <Button disabled={working} onClick={() => run(uploadAgain)}>Von diesem Gerät neu hochladen</Button>}
              {sync.problem === 'app-outdated' && <Button onClick={() => location.reload()}>App neu laden</Button>}
              <Button disabled={busy} onClick={() => run(signOut, trainer ? undefined : 'Abgemeldet. Deine Daten bleiben auf diesem Gerät.')}>Abmelden</Button>
              <Button disabled={busy} onClick={() => setPw('')}>Passwort ändern</Button>
              {!sync.problem && !trainer && <Button variant="danger-outline" disabled={working} onClick={() => setConfirm('delete')}>Cloud-Kopie löschen …</Button>}
            </div>
            {trainer && <p className="text-xs text-fg-3">Beim Abmelden werden die Daten des Athleten von diesem Gerät entfernt.</p>}
          </>
        )}
      </CardBody>
      <Dialog
        open={pw !== null}
        onClose={() => setPw(null)}
        size="sm"
        title="Passwort ändern"
        footer={<><Button onClick={() => setPw(null)}>Abbrechen</Button><Button variant="primary" disabled={busy || (pw ?? '').length < 8} onClick={() => run(async () => { await changePassword(pw ?? ''); setPw(null) }, 'Passwort geändert')}>Speichern</Button></>}
      >
        <Field label="Neues Passwort" hint="Mindestens 8 Zeichen">{(id) => <Input id={id} type="password" autoComplete="new-password" value={pw ?? ''} onChange={(e) => setPw(e.target.value)} />}</Field>
      </Dialog>
      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm === 'delete' ? 'Cloud-Kopie löschen?' : 'Daten auf diesem Gerät ersetzen?'}
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Abbrechen</Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                const action = confirm
                setConfirm(null)
                void (action === 'delete' ? run(deleteCloudCopy, 'Cloud-Kopie gelöscht, Abgleich beendet') : run(takeOverCloud))
              }}
            >
              {confirm === 'delete' ? 'Cloud-Kopie löschen' : 'Ersetzen'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-fg-2">
          {confirm === 'delete'
            ? 'Deine Daten auf dem Server werden gelöscht und der Abgleich endet. Auf deinen Geräten bleibt alles erhalten.'
            : 'Alles, was nur auf diesem Gerät gespeichert ist, geht verloren und wird durch die Daten aus der Cloud ersetzt. Erstelle vorher unten ein Backup, wenn du unsicher bist.'}
        </p>
      </Dialog>
    </Card>
  )
}
