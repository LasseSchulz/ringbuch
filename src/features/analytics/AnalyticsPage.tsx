import { useMemo, useState } from 'react'
import { BarChart3, Lock } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAppData } from '@/hooks/useAppData'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Select } from '@/components/ui/Form'
import { EmptyState, PageHeader } from '@/components/ui/misc'
import { axisProps, ChartTooltip, gridProps } from '@/components/charts/chartTheme'
import { bestThrow, filterThrows, sessionSeries, summarize } from '@/analytics/throwing'
import type { Throw } from '@/types/entities'
import { fmtDate, fmtDateShort } from '@/utils/dates'
import { fmtDeltaCm, fmtKg, fmtM, fmtNum, fmtPct } from '@/utils/units'
import { activeOptions, techLabel } from '@/features/throwing/helpers'

export function AnalyticsPage() {
  const { throws, sessions, settings, season } = useAppData()
  const [weight, setWeight] = useState(settings.competitionShotWeightG)
  const [tech, setTech] = useState(() => mostUsedTech(throws) ?? activeOptions(settings.techniques)[0]?.key ?? 'rotation')
  const [scope, setScope] = useState<'season' | 'all'>('season')
  const range = scope === 'season' && season ? { from: season.startDate, to: season.endDate } : { from: null, to: null }
  const scoped = useMemo(() => filterThrows(throws, range), [throws, range.from, range.to])

  if (throws.length === 0) {
    return (
      <div>
        <PageHeader title="Analysen" />
        <Card><EmptyState icon={BarChart3} title="Noch keine Daten" text="Analysen erscheinen, sobald du Stöße erfasst hast." /></Card>
      </div>
    )
  }

  const weights = [...new Set(throws.map((t) => t.shotWeightG))].sort((a, b) => a - b)
  const techs = [...new Set(throws.map((t) => t.technique))]

  return (
    <div className="space-y-5">
      <PageHeader title="Analysen" subtitle="Bestleistungen, Konstanz und Training vs. Wettkampf – berechnet aus deinen erfassten Daten." />
      <div className="flex flex-wrap gap-2">
        <Select aria-label="Zeitraum" value={scope} onChange={(e) => setScope(e.target.value as 'season')} className="w-auto">
          <option value="season" disabled={!season}>{season ? `Saison: ${season.name}` : 'Keine Saison'}</option>
          <option value="all">Gesamter Zeitraum</option>
        </Select>
      </div>

      <BestsMatrix throws={scoped} weights={weights} techs={techs} />

      <div className="flex flex-wrap gap-2 pt-2">
        <Select aria-label="Kugelgewicht" value={weight} onChange={(e) => setWeight(Number(e.target.value))} className="w-auto">
          {weights.map((w) => <option key={w} value={w}>{fmtKg(w)}</option>)}
        </Select>
        <Select aria-label="Technik" value={tech} onChange={(e) => setTech(e.target.value)} className="w-auto">
          {techs.map((t) => <option key={t} value={t}>{techLabel(settings, t)}</option>)}
        </Select>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <ConsistencyChart throws={filterThrows(scoped, { shotWeightG: weight, technique: tech })} sessions={sessions} />
        <TrainingVsCompetition throws={filterThrows(scoped, { shotWeightG: weight })} sessions={sessions} weight={weight} />
      </div>

      <Card className="p-5">
        <div className="flex items-start gap-3">
          <Lock size={18} className="mt-0.5 text-fg-3" />
          <div className="text-sm">
            <p className="font-semibold">Erweiterte Analysen folgen in Phase 4</p>
            <p className="mt-1 text-fg-2">Korrelations- und Zeitversatz-Analysen (z. B. Umsetz-Geschwindigkeit ↔ Stoßweite), Tapering-Vergleiche und Saisonvergleiche brauchen Kraft-, Recovery- und Wettkampfdaten aus Phase 2 und 3. Sie werden erst freigeschaltet, wenn die Datengrundlage dafür existiert.</p>
          </div>
        </div>
      </Card>
    </div>
  )
}

function mostUsedTech(throws: Throw[]): string | null {
  const m = new Map<string, number>()
  for (const t of throws) m.set(t.technique, (m.get(t.technique) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

function BestsMatrix({ throws, weights, techs }: { throws: Throw[]; weights: number[]; techs: string[] }) {
  const { settings } = useAppData()
  const cell = (t: Throw[]) => {
    const b = bestThrow(t)
    return b ? <span title={fmtDate(b.localDate)}>{fmtM(b.distanceCm)}</span> : <span className="text-fg-3">–</span>
  }
  return (
    <Card>
      <CardHeader title="Bestleistungen" subtitle="Wettkampf und Training getrennt · Training nach Technik · Datum per Tooltip" />
      <CardBody className="overflow-x-auto px-0 sm:px-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-fg-3">
              <th className="px-4 py-2 text-left font-medium sm:px-5">Kugel</th>
              <th className="px-3 py-2 text-right font-medium">WK Halle</th>
              <th className="px-3 py-2 text-right font-medium">WK Freiluft</th>
              {techs.map((t) => <th key={t} className="px-3 py-2 text-right font-medium">Training {techLabel(settings, t)}</th>)}
            </tr>
          </thead>
          <tbody>
            {weights.map((w) => {
              const atW = filterThrows(throws, { shotWeightG: w })
              const comp = atW.filter((t) => t.context === 'competition')
              return (
                <tr key={w} className="border-b border-line last:border-0">
                  <td className="num px-4 py-2.5 font-medium sm:px-5">{fmtKg(w)}</td>
                  <td className="num px-3 py-2.5 text-right font-semibold">{cell(comp.filter((t) => t.environment === 'indoor'))}</td>
                  <td className="num px-3 py-2.5 text-right font-semibold">{cell(comp.filter((t) => t.environment === 'outdoor'))}</td>
                  {techs.map((tk) => <td key={tk} className="num px-3 py-2.5 text-right">{cell(atW.filter((t) => t.context === 'training' && t.technique === tk))}</td>)}
                </tr>
              )
            })}
          </tbody>
        </table>
      </CardBody>
    </Card>
  )
}

function ConsistencyChart({ throws, sessions }: { throws: Throw[]; sessions: ReturnType<typeof useAppData>['sessions'] }) {
  const data = useMemo(() => {
    const bySession = new Map<string, Throw[]>()
    for (const t of throws) bySession.set(t.sessionId, [...(bySession.get(t.sessionId) ?? []), t])
    return sessionSeries(throws, sessions)
      .map((p) => {
        const s = summarize(bySession.get(p.sessionId) ?? [])
        return { date: p.localDate, label: fmtDateShort(p.localDate), cv: s.consistency.cv, sd: s.consistency.sd, n: s.consistency.n }
      })
      .filter((d) => d.n >= 3 && d.cv !== null)
  }, [throws, sessions])
  return (
    <Card>
      <CardHeader title="Konstanz pro Einheit" subtitle="Variationskoeffizient (Std.-Abw. / Ø × 100) · nur Einheiten mit ≥ 3 gültigen Stößen · niedriger = konstanter" />
      <CardBody>
        {data.length < 2 ? (
          <p className="text-sm text-fg-2">Zu wenige Einheiten mit mindestens 3 gültigen Stößen für einen Verlauf.</p>
        ) : (
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} minTickGap={20} />
                <YAxis {...axisProps} tickFormatter={(v: number) => `${v.toLocaleString('de-DE')} %`} width={52} />
                <Tooltip content={({ active, payload }) => {
                  const d = payload?.[0]?.payload as (typeof data)[number] | undefined
                  if (!d) return null
                  return <ChartTooltip active={active} title={fmtDate(d.date)} rows={[{ color: 'var(--series-3)', label: 'VarK', value: fmtPct(d.cv, 1) }, { label: 'Std.-Abw.', value: `${fmtNum(d.sd)} cm` }, { label: 'n gültig', value: d.n }]} />
                }} />
                <Line type="monotone" dataKey="cv" stroke="var(--series-3)" strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: 'var(--series-3)' }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardBody>
    </Card>
  )
}

function TrainingVsCompetition({ throws, sessions, weight }: { throws: Throw[]; sessions: ReturnType<typeof useAppData>['sessions']; weight: number }) {
  const train = sessionSeries(throws.filter((t) => t.context === 'training'), sessions).filter((p) => p.best !== null)
  const comp = sessionSeries(throws.filter((t) => t.context === 'competition'), sessions).filter((p) => p.best !== null)
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
  const tAvg = avg(train.map((p) => p.best as number))
  const cAvg = avg(comp.map((p) => p.best as number))
  const ts = summarize(throws.filter((t) => t.context === 'training'))
  const cs = summarize(throws.filter((t) => t.context === 'competition'))
  const row = (label: string, a: string, b: string) => (
    <tr className="border-t border-line"><td className="py-2 text-fg-2">{label}</td><td className="num py-2 text-right font-semibold">{a}</td><td className="num py-2 text-right font-semibold">{b}</td></tr>
  )
  return (
    <Card>
      <CardHeader title="Training vs. Wettkampf" subtitle={`${fmtKg(weight)} · alle Techniken`} />
      <CardBody>
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-fg-3"><th className="py-1 text-left font-medium">Kennzahl</th><th className="py-1 text-right font-medium">Training</th><th className="py-1 text-right font-medium">Wettkampf</th></tr></thead>
          <tbody>
            {row('Einheiten', String(train.length), String(comp.length))}
            {row('Ø Bester Stoß je Einheit', fmtM(tAvg), fmtM(cAvg))}
            {row('Bestleistung', fmtM(ts.best), fmtM(cs.best))}
            {row('Gültigkeitsquote', fmtPct(ts.validity), fmtPct(cs.validity))}
            {row('Konstanz (VarK, alle Stöße)', fmtPct(ts.consistency.cv, 1), fmtPct(cs.consistency.cv, 1))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-fg-3">
          {tAvg !== null && cAvg !== null ? `Differenz Ø Bester (WK − Training): ${fmtDeltaCm(cAvg - tAvg)}. ` : ''}
          {comp.length < 5 ? 'Sehr kleine Wettkampf-Stichprobe – nur als Orientierung lesen.' : 'Beschreibender Vergleich, kein Nachweis für Ursachen.'}
        </p>
      </CardBody>
    </Card>
  )
}
