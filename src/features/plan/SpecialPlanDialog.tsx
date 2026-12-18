import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { applySpecialPlan, type SpecialMatch } from '@/services/specialPlan'
import { WEEKDAY_LABEL } from './format'

/** Preview of the special strength Excel before it is written into the weekly plans. */
export function SpecialPlanDialog({ matches, athleteId, onClose }: { matches: SpecialMatch[] | null; athleteId: string; onClose: () => void }) {
  const { run, busy } = useAsyncAction()
  const usable = matches?.some((m) => m.targets.length > 0)
  return (
    <Dialog
      open={matches !== null}
      onClose={onClose}
      title="Spezielle Kraft aus Excel übernehmen"
      footer={
        <>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button variant="primary" disabled={busy || !usable} onClick={() => run(async () => { await applySpecialPlan(matches!, athleteId); onClose() }, 'Spezielle Kraft übernommen')}>Übernehmen</Button>
        </>
      }
    >
      {matches && (
        <div className="space-y-4 text-sm">
          {matches.length === 0 && <p className="text-danger" role="alert">Kein passender Aufbau erkannt. Erwartet werden Blätter wie „KW 42-47“ mit den Tabellen „Tag 1“ und „Tag 2“.</p>}
          {matches.map((m) => (
            <div key={m.phase.sheet} className="rounded-xl border border-line p-3">
              <div className="font-medium">{m.phase.sheet}{m.plan && <span className="font-normal text-fg-2"> → {m.plan.name}</span>}</div>
              {m.problem && <p className="mt-1 text-xs text-warning">{m.problem}</p>}
              {m.targets.map((t) => (
                <div key={t.blockId} className="mt-2">
                  <div className="text-xs font-medium text-fg-2">{WEEKDAY_LABEL[t.weekday]} · {t.day.label}</div>
                  <ul className="num mt-0.5 space-y-0.5 text-xs">
                    {t.day.exercises.map((e, i) => <li key={i}>{e.name} <span className="text-fg-2">{e.sets}×{e.repsText}</span></li>)}
                  </ul>
                </div>
              ))}
            </div>
          ))}
          {usable && <p className="text-xs text-fg-3">Ersetzt nur den Inhalt der Blöcke „Spezielle Kraft“. Alles andere im Plan und deine Trainingsdaten bleiben unverändert. Die Datei wird nur auf diesem Gerät gelesen.</p>}
        </div>
      )}
    </Dialog>
  )
}
