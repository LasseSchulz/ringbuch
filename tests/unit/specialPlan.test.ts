import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getDb, RingbuchDB, setDbForTesting } from '@/database/db'
import { addTechniqueTag, createAthlete, getSettings, startSession, addThrow, updateSettings } from '@/database/repositories'
import { emptyPlanDays, savePlan } from '@/database/strength'
import { importJumpTests, saveJumpTest, type JumpTestInput } from '@/database/jumps'
import { analyzeBackup, createBackup, restoreBackup } from '@/services/backup'
import { applySpecialPlan, matchSpecialPlan, parseSetsReps, parseSpecialPlan } from '@/services/specialPlan'
import { readXlsx } from '@/services/xlsx'
import type { PlanBlock } from '@/types/entities'
import { specialSheet, xlsx } from '../helpers'

let c = 0
beforeEach(async () => {
  setDbForTesting(new RingbuchDB(`sptest-${++c}`))
  await getDb().open()
})
afterEach(async () => {
  await getDb().delete()
  setDbForTesting(null)
})
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
const athlete = async () => {
  const a = await createAthlete({ name: 'Test' })
  await updateSettings({ athleteId: a.id })
  return a.id
}
const block = (id: string, title: string, text: string | null): PlanBlock => ({ id, kind: 'note', title, text, throwItems: [], strengthItems: [] })

describe('special strength Excel', () => {
  it('reads sets and repetitions', () => {
    expect(parseSetsReps('3x 6-8')).toEqual({ sets: 3, reps: 6, repsText: '6–8' })
    expect(parseSetsReps('3x 5/Seite')).toEqual({ sets: 3, reps: 5, repsText: '5 pro Seite' })
    expect(parseSetsReps('3x5 proSeite')).toEqual({ sets: 3, reps: 5, repsText: '5 pro Seite' })
    expect(parseSetsReps('Sätze / Wdh.')).toBeNull()
  })
  it('rejects files that are not Excel', async () => {
    await expect(readXlsx(ab(Buffer.from('hello world, this is not a zip file')))).rejects.toThrow(/keine gültige Excel/)
  })
  it('fills only the special strength blocks of the plan with the same weeks', async () => {
    const aid = await athlete()
    const days = emptyPlanDays()
    days[1].blocks = [block('b1', 'Spezielle Kraft', 'Rotationsprogramm'), block('b2', 'Sprint', '4x20m')]
    days[4].blocks = [block('b3', 'Spezielle Kraft', 'Rotationsprogramm')]
    await savePlan({ athleteId: aid, name: 'KW 42–47/2026', startDate: '2026-10-12', endDate: '2026-11-22', notes: null, days })
    const phases = parseSpecialPlan(await readXlsx(ab(xlsx([specialSheet('KW 42-47'), specialSheet('KW 1-6'), { name: 'Weiteres', cells: { A1: 'x' } }]))))
    expect(phases.map((p) => p.sheet)).toEqual(['KW 42-47', 'KW 1-6'])
    expect(phases[0].days[0].exercises).toEqual([
      { name: 'Kabelrotation', sets: 3, reps: 6, repsText: '6–8', note: 'Schwer · Langsam & lang' },
      { name: 'Side Bends', sets: 2, reps: 6, repsText: '6–8 pro Seite', note: null },
    ])
    const m = matchSpecialPlan(phases, await getDb().plans.toArray())
    expect(m[0].targets.map((t) => [t.weekday, t.day.label])).toEqual([[2, 'Tag 1'], [5, 'Tag 2']])
    expect(m[1].problem).toMatch(/Kein Trainingsplan/)
    expect(await applySpecialPlan(m, aid)).toBe(1)
    // applying again must not duplicate anything
    await applySpecialPlan(matchSpecialPlan(phases, await getDb().plans.toArray()), aid)
    const p = (await getDb().plans.toArray())[0]
    expect(p.days[1].blocks).toHaveLength(2)
    expect(p.days[1].blocks[1]).toMatchObject({ title: 'Sprint', text: '4x20m' })
    expect(p.days[1].blocks[0]).toMatchObject({ kind: 'strength', text: 'Rotationsprogramm\nNicht zu viel machen!' })
    expect(p.days[1].blocks[0].strengthItems.map((i) => i.repsText)).toEqual(['6–8', '6–8 pro Seite'])
    expect(await getDb().exercises.where('athleteId').equals(aid).count()).toBe(3)
  })
})

describe('jump tests and counted throws in the database', () => {
  const t = (aid: string, over: Partial<JumpTestInput> = {}): JumpTestInput => ({
    athleteId: aid, localDate: '2026-10-05', type: 'SJ', boxHeightCm: null, reportBests: [], source: 'pdf', notes: null,
    attempts: [{ heightCm: 43, contactMs: null, rsi: null, heightImpulseCm: null, maxForceN: null, relForcePct: null, flagged: false }], ...over,
  })
  it('re-import replaces the import but never a manual test; backup keeps everything', async () => {
    const aid = await athlete()
    await saveJumpTest(t(aid, { source: 'manual' }))
    await importJumpTests([t(aid)])
    await importJumpTests([t(aid)])
    expect(await getDb().jumpTests.count()).toBe(2)
    const b = await createBackup()
    await getDb().jumpTests.clear()
    const an = await analyzeBackup(JSON.stringify(b))
    expect(an.ok).toBe(true)
    await restoreBackup(an.file!, 'replace')
    expect(await getDb().jumpTests.count()).toBe(2)
  })
  it('needs at least one height', async () => {
    const aid = await athlete()
    await expect(saveJumpTest(t(aid, { attempts: [{ ...t(aid).attempts[0], heightCm: null }] }))).rejects.toThrow(/Sprunghöhe/)
  })
  it('counts identical throws without distance and stores an own focus once', async () => {
    const aid = await athlete()
    const s = await startSession({ athleteId: aid, type: 'technique', environment: 'indoor', shotWeightG: 7260, technique: 'standing', timeZone: 'Europe/Berlin', withDistance: false })
    expect(s.withDistance).toBe(false)
    for (let i = 0; i < 3; i++) await addThrow({ sessionId: s.id, status: 'valid', distanceCm: null, shotWeightG: 7260, technique: 'standing', allowRepeat: true })
    expect(await getDb().throws.count()).toBe(3)
    const key = await addTechniqueTag('Block früher')
    expect(await addTechniqueTag(' block FRÜHER ')).toBe(key)
    expect((await getSettings()).techniqueTags.filter((x) => x.label === 'Block früher')).toHaveLength(1)
  })
})
