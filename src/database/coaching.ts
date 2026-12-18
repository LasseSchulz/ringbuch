/** Competitions and notes: written by the athlete and by the trainer. */
import { getDb } from './db'
import { coachNoteSchema, competitionSchema } from './schemas'
import { ValidationError } from './repositories'
import type { CoachNote, Competition, Id } from '@/types/entities'
import { newId, nowIso } from '@/utils/id'

function check<T>(schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown; error?: { issues: { message: string }[] } } }, value: T): T {
  const r = schema.safeParse(value)
  if (!r.success) throw new ValidationError(r.error?.issues[0]?.message ?? 'Ungültige Eingabe')
  return r.data as T
}

export type CompetitionInput = Pick<Competition, 'athleteId' | 'name' | 'localDate' | 'startTime' | 'location' | 'environment' | 'importance' | 'shotWeightG' | 'status' | 'placement' | 'goals' | 'notes'> & { id?: Id }

export async function saveCompetition(input: CompetitionInput): Promise<Competition> {
  const db = getDb()
  const now = nowIso()
  const cur = input.id ? await db.competitions.get(input.id) : undefined
  const c = check<Competition>(competitionSchema, {
    category: null, fieldSize: null, conditions: null, resultSource: null, sessionId: null,
    ...cur,
    ...input,
    id: cur?.id ?? newId(),
    createdAt: cur?.createdAt ?? now,
    updatedAt: now,
  })
  await db.competitions.put(c)
  return c
}

export const deleteCompetition = (id: Id) => getDb().competitions.delete(id)

export type NoteInput = Omit<CoachNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: Id }

export async function saveCoachNote(input: NoteInput): Promise<CoachNote> {
  const db = getDb()
  const now = nowIso()
  const cur = input.id ? await db.coachNotes.get(input.id) : undefined
  const n = check<CoachNote>(coachNoteSchema, { ...input, text: input.text?.trim() || null, id: cur?.id ?? newId(), createdAt: cur?.createdAt ?? now, updatedAt: now })
  await db.coachNotes.put(n)
  return n
}

export const deleteCoachNote = (id: Id) => getDb().coachNotes.delete(id)
