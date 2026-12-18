/** Data access for sprint sessions. */
import { getDb } from './db'
import { sprintSessionSchema } from './schemas'
import { ValidationError } from './repositories'
import type { Id, SprintSession } from '@/types/entities'
import { newId, nowIso } from '@/utils/id'

export type SprintInput = Omit<SprintSession, 'id' | 'createdAt' | 'updatedAt'> & { id?: Id }

export async function saveSprintSession(input: SprintInput): Promise<SprintSession> {
  const db = getDb()
  const cur = input.id ? await db.sprintSessions.get(input.id) : undefined
  const now = nowIso()
  const s = { ...input, id: cur?.id ?? newId(), createdAt: cur?.createdAt ?? now, updatedAt: now }
  const r = sprintSessionSchema.safeParse(s)
  if (!r.success) throw new ValidationError(r.error.issues[0]?.message ?? 'Ungültige Daten')
  await db.sprintSessions.put(s)
  return s
}

export const deleteSprintSession = (id: Id) => getDb().sprintSessions.delete(id)
