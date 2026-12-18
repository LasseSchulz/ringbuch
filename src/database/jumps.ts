/** Data access for jump tests. */
import { getDb } from './db'
import { jumpTestSchema } from './schemas'
import { ValidationError } from './repositories'
import type { Id, JumpTest } from '@/types/entities'
import { newId, nowIso } from '@/utils/id'
import { seriesKey } from '@/analytics/jumps'

export type JumpTestInput = Omit<JumpTest, 'id' | 'createdAt' | 'updatedAt'> & { id?: Id }

export async function saveJumpTest(input: JumpTestInput): Promise<JumpTest> {
  const db = getDb()
  const cur = input.id ? await db.jumpTests.get(input.id) : undefined
  const now = nowIso()
  const t = { ...input, id: cur?.id ?? input.id ?? newId(), createdAt: cur?.createdAt ?? now, updatedAt: now, boxHeightCm: input.type === 'DJ' ? input.boxHeightCm : null }
  const r = jumpTestSchema.safeParse(t)
  if (!r.success) throw new ValidationError(r.error.issues[0]?.message ?? 'Ungültige Daten')
  await db.jumpTests.put(t)
  return t
}

export async function deleteJumpTest(id: Id): Promise<JumpTest | null> {
  const db = getDb()
  const cur = await db.jumpTests.get(id)
  if (cur) await db.jumpTests.delete(id)
  return cur ?? null
}

export async function restoreJumpTest(t: JumpTest): Promise<void> {
  await getDb().jumpTests.put(t)
}

/** Earlier import of the same report: same day and same test. Manual entries are never matched. */
export const importedTwin = (tests: JumpTest[], t: Pick<JumpTest, 'localDate' | 'type' | 'boxHeightCm'>) =>
  tests.find((x) => x.source === 'pdf' && x.localDate === t.localDate && seriesKey(x) === seriesKey(t))

/** Saves the tests of a report; a repeated import of the same report replaces its tests. */
export async function importJumpTests(tests: JumpTestInput[]): Promise<number> {
  const db = getDb()
  await db.transaction('rw', db.jumpTests, async () => {
    const all = await db.jumpTests.toArray()
    for (const t of tests) await saveJumpTest({ ...t, id: importedTwin(all.filter((x) => x.athleteId === t.athleteId), t)?.id })
  })
  return tests.length
}
