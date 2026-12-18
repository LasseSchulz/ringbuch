import { describe, expect, it } from 'vitest'
import { loadInTargetZone, exerciseHistory, isExtrapolated, loadAtVelocity, lvProfile, targetHitRate, totalVolumeKg, phaseMatrix, setVerdict, stopVelocity, summarizeReps, velocityLossStatus, weeklyVolume } from '@/analytics/strength'
import { planForDate, weekdayOf, emptyPlanDays, strengthItemsForDay } from '@/database/strength'
import { parseSetFields, typeVelocity } from '@/features/strength/setInput'
import { fmtLoadKg, fmtMps, parseDecimal } from '@/utils/units'
import type { StrengthSet, TrainingPlan } from '@/types/entities'

let n = 0
function mkSet(p: Partial<StrengthSet> & { loadG: number }): StrengthSet {
  n++
  return {
    id: `x${n}`, athleteId: 'a', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', exerciseId: 'e1', sessionId: 's1',
    localDate: '2026-12-14', setNo: n, reps: 3, meanVelocityMps: null, peakVelocityMps: null, velocityLossPct: null, meanPowerW: null,
    peakPowerW: null, rpe: null, source: 'manual', importBatchId: null, notes: null, ...p,
  }
}

describe('load–velocity profile', () => {
  // exact line v = 2.0 − 0.01·kg
  const exact = [60, 70, 80, 90].map((kg) => mkSet({ loadG: kg * 1000, meanVelocityMps: 2 - 0.01 * kg }))
  it('fits an exact linear relation', () => {
    const p = lvProfile(exact)!
    expect(p.slope).toBeCloseTo(-0.01, 6)
    expect(p.intercept).toBeCloseTo(2, 6)
    expect(p.r2).toBeCloseTo(1, 6)
    expect(loadAtVelocity(p, 1.2)).toBeCloseTo(80, 6)
    expect(isExtrapolated(p, 80)).toBe(false)
    expect(isExtrapolated(p, 120)).toBe(true)
  })
  it('needs ≥ 4 sets with velocity', () => {
    expect(lvProfile(exact.slice(0, 3))).toBeNull()
    expect(lvProfile([...exact.slice(0, 3), mkSet({ loadG: 100000, meanVelocityMps: null })])).toBeNull()
  })
  it('needs a load spread of at least 15 %', () => {
    const narrow = [80, 81, 82, 83].map((kg) => mkSet({ loadG: kg * 1000, meanVelocityMps: 2 - 0.01 * kg }))
    expect(lvProfile(narrow)).toBeNull()
  })
  it('rejects a non-negative slope', () => {
    const flat = [60, 70, 80, 90].map((kg) => mkSet({ loadG: kg * 1000, meanVelocityMps: 1 + 0.001 * kg }))
    expect(lvProfile(flat)).toBeNull()
  })
})

describe('target zone', () => {
  it('averages loads of sets within ±0.05 m/s', () => {
    const sets = [mkSet({ loadG: 150000, meanVelocityMps: 0.4 }), mkSet({ loadG: 155000, meanVelocityMps: 0.35 }), mkSet({ loadG: 160000, meanVelocityMps: 0.3 }), mkSet({ loadG: 140000, meanVelocityMps: null })]
    expect(loadInTargetZone(sets, 0.4)).toEqual({ kg: 152.5, n: 2 })
    expect(loadInTargetZone(sets, 1.0)).toBeNull()
  })
})

describe('targets', () => {
  const item = { targetVelocityMps: 0.7, velocityLossPct: 20 }
  const verdict = (reps: (number | null)[]) => {
    const r = summarizeReps(reps)
    return setVerdict({ repVelocitiesMps: reps, meanVelocityMps: r.mean, velocityLossPct: r.lossPct }, item)
  }
  it('mean, fastest and loss from every repetition', () => {
    expect(summarizeReps([0.72, 0.75, 0.6])).toEqual({ mean: 0.69, fastest: 0.75, lossPct: 20, captured: 3 })
    // last repetition missing → loss unknown instead of wrong
    expect(summarizeReps([0.72, null, null])).toMatchObject({ mean: 0.72, lossPct: null, captured: 1 })
    expect(summarizeReps([0.8, 0.7, null]).lossPct).toBeNull()
    expect(summarizeReps([0.7, 0.75]).lossPct).toBe(0)
    expect(summarizeReps([null, null])).toEqual({ mean: null, fastest: null, lossPct: null, captured: 0 })
  })
  it('lighter, faster sets are neutral; loss and too heavy are flagged', () => {
    expect(verdict([0.95, 0.94, 0.93])).toBe('light')
    expect(verdict([0.72, 0.7, 0.66])).toBe('good')
    expect(verdict([0.65, 0.64, 0.63])).toBe('good')
    expect(verdict([0.75, 0.7, 0.62])).toBe('good')
    expect(verdict([0.72, 0.65, 0.5])).toBe('loss')
    expect(verdict([0.6, 0.58, 0.55])).toBe('heavy')
    expect(verdict([null, null])).toBe('none')
    expect(setVerdict({ meanVelocityMps: 0.7, velocityLossPct: null }, null)).toBe('none')
  })
  it('set ended early = too heavy; examples from the athlete', () => {
    const judge = (reps: number[], plan: { targetVelocityMps: number; velocityLossPct: number; plannedReps: number }) => {
      const r = summarizeReps(reps)
      return setVerdict({ reps: reps.length, repVelocitiesMps: reps, meanVelocityMps: r.mean, velocityLossPct: r.lossPct }, plan)
    }
    const snatch = { targetVelocityMps: 1.2, velocityLossPct: 20, plannedReps: 3 }
    expect(summarizeReps([1.23, 1.13, 1.0]).lossPct).toBe(18.7)
    expect(judge([1.23, 1.13, 1.0], snatch)).toBe('good')
    const squat = { targetVelocityMps: 0.6, velocityLossPct: 20, plannedReps: 8 }
    expect(judge([0.62, 0.61, 0.59, 0.57, 0.55, 0.53, 0.51, 0.5], squat)).toBe('good')
    expect(judge([0.62, 0.6, 0.57, 0.53, 0.5, 0.47], squat)).toBe('stopped')
    expect(judge([0.62, 0.6, 0.56, 0.52], squat)).toBe('stopped')
    // all repetitions done, but the last one below the limit
    expect(judge([0.62, 0.6, 0.57, 0.55, 0.53, 0.51, 0.5, 0.46], squat)).toBe('loss')
    // light ramp-up set with fewer repetitions is fine
    expect(judge([0.9, 0.89, 0.88], squat)).toBe('light')
  })
  it('stop velocity is the lowest value within the limit', () => {
    expect(stopVelocity(1.2, 20)).toBe(0.96)
    expect(stopVelocity(1.23, 20)).toBe(0.99)
    expect(stopVelocity(1.2, null)).toBeNull()
  })
  it('velocity loss limit', () => {
    expect(velocityLossStatus({ velocityLossPct: 10 }, 10)).toBe('ok')
    expect(velocityLossStatus({ velocityLossPct: 10.5 }, 10)).toBe('over')
    expect(velocityLossStatus({ velocityLossPct: null }, 10)).toBe('unknown')
  })
  it('hit rate only counts sets with velocity and target', () => {
    const session = { items: [{ exerciseId: 'e1', plannedSets: 4, plannedReps: 3, targetVelocityMps: 1.2, velocityLossPct: 10 }] }
    const sets = [mkSet({ loadG: 80000, meanVelocityMps: 1.25 }), mkSet({ loadG: 85000, meanVelocityMps: 1.1 }), mkSet({ loadG: 85000 }), mkSet({ loadG: 50000, exerciseId: 'e2', meanVelocityMps: 1 })]
    expect(targetHitRate(session, sets)).toEqual({ hit: 1, measured: 2 })
    // ramp-up set does not change the rate
    expect(targetHitRate(session, [...sets, mkSet({ loadG: 60000, meanVelocityMps: 1.5 })])).toEqual({ hit: 1, measured: 2 })
  })
})

describe('load and velocity per training phase', () => {
  it('keeps the fastest velocity per load and phase', () => {
    const phase = (d: string) => (d < '2026-11-01' ? { key: 'p1', label: 'P1', startDate: '2026-10-01' } : d < '2026-12-01' ? { key: 'p2', label: 'P2', startDate: '2026-11-01' } : null)
    const m = phaseMatrix(
      [
        mkSet({ localDate: '2026-11-10', loadG: 80000, meanVelocityMps: 0.8 }),
        mkSet({ localDate: '2026-10-10', loadG: 80000, meanVelocityMps: 0.7, repVelocitiesMps: [0.74, 0.66] }),
        mkSet({ localDate: '2026-10-12', loadG: 80000, meanVelocityMps: 0.71 }),
        mkSet({ localDate: '2026-12-10', loadG: 90000, meanVelocityMps: 0.6 }),
        mkSet({ localDate: '2026-12-10', loadG: 95000 }),
      ],
      phase,
    )
    expect(m.phases.map((p) => p.label)).toEqual(['Ohne Plan', 'P1', 'P2'])
    expect(m.rows.map((r) => r.loadG)).toEqual([90000, 80000])
    expect(m.rows[1].cells).toEqual({ p1: { velocity: 0.74, sets: 2 }, p2: { velocity: 0.8, sets: 1 } })
  })
})

describe('history and volume', () => {
  it('volume = kg × reps', () => {
    expect(totalVolumeKg([{ loadG: 80000, reps: 3 }, { loadG: 82500, reps: 2 }])).toBe(405)
  })
  it('top set per session, ties by velocity', () => {
    const sets = [
      mkSet({ sessionId: 'a', localDate: '2026-12-10', loadG: 80000, meanVelocityMps: 1.1 }),
      mkSet({ sessionId: 'a', localDate: '2026-12-10', loadG: 80000, meanVelocityMps: 1.2 }),
      mkSet({ sessionId: 'b', localDate: '2026-12-14', loadG: 85000, meanVelocityMps: 1.0 }),
      mkSet({ sessionId: 'b', localDate: '2026-12-14', loadG: 60000, exerciseId: 'other' }),
    ]
    const h = exerciseHistory(sets, 'e1')
    expect(h.map((x) => x.sessionId)).toEqual(['a', 'b'])
    expect(h[0].topVelocityMps).toBe(1.2)
    expect(h[0].avgVelocityMps).toBeCloseTo(1.15)
    expect(h[1].topLoadKg).toBe(85)
  })
  it('weekly volume buckets by ISO week', () => {
    const w = weeklyVolume([mkSet({ localDate: '2026-12-14', loadG: 100000, reps: 5 }), mkSet({ localDate: '2026-12-20', loadG: 50000, reps: 2 }), mkSet({ localDate: '2026-12-21', loadG: 1000, reps: 1 })], ['2026-12-14'])
    expect(w).toEqual([{ weekStart: '2026-12-14', label: 'KW 51', volumeKg: 600, sets: 2 }])
  })
})

describe('plans', () => {
  const mk = (id: string, startDate: string, endDate: string, updatedAt = '2026-01-01T00:00:00Z'): TrainingPlan => ({ id, athleteId: 'a', createdAt: updatedAt, updatedAt, name: id, startDate, endDate, notes: null, days: emptyPlanDays() })
  it('weekday is ISO (Monday = 1, Sunday = 7)', () => {
    expect(weekdayOf('2026-12-14')).toBe(1)
    expect(weekdayOf('2026-12-20')).toBe(7)
    expect(weekdayOf('2027-01-01')).toBe(5)
  })
  it('picks the plan covering a date; later start wins on overlap', () => {
    const plans = [mk('alt', '2026-10-12', '2026-11-22'), mk('a', '2026-11-23', '2027-01-03'), mk('b', '2026-12-14', '2026-12-31')]
    expect(planForDate(plans, '2026-11-01')?.id).toBe('alt')
    expect(planForDate(plans, '2026-12-01')?.id).toBe('a')
    expect(planForDate(plans, '2026-12-17')?.id).toBe('b')
    expect(planForDate(plans, '2027-02-01')).toBeNull()
  })
  it('collects strength items of a day in order', () => {
    const day = { weekday: 1 as const, blocks: [
      { id: 'b1', title: 'Stöße', kind: 'throw' as const, text: null, throwItems: [], strengthItems: [] },
      { id: 'b2', title: 'Max', kind: 'strength' as const, text: null, throwItems: [], strengthItems: [
        { id: 'i1', exerciseId: 'e1', sets: 4, reps: 3, targetVelocityMps: 1.2, velocityLossPct: 10, note: 'Pause 3 min', repsText: '3–5' },
        { id: 'i2', exerciseId: 'e2', sets: 4, reps: 3, targetVelocityMps: 0.4, velocityLossPct: null, note: null },
      ] },
    ] }
    expect(strengthItemsForDay(day)).toEqual([
      { exerciseId: 'e1', plannedSets: 4, plannedReps: 3, targetVelocityMps: 1.2, velocityLossPct: 10, note: 'Pause 3 min', repsText: '3–5' },
      { exerciseId: 'e2', plannedSets: 4, plannedReps: 3, targetVelocityMps: 0.4, velocityLossPct: null, note: null, repsText: null },
    ])
  })
})

describe('set input', () => {
  it('parses German decimals', () => {
    expect(parseDecimal('82,5')).toBe(82.5)
    expect(parseDecimal(' 1.20 ')).toBe(1.2)
    expect(parseDecimal('')).toBeNull()
    expect(parseDecimal('1,2,3')).toBeUndefined()
    expect(parseDecimal('abc')).toBeUndefined()
  })
  it('velocity boxes: three digits complete a value', () => {
    expect(typeVelocity('07')).toEqual({ text: '07', done: false })
    expect(typeVelocity('072')).toEqual({ text: '0,72', done: true })
    expect(typeVelocity('1.2')).toEqual({ text: '1,2', done: false })
    expect(typeVelocity(',7')).toEqual({ text: '0,7', done: false })
    expect(typeVelocity('0,725')).toEqual({ text: '0,72', done: true })
  })
  it('repetition mode calculates mean and loss and ignores surplus boxes', () => {
    const r = parseSetFields({ kg: '80', reps: '3', mode: 'reps', repVels: ['0,75', '0,72', '0,60', '0,10'], vel: '', vl: '' })
    expect(r.ok && r.value).toEqual({ loadG: 80000, reps: 3, repVelocitiesMps: [0.75, 0.72, 0.6], meanVelocityMps: 0.69, velocityLossPct: 20 })
    const none = parseSetFields({ kg: '80', reps: '3', mode: 'reps', repVels: [], vel: '9', vl: '' })
    expect(none.ok && none.value).toMatchObject({ repVelocitiesMps: null, meanVelocityMps: null })
    expect(parseSetFields({ kg: '80', reps: '1', mode: 'reps', repVels: ['7,00'], vel: '', vl: '' }).errors.repVels).toBeTruthy()
    // unfinished entry must not become 4 m/s
    expect(parseSetFields({ kg: '80', reps: '1', mode: 'reps', repVels: ['04'], vel: '', vl: '' }).errors.repVels).toBeTruthy()
  })
  it('validates a set; velocity and VL are optional', () => {
    const r = parseSetFields({ kg: '82,5', reps: '3', vel: '1,21', vl: '' })
    expect(r.ok && r.value).toEqual({ repVelocitiesMps: null, loadG: 82500, reps: 3, meanVelocityMps: 1.21, velocityLossPct: null })
    const bad = parseSetFields({ kg: '', reps: '0', vel: '7', vl: '120' })
    expect(bad.ok).toBe(false)
    expect(Object.keys(bad.errors).sort()).toEqual(['kg', 'reps', 'vel', 'vl'])
  })
  it('formats', () => {
    expect(fmtMps(1.2)).toBe('1,20')
    expect(fmtMps(null)).toBe('–')
    expect(fmtLoadKg(82500)).toBe('82,5')
    expect(fmtLoadKg(100000)).toBe('100')
  })
})
