import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ChipSelect } from '@/components/ui/Chips'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FieldLabel, Input, Textarea } from '@/components/ui/Form'
import { bestOf, JUMP_TYPE_LABEL, metricValue, rsi } from '@/analytics/jumps'
import { mean } from '@/analytics/stats'
import { deleteJumpTest, saveJumpTest } from '@/database/jumps'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { JumpAttempt, JumpTest, JumpType } from '@/types/entities'
import { fmtNum, parseDecimal } from '@/utils/units'

interface Row {
  height: string
  contact: string
  /** Values of an imported attempt that are not editable here. */
  base: JumpAttempt | null
}

const emptyRow = (): Row => ({ height: '', contact: '', base: null })
const text = (v: number | null | undefined) => (v == null ? '' : v.toLocaleString('de-DE', { maximumFractionDigits: 1, useGrouping: false }))

function toAttempt(r: Row, dj: boolean): JumpAttempt {
  const heightCm = parseDecimal(r.height) ?? null
  const contactMs = dj ? parseDecimal(r.contact) ?? null : null
  const unchanged = r.base && r.base.heightCm === heightCm && r.base.contactMs === contactMs
  if (unchanged) return r.base as JumpAttempt
  return { heightCm, contactMs, rsi: dj ? rsi(heightCm, contactMs) : null, heightImpulseCm: r.base?.heightImpulseCm ?? null, maxForceN: r.base?.maxForceN ?? null, relForcePct: r.base?.relForcePct ?? null, flagged: r.base?.flagged ?? false }
}

export function JumpEditDialog({ test, athleteId, today, defaults, onClose }: { test: JumpTest | null; athleteId: string; today: string; defaults: { type: JumpType; box: number | null }; onClose: () => void }) {
  const { run, busy } = useAsyncAction()
  const [type, setType] = useState<JumpType>(test?.type ?? defaults.type)
  const [date, setDate] = useState(test?.localDate ?? today)
  const [box, setBox] = useState(text(test ? test.boxHeightCm : defaults.box))
  const [rows, setRows] = useState<Row[]>(() => (test ? test.attempts.map((a) => ({ height: text(a.heightCm), contact: text(a.contactMs), base: a })) : Array.from({ length: 5 }, emptyRow)))
  const [notes, setNotes] = useState(test?.notes ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const dj = type === 'DJ'

  const bad = (s: string, min: number, max: number) => {
    const v = parseDecimal(s)
    return v === undefined || (v !== null && (v < min || v > max))
  }
  const badHeight = rows.some((r) => bad(r.height, 1, 100))
  const badContact = dj && rows.some((r) => bad(r.contact, 50, 1000))
  const badBox = dj && bad(box, 5, 150)
  const error = badHeight ? 'Höhe in cm zwischen 1 und 100.' : badContact ? 'Kontaktzeit in ms zwischen 50 und 1000.' : null
  const attempts = error ? [] : rows.filter((r) => r.base || r.height.trim() || r.contact.trim()).map((r) => toAttempt(r, dj))
  const hs = attempts.map((a) => a.heightCm).filter((v): v is number => v !== null)
  const rs = attempts.map((a) => metricValue(a, 'rsi')).filter((v): v is number => v !== null)

  const setRow = (i: number, patch: Partial<Row>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  const save = () =>
    run(async () => {
      await saveJumpTest({
        id: test?.id, athleteId, localDate: date, type, boxHeightCm: dj ? parseDecimal(box) ?? null : null, attempts,
        reportBests: test?.reportBests ?? [], source: test?.source ?? 'manual', notes: notes.trim() || null,
      })
      onClose()
    }, 'Sprungtest gespeichert')

  return (
    <Dialog
      open
      onClose={onClose}
      title={test ? 'Sprungtest bearbeiten' : 'Neuer Sprungtest'}
      footer={
        confirmDelete && test ? (
          <>
            <span className="mr-auto self-center text-sm text-fg-2">Test endgültig löschen?</span>
            <Button onClick={() => setConfirmDelete(false)}>Abbrechen</Button>
            <Button variant="danger" onClick={() => run(async () => { await deleteJumpTest(test.id); onClose() }, 'Sprungtest gelöscht')}>Löschen</Button>
          </>
        ) : (
          <>
            {test && <Button variant="danger-outline" className="mr-auto" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Löschen</Button>}
            <Button onClick={onClose}>Abbrechen</Button>
            <Button variant="primary" disabled={busy || !!error || badBox || hs.length === 0 || !date} onClick={save}>Speichern</Button>
          </>
        )
      }
    >
      <div className="space-y-5">
        <div>
          <FieldLabel>Sprungart</FieldLabel>
          <ChipSelect size="sm" ariaLabel="Sprungart" options={(Object.keys(JUMP_TYPE_LABEL) as JumpType[]).map((t) => ({ value: t, label: JUMP_TYPE_LABEL[t] }))} value={type} onChange={setType} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Datum">{(id) => <Input id={id} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          {dj && <Field label="Kastenhöhe (cm)" error={badBox ? '5–150 cm' : null}>{(id) => <Input id={id} inputMode="decimal" className="num" placeholder="40" value={box} onChange={(e) => setBox(e.target.value)} />}</Field>}
        </div>
        <div>
          <div className={`mb-1.5 grid gap-2 text-xs font-medium text-fg-2 ${dj ? 'grid-cols-[2rem_1fr_1fr_3rem]' : 'grid-cols-[2rem_1fr]'}`}>
            <span>#</span><span>Höhe (cm)</span>{dj && <><span>Kontakt (ms)</span><span className="text-right">RKI</span></>}
          </div>
          <ul className="space-y-2">
            {rows.map((r, i) => {
              const v = dj ? toAttempt(r, dj).rsi : null
              return (
                <li key={i} className={`grid items-center gap-2 ${dj ? 'grid-cols-[2rem_1fr_1fr_3rem]' : 'grid-cols-[2rem_1fr]'}`}>
                  <span className="num text-sm text-fg-3">{i + 1}</span>
                  <Input aria-label={`Höhe Versuch ${i + 1}`} inputMode="decimal" className="num" value={r.height} onChange={(e) => setRow(i, { height: e.target.value })} />
                  {dj && <Input aria-label={`Kontaktzeit Versuch ${i + 1}`} inputMode="numeric" className="num" value={r.contact} onChange={(e) => setRow(i, { contact: e.target.value })} />}
                  {dj && <span className="num text-right text-sm">{fmtNum(v, 2)}</span>}
                </li>
              )
            })}
          </ul>
          <div className="mt-2 flex items-center justify-between gap-3">
            <Button size="sm" onClick={() => setRows([...rows, emptyRow()])} disabled={rows.length >= 50}><Plus size={14} /> Versuch</Button>
            <p className="num text-right text-xs text-fg-2" aria-live="polite">
              {error ? <span className="text-danger" role="alert">{error}</span> : hs.length > 0 && <>Bester {fmtNum(bestOf(hs, 'height'), 1)} cm · Ø {fmtNum(mean(hs), 1)} cm{rs.length > 0 && ` · RKI ${fmtNum(bestOf(rs, 'rsi'), 2)}`}</>}
            </p>
          </div>
        </div>
        <Field label="Notiz">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="z. B. nach Ruhetag, müde Beine" />}</Field>
      </div>
    </Dialog>
  )
}
