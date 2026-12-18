import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarRange, ChevronLeft, ChevronRight, Dumbbell, Play, Target, Timer } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { planDay, planForDate, startStrengthSession, strengthItemsForDay, weekdayOf } from '@/database/strength'
import { addDays, fmtDate } from '@/utils/dates'
import type { TrainingPlan, Weekday } from '@/types/entities'
import { WEEKDAY_LABEL, fmtStrengthItem, fmtThrowItem } from './format'
import { planSprint } from '@/analytics/sprints'
import { cn } from '@/utils/cn'
import { ExerciseNote, WeekNote } from '@/features/coach/NoteView'

/** Today's plan day with quick-start buttons. Lets the athlete browse to other days of the week. */
export function TodayPlan({ className }: { className?: string }) {
  const { plans, today, settings, exercises, athlete, activeSession, activeStrengthSession, sprintSessions, trainer } = useAppData()
  const navigate = useNavigate()
  const { run, busy } = useAsyncAction()
  const [offset, setOffset] = useState(0)
  const date = addDays(today, offset)
  const plan = useMemo(() => planForDate(plans, date), [plans, date])
  const weekday = weekdayOf(date)
  const day = plan ? planDay(plan, weekday) : null

  if (plans.length === 0) {
    return (
      <Card className={cn('flex flex-wrap items-center gap-3 p-4', className)}>
        <CalendarRange size={20} className="text-fg-3" aria-hidden />
        <div className="min-w-0 flex-1 text-sm">
          <div className="font-medium">Noch kein Trainingsplan</div>
          <div className="text-fg-2">Lege deinen Wochenplan an oder importiere eine Plandatei, dann siehst du hier dein heutiges Training.</div>
        </div>
        <Link to="/plan"><Button tabIndex={-1}>Plan anlegen</Button></Link>
      </Card>
    )
  }

  const hasThrows = !!day?.blocks.some((b) => b.kind === 'throw' && b.throwItems.length > 0)
  const sprint = planSprint(day)
  const sprintDone = sprintSessions.some((s) => s.localDate === date)
  const strengthItems = day ? strengthItemsForDay(day) : []

  const startThrow = (p: TrainingPlan, wd: Weekday) => {
    if (activeSession) navigate(`/live/${activeSession.id}`)
    else navigate(`/eintragen?plan=${p.id}&day=${wd}`)
  }
  const startStrength = (p: TrainingPlan, wd: Weekday) =>
    run(async () => {
      if (activeStrengthSession) return navigate(`/kraft/live/${activeStrengthSession.id}`)
      if (!athlete) throw new Error('Kein Athletenprofil')
      const s = await startStrengthSession({ athleteId: athlete.id, timeZone: settings.timeZone, items: strengthItemsForDay(planDay(p, wd)), planRef: { planId: p.id, weekday: wd } })
      navigate(`/kraft/live/${s.id}`)
    })

  return (
    <Card className={className}>
      <CardHeader
        title={offset === 0 ? `${trainer ? 'Heute geplant' : 'Heute laut Plan'} · ${WEEKDAY_LABEL[weekday]}` : `${WEEKDAY_LABEL[weekday]}, ${fmtDate(date)}`}
        subtitle={plan ? <Link to={`/plan/${plan.id}`} className="hover:underline">{plan.name}</Link> : 'Für diesen Tag gibt es keinen Plan'}
        action={
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => setOffset((o) => o - 1)} aria-label="Vorheriger Tag"><ChevronLeft size={18} /></Button>
            {offset !== 0 && <Button variant="ghost" size="sm" onClick={() => setOffset(0)}>Heute</Button>}
            <Button variant="ghost" size="icon" onClick={() => setOffset((o) => o + 1)} aria-label="Nächster Tag"><ChevronRight size={18} /></Button>
          </div>
        }
      />
      <div className="px-5 pb-5">
        <WeekNote date={date} className="mb-4" />
        {!plan || !day ? (
          <p className="text-sm text-fg-2">Kein Plan deckt dieses Datum ab.</p>
        ) : day.blocks.length === 0 ? (
          <p className="text-sm text-fg-2">Frei – Ruhetag.</p>
        ) : (
          <>
            <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
              {day.blocks.map((b) => (
                <li key={b.id} className="min-w-0 text-sm">
                  <div className="flex items-center gap-1.5 font-medium">
                    {b.kind === 'throw' && <Target size={14} className="text-accent" aria-hidden />}
                    {b.kind === 'strength' && <Dumbbell size={14} className="text-accent" aria-hidden />}
                    {b.title}
                  </div>
                  {b.throwItems.map((t) => <div key={t.id} className="num text-fg-2">{fmtThrowItem(settings, t)}</div>)}
                  {b.strengthItems.map((s) => <div key={s.id} className="num text-fg-2">{fmtStrengthItem(exercises, s)}<ExerciseNote exerciseId={s.exerciseId} date={date} planId={plan?.id ?? null} className="my-1 text-fg" /></div>)}
                  {b.text && <div className="whitespace-pre-line text-fg-2">{b.text}</div>}
                </li>
              ))}
            </ul>
            {!trainer && sprint && offset > 0 && <p className="mt-4 text-xs text-fg-3">Sprints kannst du ab dem Trainingstag eintragen.</p>}
            {!trainer && (hasThrows || strengthItems.length > 0 || (sprint && offset <= 0)) && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                {hasThrows && (
                  <Button variant="primary" onClick={() => startThrow(plan, weekday)}>
                    <Play size={16} /> {activeSession ? 'Stoßeinheit fortsetzen' : 'Stoßeinheit starten'}
                  </Button>
                )}
                {strengthItems.length > 0 && (
                  <Button variant={hasThrows ? 'secondary' : 'primary'} disabled={busy} onClick={() => startStrength(plan, weekday)}>
                    <Dumbbell size={16} /> {activeStrengthSession ? 'Krafteinheit fortsetzen' : 'Krafteinheit starten'}
                  </Button>
                )}
                {sprint && offset <= 0 && (
                  <Button variant={hasThrows || strengthItems.length > 0 || sprintDone ? 'secondary' : 'primary'} onClick={() => navigate(`/sprints?tag=${date}`)}>
                    <Timer size={16} /> {sprintDone ? 'Sprints ansehen' : 'Sprints eintragen'}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  )
}
