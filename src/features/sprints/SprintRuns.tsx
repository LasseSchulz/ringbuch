import { AlertTriangle } from 'lucide-react'
import { ReflectionView } from '@/components/shared/Reflection'
import { checkSprint, sprintGroups } from '@/analytics/sprints'
import type { SprintSession } from '@/types/entities'
import { cn } from '@/utils/cn'
import { fmtSec, fmtSpeed, fmtSprint, fmtTarget } from './format'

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
          <span className="text-fg-2">{g.topSpeed !== null && <> · Top-Speed <span className="font-medium text-fg">{fmtSpeed(g.topSpeed)}</span></>} · Beste Zeit <span className="font-medium text-fg">{fmtSec(g.best)} s</span></span>
        </p>
      ))}
      {sets.map((set) => (
        <div key={set}>
          {sets.length > 1 && <div className="mb-1 text-xs text-fg-3">Serie {set}</div>}
          <ol className="flex flex-wrap gap-1.5">
            {s.runs.filter((r) => r.set === set).map((r, i) => {
              const g = groups.find((x) => x.runs.includes(r))!
              const fastest = r.topSpeedMps !== null && r.topSpeedMps === g.topSpeed
              return (
                <li key={i} aria-label={`Lauf ${i + 1}`} title={fmtSprint(r)} className={cn('min-w-[5.25rem] rounded-lg border px-2 py-1', fastest ? 'border-success/50' : 'border-line')}>
                  {r.topSpeedMps !== null && <div className={cn('font-medium', fastest && 'text-success')}>{fmtSpeed(r.topSpeedMps)}</div>}
                  <div className={cn(r.topSpeedMps === null ? 'font-medium' : 'text-xs text-fg-2', s.target?.timeMs && r.timeMs > s.target.timeMs && 'text-warning')}>{fmtSec(r.timeMs)} s</div>
                </li>
              )
            })}
          </ol>
        </div>
      ))}
      {s.target && <p className="text-xs text-fg-2">Plan: {fmtTarget(s.target)}{c?.inTime !== null && c && ` · ${c.inTime}/${c.done} Läufe in der Zielzeit`}</p>}
      {warnings.length > 0 && <p className="flex items-start gap-1.5 text-xs text-warning"><AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden /> {warnings.join(' · ')}</p>}
      <ReflectionView of={s} className="space-y-1" />
      {s.notes && <p className="whitespace-pre-line text-fg-2">„{s.notes}“</p>}
    </div>
  )
}
