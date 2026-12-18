import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, Copy, Download, Dumbbell, NotebookPen, Plus, Save, Target, Trash2, X } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/Form'
import { Badge, EmptyState, PageHeader } from '@/components/ui/misc'
import { deletePlan, savePlan, WEEKDAYS } from '@/database/strength'
import { exportPlanFile } from '@/services/planFile'
import { downloadText } from '@/utils/csv'
import { newId } from '@/utils/id'
import { cn } from '@/utils/cn'
import { isoWeek } from '@/utils/dates'
import type { PlanBlock, PlanBlockKind, PlanDay, TrainingPlan, Weekday } from '@/types/entities'
import { activeOptions, weightOptions } from '@/features/throwing/helpers'
import { PlanNotes } from '@/features/coach/PlanNotes'
import { ExercisePicker } from '@/features/strength/ExercisePicker'
import { BLOCK_KIND_LABEL, WEEKDAY_LABEL, WEEKDAY_SHORT, kwRange } from './format'

type Draft = Omit<TrainingPlan, 'createdAt' | 'updatedAt'>

export function PlanEditor() {
  const { id } = useParams()
  const { plans } = useAppData()
  const stored = plans.find((p) => p.id === id)
  if (!stored) {
    return <EmptyState icon={X} title="Plan nicht gefunden" action={<Link to="/plan"><Button tabIndex={-1}>Zu den Plänen</Button></Link>} />
  }
  return <Editor key={stored.id} stored={stored} />
}

function Editor({ stored }: { stored: TrainingPlan }) {
  const { settings, exercises, athlete } = useAppData()
  const navigate = useNavigate()
  const { run, busy } = useAsyncAction()
  const [draft, setDraft] = useState<Draft>(() => structuredClone(stored))
  const [weekday, setWeekday] = useState<Weekday>(1)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [picker, setPicker] = useState<{ blockId: string; itemId: string | null } | null>(null)

  const strip = (p: Draft) => JSON.stringify({ ...p, createdAt: undefined, updatedAt: undefined })
  const dirty = useMemo(() => strip(draft) !== strip(stored), [draft, stored])
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const day = draft.days.find((d) => d.weekday === weekday) as PlanDay
  const setDay = (fn: (d: PlanDay) => PlanDay) => setDraft((p) => ({ ...p, days: p.days.map((d) => (d.weekday === weekday ? fn(d) : d)) }))
  const setBlock = (bid: string, fn: (b: PlanBlock) => PlanBlock) => setDay((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === bid ? fn(b) : b)) }))
  const addBlock = (kind: PlanBlockKind) =>
    setDay((d) => ({ ...d, blocks: [...d.blocks, { id: newId(), kind, title: kind === 'throw' ? 'Stöße' : kind === 'strength' ? 'Maximalkraft' : 'Einlaufen', text: null, throwItems: [], strengthItems: [] }] }))
  const moveBlock = (i: number, dir: -1 | 1) =>
    setDay((d) => {
      const b = [...d.blocks]
      const j = i + dir
      if (j < 0 || j >= b.length) return d
      ;[b[i], b[j]] = [b[j], b[i]]
      return { ...d, blocks: b }
    })
  const copyDayTo = (target: Weekday) =>
    setDraft((p) => ({
      ...p,
      days: p.days.map((d) =>
        d.weekday === target
          ? { weekday: target, blocks: day.blocks.map((b) => ({ ...structuredClone(b), id: newId(), throwItems: b.throwItems.map((t) => ({ ...t, id: newId() })), strengthItems: b.strengthItems.map((s) => ({ ...s, id: newId() })) })) }
          : d,
      ),
    }))

  const save = () => run(() => savePlan(draft), 'Plan gespeichert')
  const defaultTech = activeOptions(settings.techniques)[0]?.key ?? 'standing'
  const activeEx = exercises.filter((e) => !e.archived)

  return (
    <div>
      <PageHeader
        title={draft.name || 'Plan'}
        subtitle={<><Link to="/plan" className="hover:underline">Trainingsplan</Link> · {kwRange(draft.startDate, draft.endDate)}</>}
        actions={
          <>
            <Button onClick={() => downloadText(`ringbuch-plan-${draft.startDate}.json`, JSON.stringify(exportPlanFile([{ ...stored, ...draft }], exercises, settings), null, 2), 'application/json')}>
              <Download size={16} /> Exportieren
            </Button>
            <Button
              disabled={busy || !athlete}
              title="Kopie für den Folgezeitraum anlegen"
              onClick={() =>
                run(async () => {
                  const len = Math.round((new Date(draft.endDate).getTime() - new Date(draft.startDate).getTime()) / 86400000)
                  const start = new Date(new Date(draft.endDate).getTime() + 86400000).toISOString().slice(0, 10)
                  const end = new Date(new Date(start).getTime() + len * 86400000).toISOString().slice(0, 10)
                  const copy = await savePlan({ ...structuredClone(draft), id: undefined, name: `${draft.name} (Kopie)`, startDate: start, endDate: end })
                  navigate(`/plan/${copy.id}`)
                }, 'Kopie angelegt')
              }
            >
              <Copy size={16} /> Duplizieren
            </Button>
            <Button variant="danger-outline" onClick={() => setConfirmDelete(true)} aria-label="Plan löschen"><Trash2 size={16} /></Button>
          </>
        }
      />

      <Card className="mb-5 grid gap-4 p-5 sm:grid-cols-[2fr_1fr_1fr]">
        <Field label="Name">{(fid) => <Input id={fid} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}</Field>
        <Field label="Von" hint={`KW ${isoWeek(draft.startDate).week}`}>
          {(fid) => <Input id={fid} type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} />}
        </Field>
        <Field label="Bis" hint={`KW ${isoWeek(draft.endDate).week}`} error={draft.endDate < draft.startDate ? 'Ende liegt vor dem Beginn' : null}>
          {(fid) => <Input id={fid} type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} />}
        </Field>
        <Field label="Notizen" className="sm:col-span-3">{(fid) => <Textarea id={fid} rows={2} value={draft.notes ?? ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value || null })} placeholder="z. B. Schwerpunkt Maximalkraft" />}</Field>
      </Card>

      <PlanNotes plan={stored} />

      <div className="mb-4 flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Wochentag">
        {WEEKDAYS.map((w) => {
          const n = draft.days.find((d) => d.weekday === w)?.blocks.length ?? 0
          return (
            <button
              key={w}
              role="tab"
              aria-selected={w === weekday}
              onClick={() => setWeekday(w)}
              className={cn('flex h-12 min-w-[64px] flex-1 flex-col items-center justify-center rounded-xl border text-sm font-medium', w === weekday ? 'border-accent bg-accent-soft' : 'border-line bg-surface text-fg-2')}
            >
              {WEEKDAY_SHORT[w]}
              <span className="text-[10px] font-normal text-fg-3">{n ? `${n} Blöcke` : 'frei'}</span>
            </button>
          )
        })}
      </div>

      <div className="space-y-4">
        {day.blocks.length === 0 && <p className="rounded-xl border border-dashed border-line p-5 text-center text-sm text-fg-2">{WEEKDAY_LABEL[weekday]} ist frei. Füge Blöcke hinzu oder kopiere einen anderen Tag.</p>}
        {day.blocks.map((b, i) => (
          <Card key={b.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-accent" aria-hidden>{b.kind === 'throw' ? <Target size={18} /> : b.kind === 'strength' ? <Dumbbell size={18} /> : <NotebookPen size={18} />}</span>
              <Input aria-label="Blocktitel" className="min-w-[10rem] flex-1 font-medium" value={b.title} onChange={(e) => setBlock(b.id, (x) => ({ ...x, title: e.target.value }))} />
              <Select aria-label="Blockart" className="w-auto" value={b.kind} onChange={(e) => setBlock(b.id, (x) => ({ ...x, kind: e.target.value as PlanBlockKind }))}>
                {Object.entries(BLOCK_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
              <Button variant="ghost" size="icon" aria-label="Block nach oben" disabled={i === 0} onClick={() => moveBlock(i, -1)}><ArrowUp size={16} /></Button>
              <Button variant="ghost" size="icon" aria-label="Block nach unten" disabled={i === day.blocks.length - 1} onClick={() => moveBlock(i, 1)}><ArrowDown size={16} /></Button>
              <Button variant="ghost" size="icon" aria-label="Block löschen" onClick={() => setDay((d) => ({ ...d, blocks: d.blocks.filter((x) => x.id !== b.id) }))}><Trash2 size={16} /></Button>
            </div>

            {b.kind === 'throw' && (
              <div className="space-y-2">
                {b.throwItems.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 p-2">
                    <IntInput label="Serien" value={t.sets} onChange={(v) => setBlock(b.id, (x) => ({ ...x, throwItems: x.throwItems.map((y) => (y.id === t.id ? { ...y, sets: v } : y)) }))} />
                    <span className="text-fg-3">×</span>
                    <IntInput label="Stöße" value={t.reps} onChange={(v) => setBlock(b.id, (x) => ({ ...x, throwItems: x.throwItems.map((y) => (y.id === t.id ? { ...y, reps: v } : y)) }))} />
                    <Select aria-label="Technik" className="w-auto min-w-[9rem] flex-1" value={t.technique} onChange={(e) => setBlock(b.id, (x) => ({ ...x, throwItems: x.throwItems.map((y) => (y.id === t.id ? { ...y, technique: e.target.value } : y)) }))}>
                      {activeOptions(settings.techniques, t.technique).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </Select>
                    <Select aria-label="Kugelgewicht" className="w-auto" value={t.shotWeightG} onChange={(e) => setBlock(b.id, (x) => ({ ...x, throwItems: x.throwItems.map((y) => (y.id === t.id ? { ...y, shotWeightG: Number(e.target.value) } : y)) }))}>
                      {weightOptions(settings, t.shotWeightG).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </Select>
                    <Button variant="ghost" size="icon" aria-label="Zeile löschen" onClick={() => setBlock(b.id, (x) => ({ ...x, throwItems: x.throwItems.filter((y) => y.id !== t.id) }))}><X size={16} /></Button>
                  </div>
                ))}
                <Button size="sm" onClick={() => setBlock(b.id, (x) => ({ ...x, throwItems: [...x.throwItems, { id: newId(), sets: 1, reps: 5, technique: x.throwItems.at(-1)?.technique ?? defaultTech, shotWeightG: x.throwItems.at(-1)?.shotWeightG ?? settings.competitionShotWeightG, note: null }] }))}>
                  <Plus size={14} /> Stoß-Serie
                </Button>
                <p className="text-xs text-fg-3">Technikvarianten (z. B. „6/4-Sprung“) legst du unter Einstellungen → Techniken an.</p>
              </div>
            )}

            {b.kind === 'strength' && (
              <div className="space-y-2">
                {b.strengthItems.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 p-2">
                    <Select
                      aria-label="Übung"
                      className="w-auto min-w-[10rem] flex-1"
                      value={s.exerciseId}
                      onChange={(e) => {
                        if (e.target.value === '__new') return setPicker({ blockId: b.id, itemId: s.id })
                        setBlock(b.id, (x) => ({ ...x, strengthItems: x.strengthItems.map((y) => (y.id === s.id ? { ...y, exerciseId: e.target.value } : y)) }))
                      }}
                    >
                      {[...activeEx, ...exercises.filter((e) => e.archived && e.id === s.exerciseId)].map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                      <option value="__new">+ Neue Übung …</option>
                    </Select>
                    <IntInput label="Sätze" value={s.sets} onChange={(v) => setBlock(b.id, (x) => ({ ...x, strengthItems: x.strengthItems.map((y) => (y.id === s.id ? { ...y, sets: v } : y)) }))} />
                    <span className="text-fg-3">×</span>
                    <IntInput label="Wdh." value={s.reps} onChange={(v) => setBlock(b.id, (x) => ({ ...x, strengthItems: x.strengthItems.map((y) => (y.id === s.id ? { ...y, reps: v, repsText: null } : y)) }))} />
                    <DecimalInput label="Ziel m/s" max={5} value={s.targetVelocityMps} onChange={(v) => setBlock(b.id, (x) => ({ ...x, strengthItems: x.strengthItems.map((y) => (y.id === s.id ? { ...y, targetVelocityMps: v } : y)) }))} />
                    <DecimalInput label="VL %" max={100} value={s.velocityLossPct} onChange={(v) => setBlock(b.id, (x) => ({ ...x, strengthItems: x.strengthItems.map((y) => (y.id === s.id ? { ...y, velocityLossPct: v } : y)) }))} />
                    <Button variant="ghost" size="icon" aria-label="Zeile löschen" onClick={() => setBlock(b.id, (x) => ({ ...x, strengthItems: x.strengthItems.filter((y) => y.id !== s.id) }))}><X size={16} /></Button>
                    {(s.repsText || s.note) && <p className="w-full text-xs text-fg-2">{[s.repsText && `Wdh. laut Plan: ${s.repsText}`, s.note].filter(Boolean).join(' · ')}</p>}
                  </div>
                ))}
                <Button size="sm" disabled={activeEx.length === 0 && !athlete} onClick={() => (activeEx.length ? setBlock(b.id, (x) => ({ ...x, strengthItems: [...x.strengthItems, { id: newId(), exerciseId: activeEx[0].id, sets: 4, reps: 3, targetVelocityMps: null, velocityLossPct: null, note: null }] })) : setPicker({ blockId: b.id, itemId: null }))}>
                  <Plus size={14} /> Übung
                </Button>
              </div>
            )}

            <Textarea
              aria-label="Beschreibung"
              rows={b.kind === 'note' ? 3 : 1}
              placeholder={b.kind === 'note' ? 'z. B. 2x3x20m + 5kg (WP: 4\' / SP: 6\')' : 'Zusatzinfo (optional)'}
              value={b.text ?? ''}
              onChange={(e) => setBlock(b.id, (x) => ({ ...x, text: e.target.value || null }))}
            />
          </Card>
        ))}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => addBlock('throw')}><Target size={16} /> Stöße</Button>
          <Button onClick={() => addBlock('strength')}><Dumbbell size={16} /> Kraft</Button>
          <Button onClick={() => addBlock('note')}><NotebookPen size={16} /> Notiz</Button>
          {day.blocks.length > 0 && (
            <Select
              aria-label="Tag kopieren nach"
              className="ml-auto w-auto"
              value=""
              onChange={(e) => {
                if (e.target.value) copyDayTo(Number(e.target.value) as Weekday)
              }}
            >
              <option value="">{WEEKDAY_SHORT[weekday]} kopieren nach …</option>
              {WEEKDAYS.filter((w) => w !== weekday).map((w) => <option key={w} value={w}>{WEEKDAY_LABEL[w]} (überschreibt)</option>)}
            </Select>
          )}
        </div>
      </div>

      {/* sticky save bar – only while there are unsaved changes */}
      {dirty ? (
        <div className="sticky bottom-20 z-30 mt-6 rounded-2xl border border-warning/40 bg-surface/95 px-4 py-3 shadow-lg backdrop-blur-md lg:bottom-4">
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Badge tone="warning">Ungespeicherte Änderungen</Badge>
            <Button onClick={() => setDraft(structuredClone(stored))}>Verwerfen</Button>
            <Button variant="primary" disabled={busy || draft.endDate < draft.startDate || !draft.name.trim()} onClick={save}><Save size={16} /> Speichern</Button>
          </div>
        </div>
      ) : (
        <p className="mt-6 text-right text-xs text-fg-3">Alle Änderungen gespeichert</p>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title="Plan löschen?"
        description="Der Plan wird gelöscht. Bereits erfasste Einheiten und Sätze bleiben erhalten."
        confirmLabel="Plan löschen"
        onConfirm={async () => {
          await deletePlan(stored.id)
          navigate('/plan', { replace: true })
        }}
      />
      {athlete && (
        <ExercisePicker
          open={picker !== null}
          onClose={() => setPicker(null)}
          exercises={exercises}
          athleteId={athlete.id}
          onPick={(e) => {
            if (!picker) return
            setBlock(picker.blockId, (x) => ({
              ...x,
              strengthItems: picker.itemId
                ? x.strengthItems.map((y) => (y.id === picker.itemId ? { ...y, exerciseId: e.id } : y))
                : [...x.strengthItems, { id: newId(), exerciseId: e.id, sets: 4, reps: 3, targetVelocityMps: null, velocityLossPct: null, note: null }],
            }))
            setPicker(null)
          }}
        />
      )}
    </div>
  )
}

function IntInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <label className="flex items-center gap-1 text-xs text-fg-2">
      <span className="sr-only">{label}</span>
      <Input
        aria-label={label}
        title={label}
        inputMode="numeric"
        className="num h-9 w-14 text-center"
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d]/g, '')
          setText(t)
          const n = Number(t)
          if (t && n >= 1 && n <= 100) onChange(n)
        }}
        onBlur={() => setText(String(value))}
      />
    </label>
  )
}

function DecimalInput({ label, value, onChange, max }: { label: string; value: number | null; onChange: (v: number | null) => void; max: number }) {
  const fmt = (v: number | null) => (v === null ? '' : v.toLocaleString('de-DE', { maximumFractionDigits: 2 }))
  const [text, setText] = useState(fmt(value))
  useEffect(() => setText(fmt(value)), [value])
  return (
    <Input
      aria-label={label}
      title={label}
      placeholder={label}
      inputMode="decimal"
      className="num h-9 w-24 text-center"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const t = e.target.value.trim().replace(',', '.')
        if (t === '') return onChange(null)
        const n = Number(t)
        if (Number.isFinite(n) && n > 0 && n <= max) onChange(n)
      }}
      onBlur={() => setText(fmt(value))}
    />
  )
}
