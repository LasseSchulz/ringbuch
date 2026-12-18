import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FlaskConical, HardDrive, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Form'
import { Segmented } from '@/components/ui/Chips'
import { PageHeader } from '@/components/ui/misc'
import { analyzeBackup, backupFileName, createBackup, isStoragePersisted, requestPersistentStorage, restoreBackup, type BackupAnalysis, type RestoreMode } from '@/services/backup'
import { sessionsToCsv, throwsToCsv } from '@/services/csvExport'
import { updateSettings } from '@/database/repositories'
import { BACKUP_TABLES, getDb, setDataMode } from '@/database/db'
import { downloadText } from '@/utils/csv'
import { fmtDateTime } from '@/utils/dates'
import { fmtNum } from '@/utils/units'
import { TrainerCard } from '@/features/sync/TrainerCard'
import { StartOverCard } from './StartOverCard'
import { SyncCard } from '@/features/sync/SyncCard'
import { useSync } from '@/features/sync/useSync'
import { signOut } from '@/services/sync/manager'

const TABLE_LABEL: Record<string, string> = { settings: 'Einstellungen', athletes: 'Profile', seasons: 'Saisons', sessions: 'Einheiten', throws: 'Stöße', plans: 'Trainingspläne', exercises: 'Übungen', strengthSessions: 'Krafteinheiten', strengthSets: 'Kraftsätze', jumpTests: 'Sprungtests', sprintSessions: 'Sprinteinheiten', checkIns: 'Kurz-Checks', competitions: 'Wettkämpfe', coachNotes: 'Notizen' }

export function DataPage() {
  const { settings, sessions, throws, mode, today, trainer } = useAppData()
  const { run, busy } = useAsyncAction()
  const sync = useSync()
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [analysis, setAnalysis] = useState<BackupAnalysis | null>(null)
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge')
  const [wipeOpen, setWipeOpen] = useState(false)
  const [wipeText, setWipeText] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const refreshStorage = async () => {
    setPersisted(await isStoragePersisted())
    const e = await navigator.storage?.estimate?.()
    if (e?.usage !== undefined && e.quota !== undefined) setUsage({ usage: e.usage, quota: e.quota })
  }
  useEffect(() => {
    void refreshStorage()
  }, [])

  const inRange = (d: string) => (!from || d >= from) && (!to || d <= to)
  const rangeSuffix = from || to ? `_${from || 'anfang'}_${to || today}` : ''

  const backup = () =>
    run(async () => {
      const b = await createBackup()
      downloadText(backupFileName(), JSON.stringify(b, null, 1), 'application/json')
      if (mode === 'real') await updateSettings({ lastBackupAt: new Date().toISOString() })
    }, 'Backup heruntergeladen')

  const onFile = async (f: File | undefined) => {
    if (!f) return
    if (f.size > 100 * 1024 * 1024) {
      setAnalysis({ ok: false, errors: ['Datei ist größer als 100 MB.'], file: null, counts: {}, duplicates: {}, conflicts: {}, exportedAt: null })
      return
    }
    setAnalysis(await analyzeBackup(await f.text()))
    if (fileRef.current) fileRef.current.value = ''
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title={trainer ? 'Konto und Export' : 'Datenverwaltung'} subtitle={trainer ? 'Du siehst die Daten deines Athleten. Sie liegen auf diesem Gerät und in seinem Supabase-Projekt.' : sync.signedIn ? 'Deine Trainingsdaten gehören dir. Sie liegen auf deinen Geräten und in deinem Supabase-Projekt.' : 'Deine Trainingsdaten gehören dir. Sie liegen ausschließlich lokal in diesem Browser – es wird nichts übertragen.'} />

      <SyncCard />
      <TrainerCard />

      {!trainer && <><Card className="border-warning/40">
        <CardBody className="flex gap-3 pt-4">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-warning" />
          <div className="text-sm text-fg-2">
            <p className="font-semibold text-fg">{sync.signedIn ? 'Der Abgleich ersetzt kein Backup: gelöschte Einträge verschwinden auf allen Geräten.' : 'Lokale Speicherung heißt: du bist für Backups verantwortlich.'}</p>
            <p className="mt-1">Browserdaten löschen, Geräteverlust, eine Speicherbereinigung des Systems oder (auf iOS) wochenlange Nichtnutzung im Browser können lokal gespeicherte Daten löschen. Erstelle regelmäßig ein Backup und bewahre es z. B. in deiner Cloud oder auf einem zweiten Gerät auf. Als installierte App (Home-Bildschirm) ist der Speicher stabiler.</p>
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="Speicher" subtitle="IndexedDB in diesem Browser" />
          <CardBody className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              {persisted ? <ShieldCheck size={16} className="text-success" /> : <HardDrive size={16} className="text-fg-2" />}
              {persisted === null ? 'Persistenz-Status nicht verfügbar' : persisted ? 'Dauerhafter Speicher aktiv' : 'Speicher kann vom Browser geräumt werden'}
            </div>
            {usage && <p className="num text-fg-2">Belegt: {fmtNum(usage.usage / 1024 / 1024, 1)} MB von ca. {fmtNum(usage.quota / 1024 / 1024 / 1024, 1)} GB</p>}
            <p className="num text-fg-2">{sessions.length} Einheiten · {throws.length} Stöße</p>
            {persisted === false && (
              <Button size="sm" onClick={() => run(async () => { const r = await requestPersistentStorage(); await refreshStorage(); if (!r) throw new Error('Der Browser hat dauerhaften Speicher (noch) nicht gewährt. Installiere die App oder nutze sie regelmäßig.') }, 'Dauerhafter Speicher gewährt')}>
                Dauerhaften Speicher anfordern
              </Button>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Backup" subtitle="Vollständige Sicherung aller Daten als JSON" />
          <CardBody className="space-y-3 text-sm">
            <p className="flex items-center gap-2 text-fg-2">
              {settings.lastBackupAt ? <CheckCircle2 size={16} className="text-success" /> : <AlertTriangle size={16} className="text-warning" />}
              {settings.lastBackupAt ? `Letztes Backup: ${fmtDateTime(settings.lastBackupAt, settings.timeZone)}` : 'Noch kein Backup erstellt'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={busy} onClick={backup}><Download size={16} /> Backup erstellen</Button>
              <Button onClick={() => fileRef.current?.click()}><Upload size={16} /> Wiederherstellen</Button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
            </div>
          </CardBody>
        </Card>
      </div>

      </>}

      <Card>
        <CardHeader title="CSV-Export" subtitle="Für Excel, Numbers oder Google Sheets (Semikolon, Dezimalkomma, UTF-8)" />
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-fg-2">Zeitraum (optional):</span>
            <Input type="date" aria-label="Von" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-auto" />
            <span className="text-fg-3">–</span>
            <Input type="date" aria-label="Bis" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-auto" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={throws.length === 0} onClick={() => downloadText(`ringbuch-stoesse${rangeSuffix}.csv`, throwsToCsv(throws.filter((t) => inRange(t.localDate)), sessions, settings))}>
              <Download size={16} /> Stöße
            </Button>
            <Button disabled={sessions.length === 0} onClick={() => downloadText(`ringbuch-einheiten${rangeSuffix}.csv`, sessionsToCsv(sessions.filter((s) => inRange(s.localDate)), throws, settings))}>
              <Download size={16} /> Einheiten
            </Button>
          </div>
          <p className="text-xs text-fg-3">Einzelne Einheiten exportierst du in der Detailansicht. Excel-Export mit mehreren Tabellenblättern folgt mit Phase 2.</p>
        </CardBody>
      </Card>

      {!trainer && <><Card>
        <CardHeader title="Demo-Modus" subtitle="Synthetische Beispieldaten in einer separaten Datenbank" />
        <CardBody className="flex flex-wrap items-center gap-3 text-sm">
          <FlaskConical size={18} className="text-fg-2" />
          <span className="flex-1 text-fg-2">{mode === 'demo' ? 'Aktiv. Deine echten Daten sind unverändert und kommen beim Beenden zurück.' : 'Zum Ausprobieren aller Ansichten mit mehreren Monaten Beispieldaten. Echte Daten bleiben unberührt.'}</span>
          <Button onClick={() => { setDataMode(mode === 'demo' ? 'real' : 'demo'); location.reload() }}>{mode === 'demo' ? 'Demo beenden' : 'Demo starten'}</Button>
        </CardBody>
      </Card>

      <StartOverCard onBackup={() => void backup()} />

      <Card className="border-danger/40">
        <CardHeader title={sync.signedIn ? 'Dieses Gerät leeren' : 'Alle Daten löschen'} subtitle={mode === 'demo' ? 'Löscht die Demo-Datenbank' : 'Löscht alle Einheiten, Stöße, Saisons und Einstellungen auf diesem Gerät'} />
        <CardBody>
          <Button variant="danger-outline" onClick={() => setWipeOpen(true)}><Trash2 size={16} /> Daten löschen …</Button>
        </CardBody>
      </Card></>}

      <Dialog
        open={analysis !== null}
        onClose={() => setAnalysis(null)}
        title="Backup wiederherstellen"
        description={analysis?.exportedAt ? `Backup vom ${fmtDateTime(analysis.exportedAt, settings.timeZone)}` : undefined}
        footer={
          <>
            <Button onClick={() => setAnalysis(null)}>Abbrechen</Button>
            <Button
              variant={restoreMode === 'replace' ? 'danger' : 'primary'}
              disabled={!analysis?.ok || busy}
              onClick={() =>
                run(async () => {
                  if (!analysis?.file) return
                  const r = await restoreBackup(analysis.file, restoreMode)
                  setAnalysis(null)
                  return r
                }, 'Backup wiederhergestellt')
              }
            >
              {restoreMode === 'replace' ? 'Alles ersetzen' : 'Zusammenführen'}
            </Button>
          </>
        }
      >
        {analysis && (
          <div className="space-y-4 text-sm">
            {!analysis.ok ? (
              <div className="rounded-lg border border-danger/40 bg-danger-soft p-3">
                <p className="font-semibold text-danger">Backup kann nicht wiederhergestellt werden</p>
                <ul className="mt-1 list-disc pl-5 text-fg-2">{analysis.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            ) : (
              <>
                <table className="w-full">
                  <thead><tr className="text-xs text-fg-3"><th className="py-1 text-left font-medium">Bereich</th><th className="py-1 text-right font-medium">Im Backup</th><th className="py-1 text-right font-medium">Schon vorhanden</th><th className="py-1 text-right font-medium">Abweichend</th></tr></thead>
                  <tbody>
                    {BACKUP_TABLES.filter((t) => (analysis.counts[t] ?? 0) > 0).map((t) => (
                      <tr key={t} className="border-t border-line">
                        <td className="py-1.5">{TABLE_LABEL[t] ?? t}</td>
                        <td className="num py-1.5 text-right">{analysis.counts[t]}</td>
                        <td className="num py-1.5 text-right">{analysis.duplicates[t] ?? 0}</td>
                        <td className={`num py-1.5 text-right ${(analysis.conflicts[t] ?? 0) > 0 ? 'text-warning' : ''}`}>{analysis.conflicts[t] ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Segmented ariaLabel="Modus" options={[{ value: 'merge', label: 'Zusammenführen' }, { value: 'replace', label: 'Alles ersetzen' }]} value={restoreMode} onChange={setRestoreMode} />
                <p className="text-fg-2">
                  {restoreMode === 'merge'
                    ? 'Neue Einträge werden ergänzt. Bei abweichenden Einträgen gewinnt jeweils die zuletzt geänderte Version. Nichts wird gelöscht.'
                    : 'Achtung: Alle aktuellen Daten auf diesem Gerät werden gelöscht und durch das Backup ersetzt. Erstelle vorher ein Backup, wenn du unsicher bist.'}
                  {restoreMode === 'replace' && sync.signedIn && ' Beim nächsten Abgleich kommen neuere Daten aus der Cloud wieder dazu.'}
                </p>
              </>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        open={wipeOpen}
        onClose={() => { setWipeOpen(false); setWipeText('') }}
        title="Wirklich alle Daten löschen?"
        size="sm"
        footer={
          <>
            <Button onClick={() => { setWipeOpen(false); setWipeText('') }}>Abbrechen</Button>
            <Button
              variant="danger"
              disabled={wipeText !== 'LÖSCHEN'}
              onClick={() => run(async () => {
                // First end the sync, otherwise the empty database would count as deletions on all devices.
                if (sync.signedIn) await signOut()
                const db = getDb()
                await db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear() })
                localStorage.removeItem('ringbuch.season')
                location.reload()
              })}
            >
              Endgültig löschen
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-fg-2">
          <p>{sync.signedIn ? 'Dies löscht die Daten nur auf diesem Gerät und meldet dich ab. Die Cloud-Kopie und deine anderen Geräte bleiben unverändert. Noch nicht abgeglichene Änderungen gehen verloren.' : 'Dies kann nicht rückgängig gemacht werden. Nur ein vorher erstelltes Backup kann die Daten wiederherstellen.'}</p>
          <p>Tippe <span className="font-mono font-semibold text-fg">LÖSCHEN</span> zur Bestätigung:</p>
          <Input aria-label="Bestätigung" value={wipeText} onChange={(e) => setWipeText(e.target.value)} autoComplete="off" />
        </div>
      </Dialog>
    </div>
  )
}

