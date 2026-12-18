/** Data access for the daily check. One record per day: the id is made from the date, so two devices never create two. */
import { getDb } from './db'
import { checkInSchema } from './schemas'
import { ValidationError } from './repositories'
import type { DailyCheckIn } from '@/types/entities'
import { nowIso } from '@/utils/id'

export type CheckInInput = Omit<DailyCheckIn, 'id' | 'createdAt' | 'updatedAt'>
const idFor = (localDate: string) => `check-${localDate}`

export async function saveCheckIn(input: CheckInInput, previousDate?: string): Promise<DailyCheckIn> {
  const db = getDb()
  const id = idFor(input.localDate)
  const now = nowIso()
  const cur = await db.checkIns.get(id)
  const c: DailyCheckIn = { ...input, id, createdAt: cur?.createdAt ?? now, updatedAt: now }
  const r = checkInSchema.safeParse(c)
  if (!r.success) throw new ValidationError(r.error.issues[0]?.message ?? 'Ungültige Daten')
  await db.transaction('rw', db.checkIns, async () => {
    if (previousDate && previousDate !== input.localDate) await db.checkIns.delete(idFor(previousDate))
    await db.checkIns.put(c)
  })
  return c
}

export const deleteCheckIn = (localDate: string) => getDb().checkIns.delete(idFor(localDate))
