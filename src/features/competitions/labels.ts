import { bestThrow } from '@/analytics/throwing'
import type { Competition, Throw, TrainingSession } from '@/types/entities'
import { diffDays } from '@/utils/dates'

export const IMPORTANCE_LABEL: Record<Competition['importance'], string> = {
  buildup: 'Aufbauwettkampf', regular: 'Normal', qualification: 'Qualifikation', championship: 'Meisterschaft', peak: 'Saisonhöhepunkt',
}

export function inDays(localDate: string, today: string): string {
  const n = diffDays(localDate, today)
  return n === 0 ? 'heute' : n === 1 ? 'morgen' : n > 1 ? `in ${n} Tagen` : n === -1 ? 'gestern' : `vor ${-n} Tagen`
}

export const upcoming = (cs: Competition[], today: string) => cs.filter((c) => c.status !== 'cancelled' && c.localDate >= today)

/** Best valid throw of the competition sessions recorded on that day. */
export function resultOf(c: Competition, sessions: TrainingSession[], throws: Throw[]) {
  const ids = sessions.filter((s) => s.type === 'competition' && s.localDate === c.localDate).map((s) => s.id)
  return { sessionId: ids[0] ?? null, best: bestThrow(throws.filter((t) => ids.includes(t.sessionId))) }
}
