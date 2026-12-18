import { useState } from 'react'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { useApplyTheme } from '@/hooks/useTheme'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Field, Input, Select } from '@/components/ui/Form'
import { Segmented } from '@/components/ui/Chips'
import { Badge, PageHeader } from '@/components/ui/misc'
import { deleteSeason, saveSeason, updateAthlete, updateSettings } from '@/database/repositories'
import type { LabeledOption, Season } from '@/types/entities'
import { fmtDate } from '@/utils/dates'
import { fmtKg, parseKg } from '@/utils/units'
import { APP_VERSION } from '@/services/backup'

export function SettingsPage() {
  const { settings, athlete, seasons, throws, trainer } = useAppData()
  const { run } = useAsyncAction()
  useApplyTheme(settings.theme)
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title="Einstellungen" />
      <div className="grid gap-4 md:grid-cols-2">
        {!trainer && <ProfileCard />}
        <Card>
          <CardHeader title="Darstellung & Allgemein" />
          <CardBody className="space-y-4">
            <div>
              <div className="mb-1.5 text-xs font-medium text-fg-2">Theme</div>
              <Segmented ariaLabel="Theme" options={[{ value: 'dark', label: 'Dunkel' }, { value: 'light', label: 'Hell' }, { value: 'system', label: 'System' }]} value={settings.theme} onChange={(v) => run(() => updateSettings({ theme: v }))} />
            </div>
            {!trainer && <><Field label="Zeitzone für Trainingstage" hint="Bestimmt, zu welchem Tag eine Einheit zählt">
              {(id) => (
                <Select id={id} value={settings.timeZone} onChange={(e) => run(() => updateSettings({ timeZone: e.target.value }))}>
                  {['Europe/Berlin', 'Europe/London', 'Europe/Lisbon', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'Australia/Sydney'].map((z) => <option key={z}>{z}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Backup-Erinnerung" hint="Hinweis auf dem Dashboard, wenn das letzte Backup älter ist">
              {(id) => (
                <Select id={id} value={settings.backupReminderDays} onChange={(e) => run(() => updateSettings({ backupReminderDays: Number(e.target.value) }))}>
                  {[[3, 'nach 3 Tagen'], [7, 'nach 7 Tagen'], [14, 'nach 14 Tagen'], [30, 'nach 30 Tagen'], [0, 'aus']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              )}
            </Field>
            </>}
            <p className="text-xs text-fg-3">Sprache: Deutsch · Einheiten: m, kg, m/s, W · Datumsformat TT.MM.JJJJ</p>
          </CardBody>
        </Card>
      </div>

      {!trainer && <><SeasonsCard seasons={seasons} athleteId={athlete?.id ?? ''} />
      <WeightsCard usedWeights={new Set(throws.map((t) => t.shotWeightG))} />

      <div className="grid gap-4 md:grid-cols-2">
        <OptionsCard title="Techniken" subtitle="Kennzahlen werden pro Technik getrennt" options={settings.techniques} onChange={(o) => run(() => updateSettings({ techniques: o }))} prefix="tech" />
        <OptionsCard title="Trainingsarten" subtitle="„Wettkampf“ zählt für offizielle PB/SB" options={settings.sessionTypes} onChange={(o) => run(() => updateSettings({ sessionTypes: o }))} prefix="type" />
        <OptionsCard title="Technik-Schlagworte" subtitle="Für Schwerpunkte und einzelne Stöße" options={settings.techniqueTags} onChange={(o) => run(() => updateSettings({ techniqueTags: o }))} prefix="tag" />
        <FoulReasonsCard />
      </div></>}

      <Card>
        <CardHeader title="Über RINGBUCH" />
        <CardBody className="space-y-2 text-sm text-fg-2">
          <p>Version {APP_VERSION}</p>
          <p>Keine Tracker, keine Werbung. Ohne Geräteabgleich bleiben alle Daten auf diesem Gerät.</p>
          <p>Auswertungen sind Entscheidungsunterstützung und ersetzen weder Trainer noch ärztliche oder physiotherapeutische Beurteilung.</p>
        </CardBody>
      </Card>
    </div>
  )
}

function ProfileCard() {
  const { athlete } = useAppData()
  const { run } = useAsyncAction()
  const [name, setName] = useState(athlete?.name ?? '')
  const [club, setClub] = useState(athlete?.club ?? '')
  const [birth, setBirth] = useState(athlete?.birthYear?.toString() ?? '')
  if (!athlete) return null
  const by = birth === '' ? null : Number(birth)
  const dirty = name !== athlete.name || club !== (athlete.club ?? '') || by !== athlete.birthYear
  return (
    <Card>
      <CardHeader title="Athletenprofil" />
      <CardBody className="space-y-3">
        <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Verein (optional)">{(id) => <Input id={id} value={club} onChange={(e) => setClub(e.target.value)} />}</Field>
          <Field label="Jahrgang (optional)">{(id) => <Input id={id} inputMode="numeric" value={birth} onChange={(e) => setBirth(e.target.value.replace(/\D/g, '').slice(0, 4))} />}</Field>
        </div>
        <Button variant="primary" size="sm" disabled={!dirty || !name.trim()} onClick={() => run(() => updateAthlete(athlete.id, { name: name.trim(), club: club.trim() || null, birthYear: by }), 'Profil gespeichert')}>Speichern</Button>
      </CardBody>
    </Card>
  )
}

function SeasonsCard({ seasons, athleteId }: { seasons: Season[]; athleteId: string }) {
  const { run } = useAsyncAction()
  const [edit, setEdit] = useState<Partial<Season> | null>(null)
  const [del, setDel] = useState<Season | null>(null)
  const valid = edit && edit.name?.trim() && edit.startDate && edit.endDate && edit.endDate >= edit.startDate
  return (
    <Card>
      <CardHeader title="Saisons" subtitle="Grundlage für Saisonbestleistungen und Zeitfilter" action={<Button size="sm" onClick={() => setEdit({ name: '', startDate: '', endDate: '', peakDate: null })}><Plus size={14} /> Saison</Button>} />
      <CardBody>
        {seasons.length === 0 ? <p className="text-sm text-fg-2">Noch keine Saison angelegt.</p> : (
          <ul className="divide-y divide-line">
            {[...seasons].reverse().map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5 text-sm">
                <div className="flex-1">
                  <div className="font-medium">{s.name}</div>
                  <div className="text-xs text-fg-2">{fmtDate(s.startDate)} – {fmtDate(s.endDate)}{s.peakDate && ` · Höhepunkt ${fmtDate(s.peakDate)}`}</div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setEdit(s)} aria-label={`${s.name} bearbeiten`}><Pencil size={14} /></Button>
                <Button variant="ghost" size="sm" onClick={() => setDel(s)} aria-label={`${s.name} löschen`}><Trash2 size={14} /></Button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      <Dialog
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit?.id ? 'Saison bearbeiten' : 'Neue Saison'}
        footer={<><Button onClick={() => setEdit(null)}>Abbrechen</Button><Button variant="primary" disabled={!valid} onClick={() => run(async () => { await saveSeason({ id: edit!.id, athleteId, name: edit!.name!.trim(), startDate: edit!.startDate!, endDate: edit!.endDate!, peakDate: edit!.peakDate || null }); setEdit(null) }, 'Saison gespeichert')}>Speichern</Button></>}
      >
        {edit && (
          <div className="space-y-3">
            <Field label="Name">{(id) => <Input id={id} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="z. B. Saison 2027" />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Beginn">{(id) => <Input id={id} type="date" value={edit.startDate ?? ''} onChange={(e) => setEdit({ ...edit, startDate: e.target.value })} />}</Field>
              <Field label="Ende" error={edit.startDate && edit.endDate && edit.endDate < edit.startDate ? 'Ende vor Beginn' : null}>{(id) => <Input id={id} type="date" value={edit.endDate ?? ''} onChange={(e) => setEdit({ ...edit, endDate: e.target.value })} />}</Field>
            </div>
            <Field label="Saisonhöhepunkt (optional)">{(id) => <Input id={id} type="date" value={edit.peakDate ?? ''} onChange={(e) => setEdit({ ...edit, peakDate: e.target.value || null })} />}</Field>
          </div>
        )}
      </Dialog>
      <ConfirmDialog open={del !== null} onClose={() => setDel(null)} danger title="Saison löschen?" description="Nur die Saison-Definition wird gelöscht. Einheiten und Stöße bleiben erhalten." confirmLabel="Löschen" onConfirm={() => run(() => deleteSeason(del!.id))} />
    </Card>
  )
}

function WeightsCard({ usedWeights }: { usedWeights: Set<number> }) {
  const { settings } = useAppData()
  const { run } = useAsyncAction()
  const [input, setInput] = useState('')
  const g = parseKg(input)
  return (
    <Card>
      <CardHeader title="Kugelgewichte" subtitle="Auswahl im Live-Modus · WK = Wettkampfgewicht" />
      <CardBody className="space-y-4">
        <ul className="flex flex-wrap gap-2">
          {settings.shotWeightsG.map((w) => (
            <li key={w} className="num flex h-9 items-center gap-1 rounded-full border border-line bg-surface-2 pl-3.5 pr-1 text-sm">
              {fmtKg(w)}
              {w === settings.competitionShotWeightG ? <Badge tone="accent" className="mr-2 ml-1">WK</Badge> : (
                <>
                  <button className="rounded-full px-2 py-1 text-[11px] text-fg-3 hover:text-accent" onClick={() => run(() => updateSettings({ competitionShotWeightG: w }), `${fmtKg(w)} ist jetzt Wettkampfgewicht`)} title="Als Wettkampfgewicht festlegen">WK</button>
                  <button className="rounded-full p-1.5 text-fg-3 hover:text-danger disabled:opacity-30" disabled={settings.shotWeightsG.length <= 1} onClick={() => run(() => updateSettings({ shotWeightsG: settings.shotWeightsG.filter((x) => x !== w) }))} aria-label={`${fmtKg(w)} entfernen`} title={usedWeights.has(w) ? 'Bereits verwendet – bestehende Stöße bleiben erhalten' : 'Entfernen'}>
                    <X size={14} />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input aria-label="Neues Gewicht in kg" placeholder="z. B. 7,5" inputMode="decimal" value={input} onChange={(e) => setInput(e.target.value)} className="max-w-[160px]" />
          <Button disabled={g === null || settings.shotWeightsG.includes(g)} onClick={() => run(async () => { await updateSettings({ shotWeightsG: [...settings.shotWeightsG, g!].sort((a, b) => a - b) }); setInput('') })}><Plus size={14} /> kg hinzufügen</Button>
        </div>
      </CardBody>
    </Card>
  )
}

function OptionsCard({ title, subtitle, options, onChange, prefix }: { title: string; subtitle: string; options: LabeledOption[]; onChange: (o: LabeledOption[]) => void; prefix: string }) {
  const [label, setLabel] = useState('')
  const [renaming, setRenaming] = useState<{ key: string; label: string } | null>(null)
  const add = () => {
    const l = label.trim()
    if (!l || options.some((o) => o.label.toLowerCase() === l.toLowerCase())) return
    onChange([...options, { key: `${prefix}_${Date.now().toString(36)}`, label: l, builtin: false }])
    setLabel('')
  }
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <CardBody className="space-y-3">
        <ul className="divide-y divide-line">
          {options.map((o) => (
            <li key={o.key} className="flex items-center gap-2 py-1.5 text-sm">
              {renaming?.key === o.key ? (
                <>
                  <Input value={renaming.label} onChange={(e) => setRenaming({ ...renaming, label: e.target.value })} className="h-8" aria-label="Neuer Name" autoFocus onKeyDown={(e) => { if (e.key === 'Enter' && renaming.label.trim()) { onChange(options.map((x) => (x.key === o.key ? { ...x, label: renaming.label.trim() } : x))); setRenaming(null) } }} />
                  <Button size="sm" variant="primary" disabled={!renaming.label.trim()} onClick={() => { onChange(options.map((x) => (x.key === o.key ? { ...x, label: renaming.label.trim() } : x))); setRenaming(null) }}>OK</Button>
                </>
              ) : (
                <>
                  <span className={`flex-1 ${o.archived ? 'text-fg-3 line-through' : ''}`}>{o.label}</span>
                  {!o.builtin && <Badge>eigene</Badge>}
                  <Button variant="ghost" size="sm" onClick={() => setRenaming({ key: o.key, label: o.label })} aria-label={`${o.label} umbenennen`}><Pencil size={13} /></Button>
                  <Button variant="ghost" size="sm" disabled={!o.archived && options.filter((x) => !x.archived).length <= 1} onClick={() => onChange(options.map((x) => (x.key === o.key ? { ...x, archived: !x.archived } : x)))} aria-label={o.archived ? `${o.label} reaktivieren` : `${o.label} ausblenden`} title={o.archived ? 'Reaktivieren' : 'Ausblenden (bestehende Daten bleiben erhalten)'}>
                    {o.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input aria-label={`Neue(n) ${title} hinzufügen`} placeholder="Neu hinzufügen …" value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <Button onClick={add} disabled={!label.trim()} aria-label="Hinzufügen"><Plus size={14} /></Button>
        </div>
      </CardBody>
    </Card>
  )
}

function FoulReasonsCard() {
  const { settings } = useAppData()
  const { run } = useAsyncAction()
  const [v, setV] = useState('')
  return (
    <Card>
      <CardHeader title="Gründe für ungültige Versuche" subtitle="Schnellauswahl nach einem ungültigen Stoß" />
      <CardBody className="space-y-3">
        <ul className="flex flex-wrap gap-2">
          {settings.foulReasons.map((r) => (
            <li key={r} className="flex h-8 items-center gap-1 rounded-full border border-line bg-surface-2 pl-3 pr-1 text-xs">
              {r}
              <button className="rounded-full p-1 text-fg-3 hover:text-danger" onClick={() => run(() => updateSettings({ foulReasons: settings.foulReasons.filter((x) => x !== r) }))} aria-label={`${r} entfernen`}><X size={12} /></button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input aria-label="Neuer Grund" placeholder="Neuer Grund …" value={v} onChange={(e) => setV(e.target.value)} />
          <Button disabled={!v.trim() || settings.foulReasons.includes(v.trim())} onClick={() => run(async () => { await updateSettings({ foulReasons: [...settings.foulReasons, v.trim()] }); setV('') })} aria-label="Hinzufügen"><Plus size={14} /></Button>
        </div>
      </CardBody>
    </Card>
  )
}
