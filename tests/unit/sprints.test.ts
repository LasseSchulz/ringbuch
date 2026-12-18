import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { attendance, blockReport, type TrainingData } from '@/analytics/blocks'
import { checkSprint, parseSprintPlan, planSprint, sprintGroups, sprintHistory, sprintSeries } from '@/analytics/sprints'
import { getDb, RingbuchDB, setDbForTesting } from '@/database/db'
import { deleteSprintSession, saveSprintSession } from '@/database/sprints'
import { emptyPlanDays } from '@/database/strength'
import { analyzeBackup, createBackup } from '@/services/backup'
import { cut, flatten, viewToSource } from '@/services/sprintPhoto/image'
import { findGrid, findRows, parseRuns, readCell, toLayout, type LayoutWord, type OcrWord } from '@/services/sprintPhoto/parse'
import type { SprintRun, SprintSession, TrainingPlan } from '@/types/entities'

const run = (timeMs: number, p: Partial<SprintRun> = {}): SprintRun => ({ set: 1, distanceCm: 2000, timeMs, topSpeedMps: null, loadG: 10_000, splitDistanceCm: null, splitTimeMs: null, ...p })
const day = (localDate: string, runs: SprintRun[], p: Partial<SprintSession> = {}): SprintSession => ({ id: localDate, athleteId: 'a', createdAt: '', updatedAt: '', localDate, runs, target: null, source: 'manual', notes: null, ...p })

describe('planned sprints', () => {
  it('reads sets, distance, resistance and target time', () => {
    expect(parseSprintPlan('Sprint', "1080 · 2x3x20m + 10kg (WP: 4' / SP: 6')")).toEqual({ sets: 2, reps: 3, distanceCm: 2000, loadG: 10_000, timeMs: null })
    expect(parseSprintPlan('Sprint', '4x20m + 5kg')).toEqual({ sets: 1, reps: 4, distanceCm: 2000, loadG: 5000, timeMs: null })
    expect(parseSprintPlan('1080', '2 × 3 × 20 m + 7,5 kg, Ziel 3,80 s')).toEqual({ sets: 2, reps: 3, distanceCm: 2000, loadG: 7500, timeMs: 3800 })
  })
  it('leaves other running blocks alone', () => {
    expect(parseSprintPlan('Lauf-ABC', '5 Übungen à 2x30m')).toBeNull()
    expect(parseSprintPlan('Sprintzirkel', '30m Hütchen · 30m ZWL · 30m Ablauf – je 2x3')).toBeNull()
    expect(parseSprintPlan('Sprünge', 'Sprunglauf ZWL 5x30m')).toBeNull()
    expect(parseSprintPlan('Sprint', 'locker')).toBeNull()
  })
})

describe('analysis', () => {
  const s = [day('2026-12-02', [run(4050), run(3720), run(3790)]), day('2026-12-09', [run(3700), run(3500, { loadG: 5000 })]), day('2026-12-09', [run(3650)], { id: 'x' })]
  it('never mixes distances or loads', () => {
    expect(sprintSeries(s).map((x) => x.loadG)).toEqual([10_000, 5000])
    const h = sprintHistory(s, '2000|10000')
    expect(h.map((d) => [d.localDate, d.best, d.runs.length])).toEqual([['2026-12-02', 3720, 3], ['2026-12-09', 3650, 2]])
    expect(h[0].mean).toBeCloseTo(3853.3, 1)
    expect(h[0].dropPct).toBeCloseTo(3.58, 2)
    expect(h[1].dropPct).toBeNull()
  })
  it('compares with the plan', () => {
    const t = { sets: 2, reps: 3, distanceCm: 2000, loadG: 5000, timeMs: 3750 }
    expect(checkSprint(s[0].runs, t)).toEqual({ planned: 6, done: 3, otherLoad: 3, otherDistance: 0, inTime: 1 })
    expect(checkSprint([run(3600, { loadG: null })], { ...t, timeMs: null })).toMatchObject({ otherLoad: 0, inTime: null })
    expect(checkSprint(s[0].runs, null)).toBeNull()
    expect(sprintGroups([run(3800, { topSpeedMps: 6.7 }), run(3700)])[0].topSpeed).toBe(6.7)
  })
  it('counts sprint days of a block', () => {
    const days = emptyPlanDays()
    days[2].blocks.push({ id: 'b', title: 'Sprint', kind: 'note', text: '1080 · 2x3x20m + 10kg', throwItems: [], strengthItems: [] })
    const plan: TrainingPlan = { id: 'p', athleteId: 'a', createdAt: '', updatedAt: '', name: 'p', startDate: '2026-11-30', endDate: '2026-12-20', notes: null, days }
    const data: TrainingData = { sessions: [], throws: [], strengthSessions: [], strengthSets: [], jumpTests: [], sprintSessions: s }
    expect(planSprint(days[2])).not.toBeNull()
    expect(attendance([plan], data, '2026-11-30', '2026-12-20', '2026-12-18').sprint).toEqual({ planned: 3, done: 2 })
    const r = blockReport(plan, [plan], data, new Set(), '2026-12-18')
    expect(r.sprints.find((x) => x.loadG === 10_000)).toMatchObject({ days: 2, runs: 5, best: 3650 })
    expect(r.weeks.map((w) => w.days)).toEqual([1, 1, 0])
  })
})

describe('storage', () => {
  let n = 0
  beforeEach(() => setDbForTesting(new RingbuchDB(`sprint-${++n}`)))
  afterEach(async () => { await getDb().delete(); setDbForTesting(null) })
  const input = { athleteId: 'a', localDate: '2026-12-16', runs: [run(3770)], target: null, source: 'photo' as const, notes: null }
  it('saves, changes, validates, deletes and is part of the backup', async () => {
    const s = await saveSprintSession(input)
    expect((await saveSprintSession({ ...input, id: s.id, notes: 'x' })).createdAt).toBe(s.createdAt)
    await expect(saveSprintSession({ ...input, runs: [] })).rejects.toThrow(/Mindestens ein Lauf/)
    await expect(saveSprintSession({ ...input, runs: [run(99)] })).rejects.toThrow(/Zeit/)
    expect(await analyzeBackup(JSON.stringify(await createBackup()))).toMatchObject({ ok: true, counts: { sprintSessions: 1 } })
    await deleteSprintSession(s.id)
    expect(await getDb().sprintSessions.count()).toBe(0)
  })
  it('migrates schema v5 without touching data', async () => {
    const name = `sprint-mig-${++n}`
    const old = new Dexie(name)
    old.version(5).stores({ jumpTests: 'id, athleteId, localDate, type', syncMeta: 'id' })
    await old.table('jumpTests').add({ id: 'j', localDate: '2026-12-01' })
    old.close()
    const db = new RingbuchDB(name)
    await db.open()
    expect(await db.jumpTests.get('j')).toEqual({ id: 'j', localDate: '2026-12-01' })
    expect(await db.sprintSessions.count()).toBe(0)
    await db.delete()
  })
})

describe('photo', () => {
  it('reads cells, adds a lost decimal separator and rejects nonsense', () => {
    expect(readCell('4,05 s', 'time')).toEqual({ value: 4.05, split: null, weight: 2 })
    expect(readCell('372s', 'time')).toEqual({ value: 3.72, split: null, weight: 1 })
    expect(readCell('3,77 (0,74) s', 'time')).toEqual({ value: 3.77, split: 0.74, weight: 2 })
    expect(readCell('20,0 (5,0) m', 'dist')).toEqual({ value: 20, split: 5, weight: 2 })
    expect(readCell('2000m', 'dist')?.value).toBe(20)
    expect(readCell('100kg', 'load')?.value).toBe(10)
    expect(readCell('99,99', 'speed')).toBeNull()
    expect(readCell('abc', 'time')).toBeNull()
  })
  // x positions of the software, tilted and scaled
  const at = (text: string, u: number, v: number): OcrWord => {
    const x = 50 + u * 2
    const y = 100 + v * 2 + (x - 50) * 0.03
    return { text, x0: x, x1: x + text.length * 14, y0: y - 12, y1: y + 12 }
  }
  const head = [['SET', 80], ['NO', 144], ['DIST', 205], ['TIME', 343], ['TOP', 481], ['SPEED', 514], ['LOAD', 599]].map(([t, u]) => at(t as string, u as number, 0))
  const line = (v: number, no: string, dist: string, time: string, speed: string, load: string) => [at(no, 142, v), at(dist, 202, v), at(time, 339, v), at(speed, 477, v), at(load, 595, v)]
  const read = (body: OcrWord[], passes = 2) => {
    const g = findGrid([...head, ...body])!
    const words: LayoutWord[] = Array.from({ length: passes }, (_, pass) => body.map((w) => {
      const y = (w.y0 + w.y1) / 2
      return { text: w.text, u0: toLayout(g, w.x0, y).u, u1: toLayout(g, w.x1, y).u, v: toLayout(g, (w.x0 + w.x1) / 2, y).v, pass }
    })).flat()
    return parseRuns(words, findRows(words))
  }
  it('finds the tilted table and starts a new set when the numbering restarts', () => {
    const runs = read([...line(65, '1', '20,00', '3,51', '7,12', '5,0'), ...line(91, '2', '20,00', '3,48', '7,20', '5,0'), ...line(140, '1', '20,00', '3,55', '7,08', '5,0')])
    expect(runs.map((r) => [r.set, r.timeMs, r.topSpeedMps, r.loadG, r.check.length])).toEqual([[1, 3510, 7.12, 5000, 0], [1, 3480, 7.2, 5000, 0], [2, 3550, 7.08, 5000, 0]])
  })
  it('marks what cannot be right or was read only once', () => {
    expect(read(line(65, '1', '20,00', '1,73', '6,83', '10,0'))[0].check.length).toBeGreaterThan(0)
    expect(read(line(65, '1', '20,00', '3,72', '6,83', '10,0'), 1)[0].check).toContain('time')
  })
  it('refuses other pictures', () => {
    expect(findGrid([at('Training', 80, 0), at('LOAD', 300, 0), at('3,40', 400, 0)])).toBeNull()
  })
  it('straightens and evens out the image', () => {
    const v = { x: 10, y: 20, w: 100, h: 50, scale: 2, slope: 0.1 }
    expect(viewToSource(v, 20, 10)).toEqual({ x: 20, y: 26 })
    const g = { data: new Uint8ClampedArray(100).fill(80), w: 10, h: 10 }
    g.data[55] = 20
    const f = flatten(g, 4)
    expect(f.data[0]).toBe(255)
    expect(f.data[55]).toBe(0)
    expect(cut(g, { x: 0, y: 0, w: 10, h: 10, scale: 2, slope: 0 }).w).toBe(20)
  })
})
