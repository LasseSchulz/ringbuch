import { useMemo, useRef, useState } from 'react'
import { ChevronRight, MoveVertical, Plus, Upload } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisProps, ChartTooltip, gridProps, Legend } from '@/components/charts/chartTheme'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ChipSelect, Segmented } from '@/components/ui/Chips'
import { Dialog } from '@/components/ui/Dialog'
import { Badge, EmptyState, KpiCard, PageHeader } from '@/components/ui/misc'
import { bestOf, compareDay, higherIsBetter, jumpHistory, jumpPb, METRIC_LABEL, METRIC_UNIT, metricsFor, metricValues, seriesKey, seriesLabel } from '@/analytics/jumps'
import { importedTwin, importJumpTests, type JumpTestInput } from '@/database/jumps'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { JumpMetric, JumpTest, JumpType } from '@/types/entities'
import { fmtDate, fmtDateShort } from '@/utils/dates'
import { fmtNum, fmtPct } from '@/utils/units'
import { JumpEditDialog } from './JumpEditDialog'

const DIGITS: Record<JumpMetric, number> = { height: 1, contact: 0, rsi: 2 }
const ORDER: JumpType[] = ['SJ', 'DJ', 'CMJ', 'CMJ_ARMS']
const fmt = (v: number | null, m: JumpMetric) => fmtNum(v, DIGITS[m])
const withUnit = (v: number | null, m: JumpMetric) => `${fmt(v, m)}${METRIC_UNIT[m] ? ` ${METRIC_UNIT[m]}` : ''}`
const signed = (v: number, m: JumpMetric) => `${v > 0 ? '+' : ''}${withUnit(v, m)}`

interface Preview {
  tests: JumpTestInput[]
  notes: string[]
}

export function JumpPage() {
  const { jumpTests, athlete, today, trainer } = useAppData()
  const { run, busy } = useAsyncAction()
  const fileRef = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<JumpTest | 'new' | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [reading, setReading] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [pickedMetric, setMetric] = useState<JumpMetric>('rsi')

  const series = useMemo(() => {
    const m = new Map<string, JumpTest>()
    for (const t of jumpTests) if (!m.has(seriesKey(t))) m.set(seriesKey(t), t)
    return [...m.entries()].sort((a, b) => ORDER.indexOf(a[1].type) - ORDER.indexOf(b[1].type) || (a[1].boxHeightCm ?? 0) - (b[1].boxHeightCm ?? 0))
  }, [jumpTests])
  const key = series.some(([k]) => k === picked) ? picked! : series[0]?.[0] ?? null
  const sample = series.find(([k]) => k === key)?.[1]
  const metrics = sample ? metricsFor(sample.type) : []
  const metric = metrics.includes(pickedMetric) ? pickedMetric : metrics[0] ?? 'height'
  const history = useMemo(() => (key ? jumpHistory(jumpTests, key, metric) : []), [jumpTests, key, metric])
  const pb = useMemo(() => (key ? jumpPb(jumpTests, key, metric) : null), [jumpTests, key, metric])

  const onFiles = (files: File[]) =>
    run(async () => {
      if (!files.length || !athlete) return
      setReading(true)
      try {
        const [{ extractPdfPages }, { parseJumpReport }] = await Promise.all([import('@/services/pdfPlan/extract'), import('@/services/jumpPdf')])
        const p: Preview = { tests: [], notes: [] }
        for (const f of files) {
          if (f.size > 10_000_000) {
            p.notes.push(`${f.name}: Datei ist zu groß (max. 10 MB).`)
            continue
          }
          const report = await extractPdfPages(f).then(parseJumpReport).catch(() => undefined)
          if (!report) p.notes.push(`${f.name}: ${report === undefined ? 'PDF konnte nicht gelesen werden.' : 'Kein Sprungtest-Bericht erkannt.'}`)
          else {
            p.notes.push(...report.warnings)
            p.tests.push(...report.tests.map((t): JumpTestInput => ({ ...t, athleteId: athlete.id, source: 'pdf', notes: null })))
          }
        }
        setPreview(p)
      } finally {
        setReading(false)
      }
    })

  const last = history.length - 1
  const cur = history[last]
  const cmp = cur ? compareDay(history, last) : null
  const days = [...jumpTests].sort((a, b) => b.localDate.localeCompare(a.localDate) || ORDER.indexOf(a.type) - ORDER.indexOf(b.type))

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sprungtests"
        subtitle="Squat Jump, Drop Jump und CMJ erfassen und vergleichen"
        actions={trainer ? undefined :
          <>
            <input ref={fileRef} type="file" multiple accept=".pdf,application/pdf" className="hidden" aria-label="Sprungtest-PDF wählen" onChange={(e) => { void onFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
            <Button onClick={() => fileRef.current?.click()} disabled={busy}><Upload size={16} /> {reading ? 'PDF wird gelesen …' : 'Bericht importieren (PDF)'}</Button>
            <Button variant="primary" onClick={() => setEditing('new')} disabled={!athlete}><Plus size={16} /> Neuer Test</Button>
          </>
        }
      />

      {!sample || !cur || !cmp ? (
        jumpTests.length === 0 && <Card><EmptyState icon={MoveVertical} title="Noch kein Sprungtest" text={trainer ? undefined : 'Trage deine Versuche ein oder importiere den PDF-Bericht aus der Trainingswissenschaft.'} /></Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <ChipSelect ariaLabel="Test" options={series.map(([k, t]) => ({ value: k, label: seriesLabel(t) }))} value={key} onChange={setPicked} />
            {metrics.length > 1 && <Segmented size="sm" ariaLabel="Kennzahl" options={metrics.map((m) => ({ value: m, label: METRIC_LABEL[m] }))} value={metric} onChange={setMetric} />}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiCard tone="accent" label={`Letzter Test · ${fmtDate(cur.test.localDate)}`} value={fmt(cur.best, metric)} unit={METRIC_UNIT[metric] || undefined} sub={`Ø ${withUnit(cur.mean, metric)} · ${cur.n} Versuche`} />
            <KpiCard label="Zum letzten Mal" value={cmp.vsLast === null ? '–' : signed(cmp.vsLast, metric)} sub={cmp.vsLast === null ? 'erster Test' : `am ${fmtDate(history[last - 1].test.localDate)}`} />
            <KpiCard
              label={`Zum Schnitt${cmp.days ? ` (${cmp.days} Tests)` : ''}`}
              value={cmp.vsMean === null ? '–' : signed(cmp.vsMean, metric)}
              sub={cmp.z === null ? (cmp.vsMean === null ? 'noch kein Vergleich' : 'Einordnung ab 3 früheren Tests') : Math.abs(cmp.z) < 1 ? 'im üblichen Bereich' : cmp.z > 0 === higherIsBetter(metric) ? 'besser als üblich' : 'schwächer als üblich'}
            />
            <KpiCard label="Persönliche Bestleistung" value={pb ? fmt(pb.value, metric) : '–'} unit={METRIC_UNIT[metric] || undefined} sub={pb ? `${fmtDate(pb.localDate)}${pb.fromReport ? ' · laut Bericht' : ''}` : undefined} />
          </div>
          <Card>
            <CardHeader title={`${METRIC_LABEL[metric]} im Verlauf`} subtitle={`${seriesLabel(sample)} · Bestwert je Testtag${higherIsBetter(metric) ? '' : ' (niedriger ist besser)'}`} />
            <CardBody>
              <div className="h-60">
                <ResponsiveContainer>
                  <LineChart data={history.map((h) => ({ ...h, label: fmtDateShort(h.test.localDate) }))} margin={{ top: 12, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="label" {...axisProps} minTickGap={16} />
                    <YAxis {...axisProps} width={48} domain={[(min: number) => Math.min(min, pb?.value ?? min) * 0.95, (max: number) => Math.max(max, pb?.value ?? max) * 1.05]} tickFormatter={(v: number) => fmtNum(v, metric === 'rsi' ? 1 : 0)} />
                    {pb && <ReferenceLine y={pb.value} stroke="var(--text-3)" strokeDasharray="4 4" />}
                    <Tooltip
                      content={({ active, payload }) => {
                        const d = payload?.[0]?.payload as (typeof history)[number] | undefined
                        if (!d) return null
                        return <ChartTooltip active={active} title={fmtDate(d.test.localDate)} rows={[{ color: 'var(--series-1)', label: 'Bester', value: withUnit(d.best, metric) }, { label: 'Ø', value: withUnit(d.mean, metric) }, { label: 'Streuung (VarK)', value: fmtPct(d.cv, 1) }]} />
                      }}
                    />
                    <Line dataKey="best" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--series-1)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1">
                <Legend items={[{ color: 'var(--series-1)', label: 'Bester des Tages' }, ...(pb ? [{ color: 'var(--text-3)', label: 'Persönliche Bestleistung', shape: 'dashed' as const }] : [])]} />
                <p className="text-xs text-fg-3">Streuung am letzten Testtag (VarK): {fmtPct(cur.cv, 1)}. „Besser/schwächer als üblich“ heißt: mehr als eine Standardabweichung vom Schnitt der letzten Tests entfernt.{metric === 'rsi' && ' RKI = Sprunghöhe (m) ÷ Kontaktzeit (s).'}</p>
              </div>
            </CardBody>
          </Card>
        </>
      )}

      {days.length > 0 && (
        <Card>
          <CardHeader title="Alle Tests" subtitle={trainer ? undefined : 'Antippen zum Ansehen und Bearbeiten'} />
          <ul>
            {days.map((t) => (
              <li key={t.id} className="border-b border-line last:border-0">
                <button disabled={trainer} onClick={() => setEditing(t)} className="flex w-full items-center gap-3 px-4 py-3 text-left enabled:hover:bg-surface-2 sm:px-5">
                  <TestSummary t={t} />
                  {!trainer && <ChevronRight size={16} className="shrink-0 text-fg-3" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {editing && athlete && (
        <JumpEditDialog
          test={editing === 'new' ? null : editing}
          athleteId={athlete.id}
          today={today}
          defaults={{ type: sample?.type ?? 'SJ', box: sample?.boxHeightCm ?? null }}
          onClose={() => setEditing(null)}
        />
      )}
      <Dialog
        open={!!preview}
        onClose={() => setPreview(null)}
        title="Sprungtest importieren"
        description={preview?.tests.length ? 'Bitte kurz prüfen. Gespeichert wird erst mit „Übernehmen“.' : undefined}
        footer={
          <>
            <Button onClick={() => setPreview(null)}>Abbrechen</Button>
            {!!preview?.tests.length && (
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => run(async () => { await importJumpTests(preview.tests); setPreview(null) }, 'Sprungtests übernommen')}
              >
                Übernehmen
              </Button>
            )}
          </>
        }
      >
        {preview && (
          <div className="space-y-4 text-sm">
            {preview.tests.map((t, i) => (
              <div key={i} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2 font-medium">{seriesLabel(t)} <span className="num font-normal text-fg-2">{fmtDate(t.localDate)}</span> {importedTwin(jumpTests, t) && <Badge tone="warning">ersetzt früheren Import</Badge>}</div>
                <ol className="num mt-1.5 space-y-0.5 text-fg-2">
                  {t.attempts.map((a, k) => (
                    <li key={k}>{k + 1}. {a.heightCm === null ? 'ohne Messwert' : withUnit(a.heightCm, 'height')}{a.contactMs !== null && ` · ${withUnit(a.contactMs, 'contact')} · RKI ${fmt(a.rsi, 'rsi')}`}{a.flagged && ' · ⚠ im Bericht markiert'}</li>
                  ))}
                </ol>
              </div>
            ))}
            {preview.notes.map((n) => <p key={n} className="text-warning">{n}</p>)}
            {preview.tests.some((t) => t.attempts.some((a) => a.flagged && a.heightCm !== null)) && <p className="text-xs text-fg-3">Markierte Sprünge mit Messwert zählen mit, so wie im Bericht.</p>}
          </div>
        )}
      </Dialog>
    </div>
  )
}

function TestSummary({ t }: { t: JumpTest }) {
  const best = (m: JumpMetric) => bestOf(metricValues(t, m), m)
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2 text-sm font-medium">{seriesLabel(t)} {t.source === 'pdf' && <Badge>PDF</Badge>}</span>
      <span className="num block truncate text-xs text-fg-2">
        {fmtDate(t.localDate)} · {withUnit(best('height'), 'height')}
        {t.type === 'DJ' && ` · ${withUnit(best('contact'), 'contact')} · RKI ${fmt(best('rsi'), 'rsi')}`}
        {` · ${t.attempts.length} Versuche`}
      </span>
    </span>
  )
}
