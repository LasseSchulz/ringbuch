import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarRange, ChevronRight, Download, Plus, Upload } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { Badge, EmptyState, PageHeader } from '@/components/ui/misc'
import { emptyPlanDays, savePlan } from '@/database/strength'
import { analyzePlanData, analyzePlanFile, exportPlanFile, importPlanFile, type PlanImportPreview } from '@/services/planFile'
import type { PdfPlanResult } from '@/services/pdfPlan'
import type { Weekday } from '@/types/entities'
import { WEEKDAY_SHORT } from './format'
import { addDays, fmtDate, startOfIsoWeek } from '@/utils/dates'
import { kwRange } from './format'
import { downloadText } from '@/utils/csv'
import { fmtKg } from '@/utils/units'
import { TodayPlan } from './TodayPlan'
import { SpecialPlanDialog } from './SpecialPlanDialog'
import type { SpecialMatch } from '@/services/specialPlan'

export function PlanList() {
  const { plans, today, athlete, exercises, settings } = useAppData()
  const navigate = useNavigate()
  const { run, busy } = useAsyncAction()
  const fileRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<PlanImportPreview | null>(null)
  const [pdfNotes, setPdfNotes] = useState<PdfPlanResult['notes'] | null>(null)
  const [special, setSpecial] = useState<SpecialMatch[] | null>(null)
  const [reading, setReading] = useState(false)
  const sorted = [...plans].sort((a, b) => b.startDate.localeCompare(a.startDate))

  const create = () =>
    run(async () => {
      if (!athlete) throw new Error('Kein Athletenprofil')
      const start = startOfIsoWeek(today)
      const p = await savePlan({ athleteId: athlete.id, name: `Plan ${kwRange(start, addDays(start, 41))}`, startDate: start, endDate: addDays(start, 41), notes: null, days: emptyPlanDays() })
      navigate(`/plan/${p.id}`)
    })

  const onFiles = (list: File[]) =>
    run(async () => {
      if (list.length === 0 || !athlete) return
      const pdfs = list.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name))
      const sheets = list.filter((f) => /\.xlsx$/i.test(f.name))
      if (sheets.length > 0 && pdfs.length === 0) {
        setReading(true)
        try {
          if (sheets[0].size > 10_000_000) throw new Error('Datei ist zu groß (max. 10 MB).')
          const [{ readXlsx }, { matchSpecialPlan, parseSpecialPlan }] = await Promise.all([import('@/services/xlsx'), import('@/services/specialPlan')])
          const phases = []
          for (const f of sheets) phases.push(...parseSpecialPlan(await readXlsx(await f.arrayBuffer())))
          setSpecial(matchSpecialPlan(phases, plans))
        } finally {
          setReading(false)
        }
        return
      }
      if (pdfs.length > 0) {
        setReading(true)
        try {
          // pdf.js is only loaded when a PDF is actually chosen
          const { readPlansFromPdfs } = await import('@/services/pdfPlan')
          const r = await readPlansFromPdfs(pdfs, today)
          setPdfNotes([...r.notes, ...sheets.map((f) => ({ fileName: f.name, plans: 0, warnings: ['Excel bitte danach einzeln importieren.'] }))])
          setPreview(
            r.file
              ? await analyzePlanData(r.file, athlete.id, settings)
              : { ok: false, errors: ['In den PDFs wurde kein Wochenplan erkannt.'], file: null, plans: [], newExercises: [], newTechniques: [], newWeightsG: [] },
          )
        } finally {
          setReading(false)
        }
        return
      }
      const f = list[0]
      if (f.size > 2_000_000) throw new Error('Datei ist zu groß (max. 2 MB).')
      setPdfNotes(null)
      setPreview(await analyzePlanFile(await f.text(), athlete.id, settings))
    })
  const closePreview = () => {
    setPreview(null)
    setPdfNotes(null)
  }

  return (
    <div>
      <PageHeader
        title="Trainingsplan"
        subtitle="Wochenvorlagen, die sich im gewählten Zeitraum jede Woche wiederholen"
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".pdf,application/pdf,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.json,application/json"
              className="hidden"
              aria-label="Plan-PDF oder Plandatei wählen"
              onChange={(e) => { void onFiles([...(e.target.files ?? [])]); e.target.value = '' }}
            />
            <Button onClick={() => fileRef.current?.click()} disabled={busy}><Upload size={16} /> {reading ? 'PDF wird gelesen …' : 'Plan importieren (PDF, Excel)'}</Button>
            {plans.length > 0 && (
              <Button
                onClick={() => downloadText(`ringbuch-plaene-${today}.json`, JSON.stringify(exportPlanFile(sorted, exercises, settings), null, 2), 'application/json')}
              >
                <Download size={16} /> Alle exportieren
              </Button>
            )}
            <Button variant="primary" onClick={create} disabled={busy}><Plus size={16} /> Neuer Plan</Button>
          </>
        }
      />

      <TodayPlan className="mb-5" />

      {sorted.length === 0 ? (
        <EmptyState icon={CalendarRange} title="Noch kein Plan" text="Lege einen Wochenplan an oder importiere den Plan deines Trainers als PDF (Wochentabelle Montag–Sonntag) oder als RINGBUCH-Plandatei (.json)." />
      ) : (
        <Card>
          <CardHeader title="Alle Pläne" />
          <ul>
            {sorted.map((p) => {
              const current = p.startDate <= today && p.endDate >= today
              const days = p.days.filter((d) => d.blocks.length > 0).length
              return (
                <li key={p.id} className="border-b border-line last:border-0">
                  <Link to={`/plan/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm font-medium">{p.name} {current && <Badge tone="accent">aktuell</Badge>}</div>
                      <div className="num text-xs text-fg-2">{fmtDate(p.startDate)} – {fmtDate(p.endDate)} · {kwRange(p.startDate, p.endDate)} · {days} Trainingstage/Woche</div>
                    </div>
                    <ChevronRight size={16} className="text-fg-3" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {athlete && <SpecialPlanDialog matches={special} athleteId={athlete.id} onClose={() => setSpecial(null)} />}
      <Dialog
        open={preview !== null}
        onClose={closePreview}
        title={pdfNotes ? 'Plan aus PDF importieren' : 'Plandatei importieren'}
        footer={
          <>
            <Button onClick={closePreview}>Abbrechen</Button>
            <Button
              variant="primary"
              disabled={busy || !preview?.ok}
              onClick={() =>
                run(async () => {
                  if (!preview?.file || !athlete) return
                  const n = await importPlanFile(preview.file, athlete.id, settings)
                  closePreview()
                  return n
                }, 'Pläne importiert')
              }
            >
              Importieren
            </Button>
          </>
        }
      >
        {preview && (
          <div className="space-y-4 text-sm">
            {pdfNotes && (
              <ul className="space-y-1">
                {pdfNotes.map((n) => (
                  <li key={n.fileName}>
                    <span className="font-medium">{n.fileName}</span>
                    <span className="text-fg-2"> · {n.plans === 1 ? '1 Plan erkannt' : `${n.plans} Pläne erkannt`}</span>
                    {n.warnings.map((w) => <div key={w} className="text-xs text-warning">{w}</div>)}
                  </li>
                ))}
              </ul>
            )}
            {preview.errors.length > 0 ? (
              <ul className="space-y-1 text-danger" role="alert">{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>
            ) : (
              <>
                <div>
                  <div className="mb-1 font-medium">Pläne</div>
                  <ul className="space-y-1">
                    {preview.plans.map((p, i) => (
                      <li key={p.name + p.startDate} className="num text-fg-2">
                        {p.name} · {fmtDate(p.startDate)} – {fmtDate(p.endDate)} {p.replaces && <Badge tone="warning">ersetzt vorhandenen Plan</Badge>}
                        {pdfNotes && preview.file && <PlanOutline plan={preview.file.plans[i]} />}
                      </li>
                    ))}
                  </ul>
                </div>
                {preview.plans.some((p) => p.replaces) && <p className="text-xs text-fg-2">Hast du „Spezielle Kraft“ aus Excel übernommen, importiere die Excel-Datei danach noch einmal.</p>}
                {preview.newExercises.length > 0 && <p className="text-fg-2"><span className="font-medium text-fg">Neue Übungen:</span> {preview.newExercises.join(', ')}</p>}
                {preview.newTechniques.length > 0 && <p className="text-fg-2"><span className="font-medium text-fg">Neue Technikvarianten:</span> {preview.newTechniques.join(', ')}</p>}
                {preview.newWeightsG.length > 0 && <p className="text-fg-2"><span className="font-medium text-fg">Neue Kugelgewichte:</span> {preview.newWeightsG.map(fmtKg).join(', ')}</p>}
                {pdfNotes && (
                  <p className="text-xs text-fg-2">
                    Die Erkennung ist automatisch. Prüfe den Plan nach dem Import im Editor – Serien, Übungen und
                    Zielwerte lassen sich dort korrigieren. Nicht erkannte Zeilen bleiben als Text erhalten.
                  </p>
                )}
                <p className="text-xs text-fg-3">Die PDF wird nur auf diesem Gerät gelesen, nicht hochgeladen. Trainingsdaten werden nicht verändert.</p>
              </>
            )}
          </div>
        )}
      </Dialog>
    </div>
  )
}

type FilePlan = NonNullable<PlanImportPreview['file']>['plans'][number]

/** Compact per-day overview so the athlete can spot recognition errors before importing. */
function PlanOutline({ plan }: { plan: FilePlan | undefined }) {
  if (!plan) return null
  const n = (c: number | undefined, one: string, many: string) => `${c ?? 0} ${c === 1 ? one : many}`
  return (
    <ul className="mt-1 mb-2 space-y-0.5 border-l border-line pl-3 text-xs">
      {plan.days
        .filter((d) => d.blocks.length > 0)
        .map((d) => (
          <li key={d.weekday}>
            <span className="inline-block w-6 font-medium text-fg">{WEEKDAY_SHORT[d.weekday as Weekday]}</span>{' '}
            {d.blocks
              .map((b) =>
                b.kind === 'throw'
                  ? `${b.title} (${n(b.throws?.length, 'Serie', 'Serien')})`
                  : b.kind === 'strength'
                    ? `${b.title} (${n(b.strength?.length, 'Übung', 'Übungen')})`
                    : b.title,
              )
              .join(' · ')}
          </li>
        ))}
    </ul>
  )
}
