import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { checkScore, parseHealthSleep, recoveryTrend } from '@/analytics/recovery'
import { blockReport, firstLast, seasonReport, type TrainingData } from '@/analytics/blocks'
import { deleteCheckIn, saveCheckIn, type CheckInInput } from '@/database/checkIns'
import { getDb, RingbuchDB, setDbForTesting } from '@/database/db'
import { emptyPlanDays } from '@/database/strength'
import { analyzeBackup, createBackup } from '@/services/backup'
import type { DailyCheckIn, SprintSession, StrengthSession, StrengthSet, Throw, TrainingPlan, TrainingSession } from '@/types/entities'
import { addDays } from '@/utils/dates'

const input = (localDate: string, p: Partial<CheckInInput> = {}): CheckInInput => ({ athleteId: 'a', localDate, sleepMin: 450, deepMin: null, remMin: null, awakeMin: null, sleepFrom: null, sleepTo: null, sleepSource: 'manual', sleepQuality: 4, bodyFeel: 3, soreness: 2, mood: null, stress: null, notes: null, ...p })
const check = (d: string, p: Partial<CheckInInput> = {}) => ({ ...input(d, p), id: d, createdAt: '', updatedAt: '' }) as DailyCheckIn

describe('sleep from Apple Health', () => {
  const night = ['Im Bett 17.12.2026, 22:40 18.12.2026, 07:05', 'Kern 17.12.2026, 23:00 18.12.2026, 01:00', 'Tief 18.12.2026, 01:00 18.12.2026, 02:00', 'Wach 18.12.2026, 02:00 18.12.2026, 02:15', 'REM 18.12.2026, 02:15 18.12.2026, 03:45', 'Kern 18.12.2026, 03:45 18.12.2026, 06:45']
  it('adds the stages without time awake and in bed', () => {
    expect(parseHealthSleep(night.join('\n'), '2026-12-18')).toEqual({ sleepMin: 450, deepMin: 60, remMin: 90, awakeMin: 15, from: '23:00', to: '06:45' })
  })
  it('counts two sources only once and leaves naps and other nights out', () => {
    const extra = ['Schlafend 17.12.2026, 23:10 18.12.2026, 06:30', 'Kern 18.12.2026, 14:00 18.12.2026, 14:40', 'Kern 16.12.2026, 23:00 17.12.2026, 08:00']
    expect(parseHealthSleep([...extra, ...night].join('\n'), '2026-12-18')?.sleepMin).toBe(465)
    expect(parseHealthSleep(extra.join('\n'), '2026-12-17')).toMatchObject({ sleepMin: 540, deepMin: null })
  })
  it('understands other date formats and the change to winter time', () => {
    expect(parseHealthSleep('Core;2026-12-17T23:00:00+01:00;2026-12-18T06:00:00+01:00', '2026-12-18')?.sleepMin).toBe(420)
    expect(parseHealthSleep('Asleep 17. Dez. 2026 um 23:00 18. Dez. 2026 um 06:00', '2026-12-18')?.sleepMin).toBe(420)
    expect(parseHealthSleep('Kern 17.12.26, 23:00:10 18.12.26, 06:00:10', '2026-12-18')?.sleepMin).toBe(420)
    expect(parseHealthSleep('Kern 2026-10-24T23:00:00+02:00 2026-10-25T06:00:00+01:00', '2026-10-25')?.sleepMin).toBe(480)
  })
  it('refuses everything else', () => {
    for (const t of ['', 'Hallo', 'Im Bett 17.12.2026, 23:00 18.12.2026, 06:00', 'Kern 17.12.2026 18.12.2026', 'Kern 99.99.2026, 23:00 18.12.2026, 06:00']) expect(parseHealthSleep(t, '2026-12-18')).toBeNull()
    expect(parseHealthSleep(night.join('\n'), '2026-12-19')).toBeNull()
  })
})

describe('averages', () => {
  it('needs three answers for a score and seven days for a comparison', () => {
    expect(checkScore(check('2026-12-01'))).toBe(3)
    expect(checkScore(check('2026-12-01', { soreness: null }))).toBeNull()
    const t = '2026-12-18'
    const few = [check(t, { sleepMin: 400 }), check(addDays(t, -1), { sleepMin: null }), ...[7, 8, 9].map((d) => check(addDays(t, -d)))]
    expect(recoveryTrend(few, t)).toMatchObject({ week: { sleepMin: 400, sleepDays: 1, scoreDays: 2 }, usual: { sleepMin: null, score: null } })
    expect(recoveryTrend([...few, ...[10, 11, 12, 13].map((d) => check(addDays(t, -d)))], t).usual.sleepMin).toBe(450)
  })
})

describe('storage', () => {
  let n = 0
  beforeEach(() => setDbForTesting(new RingbuchDB(`rec-${++n}`)))
  afterEach(async () => { await getDb().delete(); setDbForTesting(null) })
  it('keeps one check per day, moves it, validates it and is part of the backup', async () => {
    await saveCheckIn(input('2026-12-18'))
    await saveCheckIn(input('2026-12-18', { sleepMin: 400 }))
    expect((await getDb().checkIns.toArray()).map((c) => c.sleepMin)).toEqual([400])
    await saveCheckIn(input('2026-12-17'), '2026-12-18')
    expect((await getDb().checkIns.toArray()).map((c) => c.localDate)).toEqual(['2026-12-17'])
    await expect(saveCheckIn(input('2026-12-18', { sleepMin: 1300 }))).rejects.toThrow(/Schlaf/)
    expect(await analyzeBackup(JSON.stringify(await createBackup()))).toMatchObject({ ok: true, counts: { checkIns: 1 } })
    await deleteCheckIn('2026-12-17')
    expect(await getDb().checkIns.count()).toBe(0)
  })
  it('migrates schema v6 without touching data', async () => {
    const name = `rec-mig-${++n}`
    const old = new Dexie(name)
    old.version(6).stores({ sessions: 'id, athleteId, localDate, status, type, [athleteId+localDate]', sprintSessions: 'id, athleteId, localDate' })
    await old.table('sessions').add({ id: 's', localDate: '2026-12-01', notes: 'alt' })
    old.close()
    const db = new RingbuchDB(name)
    await db.open()
    expect(db.verno).toBe(7)
    expect(await db.sessions.get('s')).toEqual({ id: 's', localDate: '2026-12-01', notes: 'alt' })
    await db.delete()
  })
})

describe('week by week and seasons', () => {
  const b = { createdAt: '', updatedAt: '', athleteId: 'a' }
  const plan: TrainingPlan = { ...b, id: 'p', name: 'P', startDate: '2026-10-05', endDate: '2026-10-25', notes: null, days: emptyPlanDays() }
  const set = (d: string, kg: number, v: number) => ({ ...b, id: d + kg, sessionId: d, localDate: d, exerciseId: 'sq', loadG: kg * 1000, reps: 5, meanVelocityMps: v, velocityLossPct: null }) as unknown as StrengthSet
  const thr = (d: string, cm: number, context = 'training') => ({ ...b, id: d + cm, sessionId: d, localDate: d, distanceCm: cm, shotWeightG: 7260, technique: 'glide', status: 'valid', context }) as unknown as Throw
  const data: TrainingData = {
    sessions: [{ ...b, id: 'x', localDate: '2026-10-05', rpe: 6, durationMin: 60, wentWell: 'Druckbein' } as unknown as TrainingSession, { ...b, id: 'y', localDate: '2027-05-01', rpe: null, durationMin: null } as unknown as TrainingSession],
    throws: [thr('2026-10-05', 1700), thr('2026-10-19', 1760), thr('2026-10-19', 1900, 'competition'), thr('2027-05-01', 1800)],
    strengthSessions: [{ ...b, id: '2026-10-13', localDate: '2026-10-13', rpe: null, durationMin: null, items: [], wentBadly: 'müde' } as unknown as StrengthSession],
    strengthSets: [set('2026-10-06', 150, 0.45), set('2026-10-13', 150, 0.48), set('2026-10-20', 150, 0.5)],
    jumpTests: [],
    sprintSessions: [{ ...b, id: 'z', localDate: '2026-10-07', runs: [{ set: 1, distanceCm: 2000, timeMs: 3700, topSpeedMps: 6.8, loadG: 5000 }], target: null, source: 'manual', notes: null } as SprintSession],
    checkIns: [check('2026-10-05', { sleepMin: 420 }), check('2026-10-06', { sleepMin: 480 })],
  }
  it('puts the same content of every week side by side', () => {
    const r = blockReport(plan, [plan], data, new Set(), '2026-12-18')
    const row = (k: string) => r.weekRows.find((x) => x.kind === k)!
    expect(row('exercise').cells.map((c) => c?.set?.velocity)).toEqual([0.45, 0.48, 0.5])
    expect(row('throw').cells.map((c) => c?.value ?? null)).toEqual([1700, null, 1760])
    expect(row('sprint').cells.map((c) => c?.value ?? null)).toEqual([6.8, null, null])
    expect(row('sleep').cells[0]?.value).toBe(450)
    expect(firstLast(row('throw'), r.weeks)).toEqual([0, 2])
    expect(firstLast(row('sprint'), r.weeks)).toBeNull()
    const deload = blockReport(plan, [plan], data, new Set(['2026-10-19']), '2026-12-18')
    expect(firstLast(deload.weekRows.find((x) => x.kind === 'exercise')!, deload.weeks)).toEqual([0, 1])
    expect(r.reflections).toEqual([{ localDate: '2026-10-13', kind: 'strength', wentWell: null, wentBadly: 'müde' }, { localDate: '2026-10-05', kind: 'throw', wentWell: 'Druckbein', wentBadly: null }])
  })
  it('separates seasons and leaves sleep out for the trainer', () => {
    const season = (id: string, startDate: string, endDate: string) => seasonReport({ ...b, id, name: id, startDate, endDate, peakDate: null }, [plan], data, new Set(), '2026-12-18')
    expect(season('Halle', '2026-10-01', '2027-03-15')).toMatchObject({ state: 'current', plan: null, throwCount: 3, weekRows: [], competitions: [{ best: 1900 }] })
    expect(season('Freiluft', '2027-03-16', '2027-09-30')).toMatchObject({ state: 'future', throwCount: 1, competitions: [] })
    const trainer = blockReport(plan, [plan], { ...data, checkIns: [] }, new Set(), '2026-12-18')
    expect(trainer.weekRows.some((x) => x.kind === 'sleep' || x.kind === 'check')).toBe(false)
  })
})
