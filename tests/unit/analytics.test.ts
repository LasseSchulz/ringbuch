import { describe, expect, it } from 'vitest'
import {
  bests, bestThrow, compareWithPrevious, consistency, sessionLoad, summarize, top3Average, validityRate, weeklyLoad, weeklyThrowVolume,
} from '@/analytics/throwing'
import { coefficientOfVariation, linearRegression, mean, median, sampleStdDev } from '@/analytics/stats'
import { resolveRange, weekStartsBetween } from '@/analytics/ranges'
import { mkSession, mkThrow } from './factories'

const m = (x: number) => Math.round(x * 100)

describe('mandatory reference case', () => {
  const throws = [
    mkThrow({ distanceCm: m(17.8) }),
    mkThrow({ distanceCm: m(18.2) }),
    mkThrow({ distanceCm: m(18.45) }),
    mkThrow({ distanceCm: m(18.1) }),
    mkThrow({ distanceCm: m(19.0), status: 'foul' }),
  ]
  it('best is 18,45 m, foul 19 m ignored', () => expect(bestThrow(throws)?.distanceCm).toBe(1845))
  it('top-3 average is 18,25 m', () => expect(top3Average(throws)).toBeCloseTo(1825, 6))
  it('validity rate is 80 %', () => expect(validityRate(throws)).toBe(80))
  it('summary excludes the foul', () => {
    const s = summarize(throws)
    expect(s).toMatchObject({ attempts: 5, executed: 5, valid: 4, fouls: 1, best: 1845 })
    expect(s.mean).toBeCloseTo((1780 + 1820 + 1845 + 1810) / 4)
  })
})

describe('top-3 and validity edge cases', () => {
  it('no top-3 with fewer than three valid throws', () => {
    expect(top3Average([mkThrow({ distanceCm: 1800 }), mkThrow({ distanceCm: 1700 }), mkThrow({ distanceCm: null, status: 'foul' })])).toBeNull()
  })
  it('skipped attempts are not counted as executed', () => {
    const t = [mkThrow({ distanceCm: 1800 }), mkThrow({ distanceCm: null, status: 'skipped' }), mkThrow({ distanceCm: null, status: 'foul' })]
    expect(validityRate(t)).toBe(50)
  })
  it('no attempts → null, not 0', () => {
    expect(validityRate([])).toBeNull()
    expect(bestThrow([])).toBeNull()
  })
})

describe('separation of weights and context', () => {
  const throws = [
    mkThrow({ distanceCm: 1900, shotWeightG: 6000 }),
    mkThrow({ distanceCm: 1750, shotWeightG: 7260, context: 'training' }),
    mkThrow({ distanceCm: 1820, shotWeightG: 7260, context: 'training', localDate: '2025-06-01' }),
    mkThrow({ distanceCm: 1700, shotWeightG: 7260, context: 'competition', environment: 'indoor', localDate: '2026-02-01' }),
    mkThrow({ distanceCm: 1780, shotWeightG: 7260, context: 'competition', environment: 'outdoor', localDate: '2025-07-01' }),
  ]
  const r = bests(throws, 7260, { from: '2026-01-01', to: '2026-12-31' })
  it('competition PB only from competitions at the weight', () => expect(r.competitionPb?.distanceCm).toBe(1780))
  it('indoor/outdoor PB', () => {
    expect(r.competitionPbIndoor?.distanceCm).toBe(1700)
    expect(r.competitionPbOutdoor?.distanceCm).toBe(1780)
  })
  it('season best respects season range', () => expect(r.competitionSb?.distanceCm).toBe(1700))
  it('training best never includes competition or other weights', () => {
    expect(r.trainingBest?.distanceCm).toBe(1820)
    expect(r.trainingSeasonBest?.distanceCm).toBe(1750)
  })
})

describe('descriptive statistics', () => {
  it('mean/median', () => {
    expect(mean([])).toBeNull()
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
  })
  it('sample SD uses n−1', () => {
    expect(sampleStdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3)
    expect(sampleStdDev([5])).toBeNull()
  })
  it('CV = SD / mean × 100', () => expect(coefficientOfVariation([10, 12, 14])).toBeCloseTo((2 / 12) * 100, 6))
  it('consistency on valid throws only', () => {
    const c = consistency([mkThrow({ distanceCm: 1800 }), mkThrow({ distanceCm: 1900 }), mkThrow({ distanceCm: 2500, status: 'foul' })])
    expect(c.n).toBe(2)
    expect(c.range).toBe(100)
  })
  it('linear regression', () => {
    const r = linearRegression([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }])
    expect(r?.slope).toBeCloseTo(2)
    expect(r?.intercept).toBeCloseTo(1)
    expect(r?.r2).toBeCloseTo(1)
  })
})

describe('comparison with previous comparable session', () => {
  const sessions = [mkSession({ id: 'A', localDate: '2026-01-01' }), mkSession({ id: 'B', localDate: '2026-01-03' }), mkSession({ id: 'C', localDate: '2026-01-05' })]
  const throws = [
    ...[1700, 1720, 1710].map((d) => mkThrow({ distanceCm: d, sessionId: 'A', localDate: '2026-01-01' })),
    mkThrow({ distanceCm: 1500, sessionId: 'B', localDate: '2026-01-03', shotWeightG: 8000 }),
    ...[1740, 1730, 1750].map((d) => mkThrow({ distanceCm: d, sessionId: 'C', localDate: '2026-01-05' })),
  ]
  it('skips sessions of other groups and uses top-3', () => {
    const c = compareWithPrevious('C', { shotWeightG: 7260, technique: 'rotation' }, throws, sessions)
    expect(c?.previousSessionId).toBe('A')
    expect(c?.metric).toBe('top3')
    expect(c?.delta).toBeCloseTo(30)
  })
  it('first session has no comparison', () => expect(compareWithPrevious('A', { shotWeightG: 7260, technique: 'rotation' }, throws, sessions)).toBeNull())
})

describe('load and volume', () => {
  it('sRPE = RPE × minutes, missing stays null', () => {
    expect(sessionLoad({ rpe: 7, durationMin: 90 })).toBe(630)
    expect(sessionLoad({ rpe: null, durationMin: 90 })).toBeNull()
  })
  it('weekly load counts missing sessions separately', () => {
    const w = weeklyLoad(
      [mkSession({ id: 'x', localDate: '2026-01-05', rpe: 7, durationMin: 90 }), mkSession({ id: 'y', localDate: '2026-01-06' })],
      ['2026-01-05', '2026-01-12'],
    )
    expect(w[0]).toMatchObject({ load: 630, sessions: 2, missing: 1 })
    expect(w[1].load).toBeNull()
  })
  it('weekly throw volume per weight, skipped excluded', () => {
    const v = weeklyThrowVolume(
      [mkThrow({ distanceCm: 1700, localDate: '2026-01-06' }), mkThrow({ distanceCm: null, status: 'skipped', localDate: '2026-01-06' }), mkThrow({ distanceCm: 1500, shotWeightG: 8000, localDate: '2026-01-07' })],
      ['2026-01-05'],
    )
    expect(v[0].total).toBe(2)
    expect(v[0].byWeight).toEqual({ 7260: 1, 8000: 1 })
  })
})

describe('ranges', () => {
  it('7 days includes today', () => expect(resolveRange('7d', '2026-12-17', null, { from: null, to: null })).toEqual({ from: '2026-12-11', to: '2026-12-17' }))
  it('week starts are Mondays', () => expect(weekStartsBetween('2026-12-10', '2026-12-21')).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']))
})
