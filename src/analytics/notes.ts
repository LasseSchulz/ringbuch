import type { CoachNote } from '@/types/entities'
import { startOfIsoWeek } from '@/utils/dates'

/** Notes for the whole week of a training day. */
export function weekNotes(notes: CoachNote[], localDate: string): CoachNote[] {
  const w = startOfIsoWeek(localDate)
  return notes.filter((n) => n.exerciseId === null && n.weekStart === w)
}

/** Notes for one exercise on a training day: for this week, then those for the whole plan. */
export function exerciseNotes(notes: CoachNote[], exerciseId: string, localDate: string, planId: string | null): CoachNote[] {
  const w = startOfIsoWeek(localDate)
  return notes
    .filter((n) => n.exerciseId === exerciseId && (n.weekStart === w || (n.weekStart === null && n.planId === planId)))
    .sort((a, b) => (b.weekStart ?? '').localeCompare(a.weekStart ?? ''))
}

/** Suggested load (%) for an exercise: its own note counts before the note of the week. */
export function suggestedLoadPct(notes: CoachNote[], exerciseId: string, localDate: string, planId: string | null): number | null {
  return [...exerciseNotes(notes, exerciseId, localDate, planId), ...weekNotes(notes, localDate)].find((n) => n.loadPct !== null)?.loadPct ?? null
}

export const deloadWeeks = (notes: CoachNote[]): Set<string> => new Set(notes.filter((n) => n.deload && n.exerciseId === null && n.weekStart).map((n) => n.weekStart as string))
