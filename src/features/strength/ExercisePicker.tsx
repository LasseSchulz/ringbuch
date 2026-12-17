import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Form'
import { saveExercise } from '@/database/strength'
import { EXERCISE_CATEGORY_LABELS } from '@/database/defaults'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { Exercise, ExerciseCategory } from '@/types/entities'

/** Choose an exercise from the library or create a new one. */
export function ExercisePicker({ open, onClose, onPick, exercises, athleteId, exclude = [] }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void; exercises: Exercise[]; athleteId: string; exclude?: string[] }) {
  const { run, busy } = useAsyncAction()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<ExerciseCategory>('other')
  const list = exercises.filter((e) => !e.archived && !exclude.includes(e.id) && e.name.toLocaleLowerCase('de').includes(q.trim().toLocaleLowerCase('de')))
  const exact = exercises.some((e) => e.name.toLocaleLowerCase('de') === q.trim().toLocaleLowerCase('de'))
  return (
    <Dialog open={open} onClose={onClose} title="Übung wählen">
      <div className="space-y-3">
        <Input autoFocus placeholder="Suchen oder neue Übung eingeben" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Übung suchen" />
        <ul className="max-h-[45dvh] overflow-y-auto rounded-xl border border-line">
          {list.map((e) => (
            <li key={e.id} className="border-b border-line last:border-0">
              <button className="flex h-12 w-full items-center justify-between px-4 text-left text-sm hover:bg-surface-2" onClick={() => { onPick(e); setQ('') }}>
                <span className="font-medium">{e.name}</span>
                <span className="text-xs text-fg-3">{EXERCISE_CATEGORY_LABELS[e.category]}</span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-4 py-3 text-sm text-fg-3">Keine passende Übung.</li>}
        </ul>
        {q.trim() && !exact && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line p-3">
            <span className="min-w-0 flex-1 text-sm">„{q.trim()}“ neu anlegen</span>
            <Select aria-label="Kategorie" className="w-auto" value={cat} onChange={(e) => setCat(e.target.value as ExerciseCategory)}>
              {Object.entries(EXERCISE_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const e = await saveExercise({ athleteId, name: q, category: cat })
                  onPick(e)
                  setQ('')
                })
              }
            >
              <Plus size={16} /> Anlegen
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
