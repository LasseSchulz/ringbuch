import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Medal, Pencil, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge, EmptyState, PageHeader } from '@/components/ui/misc'
import { useAppData } from '@/hooks/useAppData'
import { ENV_LABEL } from '@/i18n/labels'
import type { Competition } from '@/types/entities'
import { fmtDate, fmtWeekday } from '@/utils/dates'
import { fmtKg, fmtM } from '@/utils/units'
import { CompetitionDialog } from './CompetitionDialog'
import { IMPORTANCE_LABEL, inDays, resultOf, upcoming } from './labels'

const placeLine = (c: Competition) => [c.startTime && `${c.startTime} Uhr`, c.location, ENV_LABEL[c.environment], fmtKg(c.shotWeightG)].filter(Boolean).join(' · ')

export function CompetitionsPage() {
  const { competitions, today, sessions, throws } = useAppData()
  const [edit, setEdit] = useState<Competition | 'new' | null>(null)
  const next = upcoming(competitions, today)
  const rest = competitions.filter((c) => !next.includes(c)).reverse()

  const row = (c: Competition) => {
    const r = resultOf(c, sessions, throws)
    return (
      <li key={c.id} className="flex items-start gap-3 border-b border-line px-4 py-3 last:border-0 sm:px-5">
        <div className="min-w-0 flex-1 text-sm">
          <div className="flex flex-wrap items-center gap-2 font-medium">
            {c.name}
            {c.importance !== 'regular' && <Badge tone={c.importance === 'peak' || c.importance === 'championship' ? 'accent' : 'neutral'}>{IMPORTANCE_LABEL[c.importance]}</Badge>}
            {c.status === 'cancelled' && <Badge tone="danger">Abgesagt</Badge>}
          </div>
          <div className="num mt-0.5 text-fg-2">{fmtWeekday(c.localDate)}, {fmtDate(c.localDate)} · {c.status === 'cancelled' ? 'findet nicht statt' : inDays(c.localDate, today)}</div>
          <div className="num text-fg-2">{placeLine(c)}</div>
          {c.goals && <p className="mt-1"><span className="text-fg-2">Ziel:</span> {c.goals}</p>}
          {c.notes && <p className="mt-1 whitespace-pre-line text-fg-2">{c.notes}</p>}
          {(r.best || c.placement) && (
            <p className="num mt-1 font-medium">
              {r.best ? `Ergebnis: ${fmtM(r.best.distanceCm)} m` : 'Ergebnis'}{c.placement ? ` · Platz ${c.placement}` : ''}
              {r.sessionId && <Link to={`/training/${r.sessionId}`} className="ml-2 font-normal text-accent">Versuche ansehen</Link>}
            </p>
          )}
        </div>
        <Button variant="ghost" size="icon" aria-label={`${c.name} bearbeiten`} onClick={() => setEdit(c)}><Pencil size={16} /></Button>
      </li>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title="Wettkämpfe" subtitle="Termine planen. Das Ergebnis kommt automatisch aus der Einheit vom Typ „Wettkampf“ am selben Tag." actions={<Button variant="primary" onClick={() => setEdit('new')}><Plus size={16} /> Neuer Wettkampf</Button>} />
      {competitions.length === 0 ? (
        <Card><EmptyState icon={Medal} title="Noch kein Wettkampf geplant" text="Trage Datum und Ort ein, dann siehst du den nächsten Wettkampf auf der Startseite." /></Card>
      ) : (
        <>
          <Card>
            <CardHeader title="Geplant" />
            {next.length ? <ul>{next.map(row)}</ul> : <p className="px-5 pb-5 text-sm text-fg-2">Kein weiterer Wettkampf geplant.</p>}
          </Card>
          {rest.length > 0 && <Card><CardHeader title="Vorbei" /><ul>{rest.map(row)}</ul></Card>}
        </>
      )}
      {edit && <CompetitionDialog competition={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

/** One line for the start page. Renders nothing without a planned competition. */
export function NextCompetition() {
  const { competitions, today } = useAppData()
  const c = upcoming(competitions, today)[0]
  if (!c) return null
  return (
    <Link to="/wettkaempfe" className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm hover:bg-surface-2">
      <Medal size={18} className="shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="font-semibold">Nächster Wettkampf {inDays(c.localDate, today)}:</span> {c.name}
        <span className="num block text-xs text-fg-2">{fmtDate(c.localDate)} · {placeLine(c)}</span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-fg-3" aria-hidden />
    </Link>
  )
}
