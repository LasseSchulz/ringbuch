import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { RingbuchDB, setDbForTesting, getDb } from '@/database/db'
import { createAthlete, getSettings, updateSettings } from '@/database/repositories'
import {
  DuplicateSetError, addStrengthSet, deleteStrengthSession, deleteStrengthSet, ensureDefaultExercises, findOrCreateExercise, restoreStrengthSet,
  saveExercise, startStrengthSession, updateStrengthSession,
} from '@/database/strength'
import { analyzePlanFile, exportPlanFile, importPlanFile } from '@/services/planFile'
import { analyzeBackup, createBackup, restoreBackup } from '@/services/backup'

let counter = 0
beforeEach(async () => {
  setDbForTesting(new RingbuchDB(`stest-${++counter}`))
  await getDb().open()
})
afterEach(async () => {
  await getDb().delete()
  setDbForTesting(null)
})

async function setup() {
  const a = await createAthlete({ name: 'Test' })
  await updateSettings({ athleteId: a.id, onboardingDone: true })
  await ensureDefaultExercises(a.id)
  const ex = await findOrCreateExercise(a.id, 'reißen')
  const s = await startStrengthSession({ athleteId: a.id, timeZone: 'Europe/Berlin', items: [], planRef: null, at: new Date('2026-12-17T17:00:00Z') })
  return { a, ex, s }
}

describe('exercises', () => {
  it('creates the starter library once and finds names case-insensitively', async () => {
    const { a, ex } = await setup()
    await ensureDefaultExercises(a.id)
    expect(await getDb().exercises.count()).toBe(8)
    expect(ex.name).toBe('Reißen')
  })
  it('rejects duplicate names', async () => {
    const { a } = await setup()
    await expect(saveExercise({ athleteId: a.id, name: ' KNIEBEUGE ', category: 'squat' })).rejects.toThrow(/gibt es schon/)
  })
})

describe('strength sets', () => {
  it('numbers sets per exercise and adds unplanned exercises to the session', async () => {
    const { s, ex, a } = await setup()
    const squat = await findOrCreateExercise(a.id, 'Kniebeuge')
    const s1 = await addStrengthSet({ sessionId: s.id, exerciseId: ex.id, loadG: 80000, reps: 3, meanVelocityMps: 1.22, velocityLossPct: 8 })
    const s2 = await addStrengthSet({ sessionId: s.id, exerciseId: ex.id, loadG: 82500, reps: 3, meanVelocityMps: 1.18, velocityLossPct: null })
    const q1 = await addStrengthSet({ sessionId: s.id, exerciseId: squat.id, loadG: 160000, reps: 3, meanVelocityMps: null, velocityLossPct: null })
    expect([s1.setNo, s2.setNo, q1.setNo]).toEqual([1, 2, 1])
    expect(s1.localDate).toBe('2026-12-17')
    const sess = await getDb().strengthSessions.get(s.id)
    expect(sess?.items.map((i) => i.exerciseId)).toEqual([ex.id, squat.id])
  })
  it('blocks an accidental double save', async () => {
    const { s, ex } = await setup()
    const input = { sessionId: s.id, exerciseId: ex.id, loadG: 80000, reps: 3, meanVelocityMps: 1.2, velocityLossPct: null }
    await addStrengthSet(input)
    await expect(addStrengthSet(input)).rejects.toBeInstanceOf(DuplicateSetError)
    await addStrengthSet(input, { allowDuplicate: true })
    expect(await getDb().strengthSets.count()).toBe(2)
  })
  it('rejects invalid values', async () => {
    const { s, ex } = await setup()
    await expect(addStrengthSet({ sessionId: s.id, exerciseId: ex.id, loadG: 80000, reps: 0, meanVelocityMps: null, velocityLossPct: null })).rejects.toThrow()
    await expect(addStrengthSet({ sessionId: s.id, exerciseId: ex.id, loadG: 80000, reps: 3, meanVelocityMps: 9, velocityLossPct: null })).rejects.toThrow()
  })
  it('renumbers after delete and restores on undo', async () => {
    const { s, ex } = await setup()
    const ids = []
    for (const kg of [80, 82.5, 85]) ids.push((await addStrengthSet({ sessionId: s.id, exerciseId: ex.id, loadG: kg * 1000, reps: 3, meanVelocityMps: null, velocityLossPct: null })).id)
    const removed = await deleteStrengthSet(ids[1])
    let rows = (await getDb().strengthSets.toArray()).sort((a, b) => a.setNo - b.setNo)
    expect(rows.map((r) => [r.setNo, r.loadG])).toEqual([[1, 80000], [2, 85000]])
    await restoreStrengthSet(removed!)
    rows = (await getDb().strengthSets.toArray()).sort((a, b) => a.setNo - b.setNo)
    expect(rows.map((r) => [r.setNo, r.loadG])).toEqual([[1, 80000], [2, 82500], [3, 85000]])
  })
  it('cascades a date change and deletes sets with the session', async () => {
    const { s, ex } = await setup()
    await addStrengthSet({ sessionId: s.id, exerciseId: ex.id, loadG: 80000, reps: 3, meanVelocityMps: null, velocityLossPct: null })
    await updateStrengthSession(s.id, { localDate: '2026-12-16' })
    expect((await getDb().strengthSets.toArray())[0].localDate).toBe('2026-12-16')
    await deleteStrengthSession(s.id)
    expect(await getDb().strengthSets.count()).toBe(0)
    expect(await getDb().strengthSessions.count()).toBe(0)
  })
})

describe('plan file', () => {
  const file = {
    format: 'ringbuch-plan',
    version: 1,
    plans: [
      {
        name: 'KW 48–53',
        startDate: '2026-11-23',
        endDate: '2027-01-03',
        days: [
          {
            weekday: 1,
            blocks: [
              { title: 'Stöße', kind: 'throw', throws: [{ sets: 1, reps: 5, technique: 'Standstoß', shotWeightKg: 7.26 }, { sets: 4, reps: 5, technique: '6/4-Sprung', shotWeightKg: 6.8 }] },
              { title: 'Maximalkraft', kind: 'strength', strength: [{ exercise: 'Reißen', sets: 4, reps: 3, targetVelocityMps: 1.2, velocityLossPct: 20 }, { exercise: 'Hantelsprünge', category: 'other', sets: 4, reps: 3 }] },
              { title: 'Sprint', kind: 'note', text: '2x3x20m + 5kg' },
            ],
          },
        ],
      },
    ],
  }
  it('previews and imports: new exercise, technique and shot weight', async () => {
    const { a } = await setup()
    const settings = await getSettings()
    const p = await analyzePlanFile(JSON.stringify(file), a.id, settings)
    expect(p.ok).toBe(true)
    expect(p.newExercises).toEqual(['Hantelsprünge'])
    expect(p.newTechniques).toEqual(['6/4-Sprung'])
    expect(p.newWeightsG).toEqual([6800])
    expect(await importPlanFile(p.file!, a.id, settings)).toBe(1)
    const plans = await getDb().plans.toArray()
    expect(plans).toHaveLength(1)
    expect(plans[0].days).toHaveLength(7)
    const mon = plans[0].days[0]
    expect(mon.blocks.map((b) => b.kind)).toEqual(['throw', 'strength', 'note'])
    const s2 = await getSettings()
    expect(s2.shotWeightsG).toContain(6800)
    expect(mon.blocks[0].throwItems[0].technique).toBe('standing')
    expect(s2.techniques.find((t) => t.key === mon.blocks[0].throwItems[1].technique)?.label).toBe('6/4-Sprung')
    // re-import replaces instead of duplicating
    const again = await analyzePlanFile(JSON.stringify(file), a.id, s2)
    expect(again.plans[0].replaces).toBe(true)
    await importPlanFile(again.file!, a.id, s2)
    expect(await getDb().plans.count()).toBe(1)
    // export round trip keeps names
    const out = exportPlanFile(await getDb().plans.toArray(), await getDb().exercises.toArray(), await getSettings())
    expect(out.plans[0].days[0].blocks[1].strength?.map((x) => x.exercise)).toEqual(['Reißen', 'Hantelsprünge'])
    expect(out.plans[0].days[0].blocks[0].throws?.[1]).toMatchObject({ technique: '6/4-Sprung', shotWeightKg: 6.8 })
  })
  it('rejects other files and invalid plans', async () => {
    const { a } = await setup()
    const settings = await getSettings()
    expect((await analyzePlanFile('nope', a.id, settings)).errors[0]).toMatch(/JSON/)
    expect((await analyzePlanFile('{"format":"ringbuch-backup"}', a.id, settings)).errors[0]).toMatch(/keine RINGBUCH-Plandatei/)
    const bad = structuredClone(file)
    bad.plans[0].endDate = '2026-01-01'
    expect((await analyzePlanFile(JSON.stringify(bad), a.id, settings)).ok).toBe(false)
  })
})

describe('backup and migration', () => {
  it('backs up and restores plans and weight-room data', async () => {
    const { s, ex } = await setup()
    await addStrengthSet({ sessionId: s.id, exerciseId: ex.id, loadG: 80000, reps: 3, meanVelocityMps: 1.2, velocityLossPct: 10 })
    const backup = await createBackup()
    expect(backup.schemaVersion).toBe(4)
    await getDb().strengthSets.clear()
    const an = await analyzeBackup(JSON.stringify(backup))
    expect(an.ok).toBe(true)
    await restoreBackup(an.file!, 'replace')
    expect(await getDb().strengthSets.count()).toBe(1)
    expect(await getDb().exercises.count()).toBe(8)
  })
  it('accepts a schema-1 backup', async () => {
    await setup()
    const b = await createBackup()
    const v1 = { ...b, schemaVersion: 1, tables: Object.fromEntries(Object.entries(b.tables).filter(([k]) => !['plans', 'strengthSessions'].includes(k))) }
    v1.tables.exercises = []
    expect((await analyzeBackup(JSON.stringify(v1))).ok).toBe(true)
  })
  it('upgrades a version-1 database without losing data', async () => {
    const name = `migrate-${counter}`
    const v1 = new Dexie(name)
    v1.version(1).stores({ athletes: 'id', sessions: 'id, athleteId, localDate, status, type, [athleteId+localDate]', throws: 'id, athleteId, sessionId', settings: 'id' })
    await v1.open()
    await v1.table('athletes').add({ id: 'a1', name: 'Alt' })
    await v1.table('throws').add({ id: 't1', sessionId: 's1', athleteId: 'a1' })
    v1.close()
    const db = new RingbuchDB(name)
    await db.open()
    expect(db.verno).toBe(4)
    expect(await db.athletes.get('a1')).toMatchObject({ name: 'Alt' })
    expect(await db.throws.count()).toBe(1)
    expect(await db.plans.count()).toBe(0)
    await db.delete()
  })
  it('upgrades a version-2 database and accepts a schema-2 backup', async () => {
    const { s, ex } = await setup()
    await addStrengthSet({ sessionId: s.id, exerciseId: ex.id, loadG: 80000, reps: 3, meanVelocityMps: 1.2, velocityLossPct: 10 })
    const b = await createBackup()
    const set = { ...(b.tables.strengthSets![0] as Record<string, unknown>) }
    delete set.repVelocitiesMps
    const tables: Record<string, unknown[]> = { ...b.tables, strengthSets: [set] } as never
    delete tables.jumpTests
    expect((await analyzeBackup(JSON.stringify({ ...b, schemaVersion: 2, tables }))).ok).toBe(true)

    const name = `migrate2-${counter}`
    const v2 = new Dexie(name)
    v2.version(2).stores({ strengthSets: 'id, athleteId, sessionId, exerciseId, localDate', sessions: 'id' })
    await v2.open()
    await v2.table('strengthSets').add(set)
    v2.close()
    const db = new RingbuchDB(name)
    await db.open()
    expect(db.verno).toBe(4)
    expect(await db.strengthSets.toArray()).toEqual([set])
    expect(await db.jumpTests.count()).toBe(0)
    await db.delete()
  })
})
