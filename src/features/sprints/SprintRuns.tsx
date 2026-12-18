import { AlertTriangle } from 'lucide-react'
import { checkSprint, sprintGroups } from '@/analytics/sprints'
import type { SprintSession } from '@/types/entities'
import { cn } from '@/utils/cn'
import { fmtMps, fmtPct } from '@/utils/units'
import { fmtSec, fmtSprint, fmtTarget } from './format'

/** All runs of a day with the comparison to the plan. */
export function SprintRuns({ session: s }: { session: SprintSession }) {
  const c = checkSprint(s.runs, s.target)
  const groups = sprintGroups(s.runs)
  const sets = [...new Set(s.runs.map((r) => r.set))]
  const warnings = c
    ? [
        c.done !== c.planned && `${c.done} statt ${c.planned} Läufe`,
        c.otherLoad > 0 && `${c.otherLoad === c.done ? 'alle Läufe' : `${c.otherLoad} ${c.otherLoad === 1 ? 'Lauf' : 'Läufe'}`} mit anderem Gewicht als geplant`,
        c.otherDistance > 0 && 'andere Strecke als geplant',
      ].filter(Boolean)
    : []
  return (
    <div className="num space-y-2 text-sm">
      {groups.map((g) => (
        <p key={g.key}>
          <span className="font-medium">{fmtSprint(g)}</span>
          <span className="text-fg-2"> · Beste <span className="font-medium text-fg">{fmtSec(g.best)} s</span> · Ø {fmtSec(g.mean)} s{g.topSpeed !== null && ` · Top-Speed ${fmtMps(g.topSpeed)} m/s`}{g.dropPct !== null && ` · Ø ${fmtPct(g.dropPct, 1)} über Bestzeit`}</span>
        </p>
      ))}
      <ol className="space-y-1">
        {sets.map((set) => (
          <li key={set} className="flex flex-wrap gap-x-3 gap-y-1">
            {sets.length > 1 && <span className="text-fg-3">Serie {set}</span>}
            {s.runs.filter((r) => r.set === set).map((r, i) => {
              const isBest = groups.some((g) => g.best === r.timeMs && g.runs.includes(r))
              const title = [`Lauf ${i + 1}`, fmtSprint(r), r.topSpeedMps !== null && `Top-Speed ${fmtMps(r.topSpeedMps)} m/s`, r.splitTimeMs !== null && r.splitDistanceCm !== null && `in Klammern: ${r.splitDistanceCm / 100} m in ${fmtSec(r.splitTimeMs)} s`].filter(Boolean).join(' · ')
              return <span key={i} title={title} className={cn(isBest ? 'font-semibold text-success' : s.target?.timeMs && r.timeMs > s.target.timeMs ? 'text-warning' : '')}>{fmtSec(r.timeMs)}</span>
            })}
          </li>
        ))}
      </ol>
      {s.target && <p className="text-xs text-fg-2">Plan: {fmtTarget(s.target)}{c?.inTime !== null && c && ` · ${c.inTime}/${c.done} Läufe in der Zielzeit`}</p>}
      {warnings.length > 0 && <p className="flex items-start gap-1.5 text-xs text-warning"><AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden /> {warnings.join(' · ')}</p>}
      {s.notes && <p className="whitespace-pre-line text-fg-2">„{s.notes}“</p>}
    </div>
  )
}
