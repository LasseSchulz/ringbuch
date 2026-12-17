import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { ChipMulti, ChipSelect, ScalePicker, Segmented } from '@/components/ui/Chips'
import { Field, FieldLabel, Input, Textarea } from '@/components/ui/Form'
import { deleteThrow, updateThrow } from '@/database/repositories'
import type { AppSettings, Scale5, Throw, ThrowStatus } from '@/types/entities'
import { parseDistance, fmtM } from '@/utils/units'
import { sanitizeUrl } from '@/utils/url'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { activeOptions, weightOptions } from './helpers'
import { FEEL_LABEL } from '@/i18n/labels'

export function ThrowEditDialog({ t, settings, onClose }: { t: Throw | null; settings: AppSettings; onClose: () => void }) {
  const { run, busy } = useAsyncAction()
  const [dist, setDist] = useState('')
  const [status, setStatus] = useState<ThrowStatus>('valid')
  const [weight, setWeight] = useState(7260)
  const [tech, setTech] = useState('')
  const [reason, setReason] = useState<string | null>(null)
  const [feel, setFeel] = useState<number | null>(null)
  const [tags, setTags] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const [video, setVideo] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!t) return
    setDist(t.distanceCm === null ? '' : fmtM(t.distanceCm))
    setStatus(t.status)
    setWeight(t.shotWeightG)
    setTech(t.technique)
    setReason(t.foulReason)
    setFeel(t.feel)
    setTags(t.tags)
    setNotes(t.notes ?? '')
    setVideo(t.videoUrl ?? '')
    setConfirmDelete(false)
  }, [t])

  if (!t) return <Dialog open={false} onClose={onClose} title="" />

  const parsed = dist.trim() === '' ? null : parseDistance(dist)
  const distError = status === 'valid' && dist.trim() === '' ? 'Gültiger Stoß braucht eine Weite.' : parsed && !parsed.ok ? parsed.error : null
  const videoError = video.trim() !== '' && !sanitizeUrl(video) ? 'Nur http(s)-Links sind erlaubt.' : null

  const save = () =>
    run(async () => {
      await updateThrow(t.id, {
        status,
        distanceCm: status === 'skipped' ? null : parsed && parsed.ok ? parsed.cm : null,
        shotWeightG: weight,
        technique: tech,
        foulReason: status === 'foul' ? reason : null,
        feel: feel as Scale5 | null,
        tags,
        notes: notes.trim() || null,
        videoUrl: sanitizeUrl(video),
      })
      onClose()
    }, 'Versuch aktualisiert')

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Versuch ${t.attemptNo} bearbeiten`}
      footer={
        confirmDelete ? (
          <>
            <span className="mr-auto self-center text-sm text-fg-2">Versuch endgültig löschen?</span>
            <Button onClick={() => setConfirmDelete(false)}>Abbrechen</Button>
            <Button variant="danger" onClick={() => run(async () => { await deleteThrow(t.id); onClose() }, 'Versuch gelöscht')}>Löschen</Button>
          </>
        ) : (
          <>
            <Button variant="danger-outline" className="mr-auto" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={15} /> Löschen
            </Button>
            <Button onClick={onClose}>Abbrechen</Button>
            <Button variant="primary" disabled={busy || !!distError || !!videoError} onClick={save}>Speichern</Button>
          </>
        )
      }
    >
      <div className="space-y-5">
        <Segmented ariaLabel="Status" options={[{ value: 'valid', label: 'Gültig' }, { value: 'foul', label: 'Ungültig' }, { value: 'skipped', label: 'Ausgelassen' }]} value={status} onChange={setStatus} />
        {status !== 'skipped' && (
          <Field label={status === 'foul' ? 'Gemessene Weite (optional)' : 'Weite (m)'} error={distError}>
            {(id) => <Input id={id} inputMode="decimal" value={dist} onChange={(e) => setDist(e.target.value)} placeholder="18,42" className="num text-lg" />}
          </Field>
        )}
        {status === 'foul' && (
          <div>
            <FieldLabel>Grund</FieldLabel>
            <ChipSelect size="sm" ariaLabel="Grund" options={settings.foulReasons.map((r) => ({ value: r, label: r }))} value={reason} onChange={(v) => setReason(v === reason ? null : v)} />
          </div>
        )}
        <div>
          <FieldLabel>Kugelgewicht</FieldLabel>
          <ChipSelect size="sm" ariaLabel="Kugelgewicht" options={weightOptions(settings, weight)} value={weight} onChange={setWeight} />
        </div>
        <div>
          <FieldLabel>Technik</FieldLabel>
          <ChipSelect size="sm" ariaLabel="Technik" options={activeOptions(settings.techniques, tech).map((o) => ({ value: o.key, label: o.label }))} value={tech} onChange={setTech} />
        </div>
        <div>
          <FieldLabel>Gefühl</FieldLabel>
          <ScalePicker ariaLabel="Gefühl" min={1} max={5} value={feel} onChange={setFeel} labels={FEEL_LABEL} />
        </div>
        <div>
          <FieldLabel>Technik-Tags</FieldLabel>
          <ChipMulti size="sm" ariaLabel="Technik-Tags" options={activeOptions(settings.techniqueTags).map((o) => ({ value: o.key, label: o.label }))} values={tags} onChange={setTags} />
        </div>
        <Field label="Notiz">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="z. B. linker Arm zu früh offen" />}</Field>
        <Field label="Video-Link" error={videoError} hint="Externer Link, z. B. Google Drive oder YouTube (nicht gelistet)">
          {(id) => <Input id={id} type="url" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://…" />}
        </Field>
      </div>
    </Dialog>
  )
}
