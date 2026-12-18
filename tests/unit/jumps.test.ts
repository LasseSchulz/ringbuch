import { describe, expect, it } from 'vitest'
import { compareDay, jumpHistory, jumpPb, rsi, seriesKey } from '@/analytics/jumps'
import { parseJumpReport } from '@/services/jumpPdf'
import type { JumpAttempt, JumpTest, JumpType } from '@/types/entities'
import { jumpReportPages } from '../helpers'

const att = (heightCm: number | null, contactMs: number | null = null): JumpAttempt => ({ heightCm, contactMs, rsi: rsi(heightCm, contactMs), heightImpulseCm: null, maxForceN: null, relForcePct: null, flagged: false })
let n = 0
const mk = (localDate: string, type: JumpType, attempts: JumpAttempt[], p: Partial<JumpTest> = {}): JumpTest => ({
  id: `j${++n}`, athleteId: 'a', createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`, updatedAt: '', localDate, type, boxHeightCm: type === 'DJ' ? 40 : null, attempts, reportBests: [], source: 'manual', notes: null, ...p,
})

describe('jump analytics', () => {
  it('RKI = height in m / contact time in s', () => {
    expect(rsi(40, 200)).toBe(2)
    expect(rsi(45, 182)).toBe(2.47)
    expect(rsi(null, 200)).toBeNull()
    expect(rsi(40, null)).toBeNull()
  })
  it('keeps different box heights and jump types apart', () => {
    const tests = [mk('2026-10-01', 'DJ', [att(40, 180)]), mk('2026-10-08', 'DJ', [att(50, 180)], { boxHeightCm: 30 }), mk('2026-10-01', 'SJ', [att(45)])]
    expect(jumpHistory(tests, seriesKey(tests[0]), 'height').map((p) => p.best)).toEqual([40])
  })
  it('ignores attempts without a value and takes the shortest contact time as best', () => {
    const t = mk('2026-10-01', 'DJ', [att(40, 180), att(null, null), att(38, 165)])
    expect(jumpHistory([t], 'DJ|40', 'contact')[0]).toMatchObject({ best: 165, n: 2 })
    expect(jumpHistory([t], 'DJ|40', 'height')[0]).toMatchObject({ best: 40, mean: 39 })
  })
  it('compares with the last day and the mean of at most 8 earlier day bests; z needs 3 days', () => {
    const bests = [10, 50, 52, 54, 50, 52, 54, 50, 52, 56]
    const tests = bests.map((b, i) => mk(`2026-01-${String(i + 1).padStart(2, '0')}`, 'SJ', [att(b)]))
    const h = jumpHistory(tests, 'SJ', 'height')
    expect(compareDay(h, 0)).toEqual({ vsLast: null, vsMean: null, days: 0, z: null })
    expect(compareDay(h, 2).z).toBeNull()
    const c = compareDay(h, 9)
    expect(c.days).toBe(8)
    expect(c.vsLast).toBe(4)
    expect(c.vsMean).toBeCloseTo(56 - 414 / 8)
    expect(c.z).toBeGreaterThan(1)
  })
  it('personal best also uses bests quoted in a report', () => {
    const t = mk('2026-10-01', 'SJ', [att(45)], { reportBests: [{ metric: 'height', value: 49, localDate: '2025-02-01' }] })
    expect(jumpPb([t], 'SJ', 'height')).toEqual({ value: 49, localDate: '2025-02-01', fromReport: true })
    expect(jumpPb([t, mk('2026-11-01', 'SJ', [att(50)])], 'SJ', 'height')).toMatchObject({ value: 50, fromReport: false })
  })
})

describe('jump report PDF', () => {
  const pages = jumpReportPages().map((p) => p.map(([x, y, str]) => ({ str, x, y, width: 10, font: 'f' })))
  it('reads attempts per jump type and personal bests', () => {
    const r = parseJumpReport(pages)!
    expect(r.warnings).toEqual([])
    expect(r.tests.map((t) => [t.type, t.boxHeightCm, t.localDate])).toEqual([['SJ', null, '2026-10-05'], ['DJ', 30, '2026-10-05']])
    expect(r.tests[0].attempts.map((a) => [a.heightCm, a.maxForceN])).toEqual([[null, 2100], [41.5, 2150], [43, 2200]])
    expect(r.tests[0].reportBests).toEqual([{ metric: 'height', value: 47, localDate: '2026-02-02' }])
    expect(r.tests[1].attempts.map((a) => [a.contactMs, a.heightCm, a.rsi])).toEqual([[200, 40, 2], [160, 36, 2.25]])
  })
  it('drops a row it cannot read safely and says so', () => {
    const broken = structuredClone(pages)
    broken[0] = broken[0].filter((i) => !(i.y === 600 && i.str === '41,5'))
    const r = parseJumpReport(broken)!
    expect(r.tests[0].attempts).toHaveLength(2)
    expect(r.warnings[0]).toMatch(/Versuch 2/)
  })
  it('returns null for other PDFs', () => {
    expect(parseJumpReport([[{ str: 'Montag', x: 0, y: 0, width: 1, font: 'f' }]])).toBeNull()
  })
})
