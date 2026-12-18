import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Copy, Pencil, Play, Trash2, X } from 'lucide-react'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { ReflectionView } from '@/components/shared/Reflection'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { EmptyState, KpiCard, PageHeader } from '@/components/ui/misc'
import { deleteStrengthSession, reopenStrengthSession, startStrengthSession } from '@/database/strength'
import { targetHitRate, totalVolumeKg } from '@/analytics/strength'
import { sessionLoad } from '@/analytics/throwing'
import { fmtDateLong } from '@/utils/dates'
import { fmtLoadKg, fmtMps, fmtNum } from '@/utils/units'
import { cn } from '@/utils/cn'
import type { StrengthSet } from '@/types/entities'
import { WEEKDAY_LABEL, exerciseName, fmtTargets } from '@/features/plan/format'
import { fastest, feedbackFor, fmtLoss, fmtReps } from './feedback'
import { SetEditDialog } from './SetEditDialog'
import { StrengthFinishDialog } from './StrengthFinishDialog'

export function StrengthDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { strengthSessions, strengthSets, exercises, plans, athlete, settings, activeStrengthSession, trainer } = useAppData()
  const { run, busy } = useAsyncAction()
  const session = strengthSessions.find((s) => s.id === id)
  const sets = useMemo(() => strengthSets.filter((s) => s.sessionId === id), [strengthSets, id])
  const [editing, setEditing] = useState<StrengthSet | null>(null)
  const [meta, setMeta] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (!session) {
    return <EmptyState icon={X} title="Krafteinheit nicht gefunden" action={<Link to="/kraft"><Button tabIndex={-1}>Zum Kraftraum</Button></Link>} />
  }
  const plan = session.planRef ? plans.find((p) => p.id === session.planRef?.planId) : undefined
  const hit = targetHitRate(session, sets)
  const load = sessionLoad(session)
  const exIds = [...session.items.map((i) => i.exerciseId), ...sets.map((s) => s.exerciseId).filter((e) => !session.items.some((i) => i.exerciseId === e))]

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={`Krafttraining · ${fmtDateLong(session.localDate)}`}
        subtitle={
          <>
            {plan ? `${plan.name} · ${WEEKDAY_LABEL[session.planRef!.weekday]}` : session.planRef ? 'Plan wurde gelöscht' : 'Ohne Plan'}
            {session.status === 'active' && ' · läuft'}
          </>
        }
        actions={trainer ? undefined :
          <>
            {session.status === 'active' ? (
              <Link to={`/kraft/live/${session.id}`}><Button variant="primary" tabIndex={-1}><Play size={16} /> Fortsetzen</Button></Link>
            ) : (
              <Button disabled={busy || !!activeStrengthSession} title={activeStrengthSession ? 'Es läuft bereits eine Krafteinheit' : undefined} onClick={() => run(async () => { await reopenStrengthSession(session.id); navigate(`/kraft/live/${session.id}`) })}>
                <Play size={16} /> Sätze ergänzen
              </Button>
            )}
            <Button onClick={() => setMeta(true)}><Pencil size={16} /> Details</Button>
            <Button
              disabled={busy || !athlete || !!activeStrengthSession}
              title="Neue Einheit mit denselben Übungen und Zielen"
              onClick={() =>
                run(async () => {
                  const s = await startStrengthSession({ athleteId: athlete!.id, timeZone: settings.timeZone, items: session.items, planRef: session.planRef })
                  navigate(`/kraft/live/${s.id}`)
                })
              }
            >
              <Copy size={16} /> Wiederholen
            </Button>
            <Button variant="danger-outline" onClick={() => setConfirmDelete(true)} aria-label="Einheit löschen"><Trash2 size={16} /></Button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Sätze" value={sets.length} />
        <KpiCard label="Volumen" value={fmtNum(totalVolumeKg(sets))} unit="kg" title="Summe Gewicht × Wiederholungen" />
        <KpiCard label="Arbeitssätze im Ziel" value={hit.measured ? `${hit.hit}/${hit.measured}` : '–'} sub={hit.measured ? 'ohne leichtere Steigerungssätze' : 'keine Ziele/Messwerte'} />
        <KpiCard label="Belastung (sRPE)" value={load === null ? '–' : fmtNum(load)} sub={load === null ? 'RPE oder Dauer fehlt' : `RPE ${session.rpe} × ${session.durationMin} min`} />
      </div>

      <div className="space-y-4">
        {exIds.map((eid) => {
          const item = session.items.find((i) => i.exerciseId === eid)
          const es = sets.filter((s) => s.exerciseId === eid).sort((a, b) => a.setNo - b.setNo)
          const targets = item ? fmtTargets(item) : ''
          return (
            <Card key={eid}>
              <CardHeader
                title={exerciseName(exercises, eid)}
                subtitle={item?.plannedSets ? `Plan ${item.plannedSets}×${item.repsText ?? item.plannedReps}${targets ? ` · ${targets}` : ''} · ${es.length} Sätze erfasst` : `${es.length} Sätze`}
              />
              {es.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-fg-3">Keine Sätze erfasst.</p>
              ) : (
                <div className="overflow-x-auto px-2 pb-3">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-fg-3">
                      <tr>
                        <th className="px-3 py-2 font-medium">Satz</th>
                        <th className="px-3 py-2 text-right font-medium">Gewicht</th>
                        <th className="px-3 py-2 text-right font-medium">Wdh.</th>
                        <th className="px-3 py-2 text-right font-medium">Schnellste</th>
                        <th className="px-3 py-2 text-right font-medium">Ø m/s</th>
                        <th className="px-3 py-2 text-right font-medium">VL</th>
                        <th className="px-3 py-2 font-medium">Einschätzung</th>
                        <th className="px-3 py-2 font-medium">Notiz</th>
                      </tr>
                    </thead>
                    <tbody>
                      {es.map((s) => {
                        const fb = feedbackFor(s, item ?? null)
                        return (
                          <tr key={s.id} onClick={trainer ? undefined : () => setEditing(s)} className={cn('num border-t border-line', !trainer && 'cursor-pointer hover:bg-surface-2')}>
                            <td className="px-3 py-2 text-fg-2">{s.setNo}</td>
                            <td className="px-3 py-2 text-right font-medium">{fmtLoadKg(s.loadG)} kg</td>
                            <td className="px-3 py-2 text-right">{s.reps}</td>
                            <td className="px-3 py-2 text-right" title={s.repVelocitiesMps ? fmtReps(s.repVelocitiesMps) : undefined}>{fmtMps(fastest(s))}</td>
                            <td className="px-3 py-2 text-right">{fmtMps(s.meanVelocityMps)}</td>
                            <td className="whitespace-nowrap px-3 py-2 text-right">{fmtLoss(s.velocityLossPct)}</td>
                            <td className={cn('whitespace-nowrap px-3 py-2', fb?.cls)} title={fb?.text}>{fb ? `${fb.mark} ${fb.label}` : '–'}</td>
                            <td className="max-w-[16rem] truncate px-3 py-2 text-fg-2">{s.notes}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )
        })}
        {exIds.length === 0 && <EmptyState icon={X} title="Keine Übungen" text="Diese Einheit enthält noch keine Sätze." />}
        {(session.wentWell || session.wentBadly) && <Card className="p-5"><ReflectionView of={session} className="space-y-1 text-sm" /></Card>}
        {session.notes && (
          <Card className="p-5 text-sm">
            <div className="mb-1 font-medium">Notizen</div>
            <p className="whitespace-pre-line text-fg-2">{session.notes}</p>
          </Card>
        )}
      </div>

      <SetEditDialog set={editing} exerciseName={editing ? exerciseName(exercises, editing.exerciseId) : ''} onClose={() => setEditing(null)} />
      <StrengthFinishDialog open={meta} session={session} onClose={() => setMeta(false)} onDone={() => setMeta(false)} />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title="Krafteinheit löschen?"
        description={`Die Einheit und alle ${sets.length} Sätze werden gelöscht. Das lässt sich nicht rückgängig machen (außer über ein Backup).`}
        confirmLabel="Endgültig löschen"
        onConfirm={async () => {
          await deleteStrengthSession(session.id)
          navigate('/kraft', { replace: true })
        }}
      />
    </div>
  )
}
