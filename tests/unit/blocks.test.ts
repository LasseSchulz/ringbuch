import { describe, expect, it } from 'vitest'
import { attendance, blockReport, exerciseReport, perWeek, topSet, type TrainingData } from '@/analytics/blocks'
import { deloadWeeks, exerciseNotes, suggestedLoadPct, weekNotes } from '@/analytics/notes'
import { emptyPlanDays } from '@/database/strength'
import type { CoachNote, StrengthSession, StrengthSet, Throw, TrainingPlan, TrainingSession } from '@/types/entities'

const base = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', athleteId: 'a' }
// Monday: throws, Tuesday: strength. 5 Oct 2026 is a Monday.
function plan(id: string, startDate: string, endDate: string): TrainingPlan {
  const days = emptyPlanDays()
  days[0].blocks.push({ id: 'b1', title: 'S', kind: 'throw', text: null, strengthItems: [], throwItems: [{ id: 't', sets: 1, reps: 5, technique: 'standing', shotWeightG: 7260, note: null }] })
  days[1].blocks.push({ id: 'b2', title: 'K', kind: 'strength', text: null, throwItems: [], strengthItems: [{ id: 's', exerciseId: 'sq', sets: 3, reps: 5, targetVelocityMps: 0.5, velocityLossPct: 20, note: null }] })
  return { ...base, id, name: id, startDate, endDate, notes: null, days }
}
const sess = (id: string, localDate: string, p: Partial<TrainingSession> = {}) => ({ ...base, id, localDate, rpe: 6, durationMin: 60, type: 'technique', focusTags: [], ...p }) as unknown as TrainingSession
const str = (id: string, localDate: string) => ({ ...base, id, localDate, rpe: null, durationMin: 60, items: [{ exerciseId: 'sq', plannedSets: 3, plannedReps: 5, targetVelocityMps: 0.5, velocityLossPct: 20 }] }) as unknown as StrengthSession
const set = (sessionId: string, localDate: string, kg: number, reps: number, v: number | null) => ({ ...base, id: `${sessionId}-${kg}`, sessionId, localDate, exerciseId: 'sq', loadG: kg * 1000, reps, meanVelocityMps: v, velocityLossPct: null }) as unknown as StrengthSet
const thr = (sessionId: string, localDate: string, cm: number | null, context = 'training') => ({ ...base, id: `${sessionId}-${cm}`, sessionId, localDate, distanceCm: cm, shotWeightG: 7260, technique: 'standing', status: 'valid', context }) as unknown as Throw
const note = (p: Partial<CoachNote>): CoachNote => ({ ...base, id: 'n', planId: null, weekStart: null, exerciseId: null, deload: false, loadPct: null, text: null, ...p })

const A = plan('A', '2026-10-05', '2026-10-25')
const B = plan('B', '2026-10-26', '2026-11-15')
const data: TrainingData = {
  sessions: [sess('s1', '2026-10-05'), sess('s2', '2026-10-12'), sess('c', '2026-10-18', { type: 'competition' }), sess('s3', '2026-10-26')],
  throws: [thr('s1', '2026-10-05', 1700), thr('s1', '2026-10-05', null), thr('s2', '2026-10-12', 1750), thr('c', '2026-10-18', 1900, 'competition'), thr('s3', '2026-10-26', 1800)],
  strengthSessions: [str('k1', '2026-10-06'), str('k2', '2026-10-13'), str('k3', '2026-10-20')],
  strengthSets: [set('k1', '2026-10-06', 150, 5, 0.5), set('k2', '2026-10-13', 160, 5, 0.4), set('k2', '2026-10-13', 155, 5, 0.52), set('k3', '2026-10-20', 120, 5, 0.7)],
  jumpTests: [],
  sprintSessions: [],
}

describe('training blocks', () => {
  it('assigns everything to the block of the day and keeps competitions apart', () => {
    const a = blockReport(A, [A, B], data, new Set(['2026-10-19']), '2026-10-28')
    expect(a.state).toBe('past')
    expect(a.weeks.map((w) => [w.throws, w.days, w.deload])).toEqual([[2, 2, false], [2, 3, false], [0, 1, true]])
    expect(a.throwing).toEqual({ planned: 3, done: 2 })
    expect(a.strength).toEqual({ planned: 3, done: 3 })
    expect(a.groups).toHaveLength(1)
    expect(a.groups[0].summary.best).toBe(1750)
    expect(a.competitions).toEqual([{ localDate: '2026-10-18', shotWeightG: 7260, best: 1900 }])
    expect(a.load).toBe(3 * 360)
    expect(a.loadMissing).toBe(3)
    expect(blockReport(B, [A, B], data, new Set(), '2026-10-28')).toMatchObject({ state: 'current', week: 1, throwCount: 1 })
    expect(blockReport(B, [A, B], data, new Set(), '2026-10-20')).toMatchObject({ state: 'future', week: 0, throwing: { planned: 0, done: 0 } })
  })
  it('compares first and last day without deload weeks and counts sets against the plan', () => {
    const e = exerciseReport('sq', data.strengthSets, data.strengthSessions, new Set(['2026-10-19']))!
    expect([e.first?.loadG, e.last?.loadG, e.heaviest.loadG]).toEqual([150_000, 160_000, 160_000])
    expect(e).toMatchObject({ days: 3, sets: 4, measured: 3, inTarget: 2, tooHeavy: 1 })
    expect(exerciseReport('sq', [data.strengthSets[0]], data.strengthSessions, new Set())).toMatchObject({ first: null, last: null })
    expect(exerciseReport('x', data.strengthSets, data.strengthSessions, new Set())).toBeNull()
  })
  it('prefers more repetitions at the same load', () => {
    expect(topSet([set('a', 'd', 100, 3, 0.9), set('b', 'd', 100, 5, 0.5)])?.reps).toBe(5)
  })
  it('today counts as planned only when done', () => {
    expect(attendance([A], data, '2026-10-19', '2026-10-25', '2026-10-19').throwing).toEqual({ planned: 0, done: 0 })
    expect(attendance([A], data, '2026-10-12', '2026-10-18', '2026-10-12').throwing).toEqual({ planned: 1, done: 1 })
  })
  it('averages only weeks with training', () => {
    const b = blockReport(B, [A, B], data, new Set(), '2026-10-28')
    expect(perWeek(b, (w) => w.throws)).toBe(1)
  })
  it('with overlapping plans the later one counts', () => {
    const C = plan('C', '2026-10-12', '2026-10-18')
    expect(blockReport(A, [A, C], data, new Set(), '2026-12-01').throwCount).toBe(2)
    expect(blockReport(C, [A, C], data, new Set(), '2026-12-01').throwCount).toBe(2)
  })
})

describe('notes', () => {
  const week = note({ id: 'w', weekStart: '2026-10-19', deload: true, loadPct: 80 })
  const ex = note({ id: 'e', exerciseId: 'sq', planId: 'A', loadPct: 70 })
  const exWeek = note({ id: 'ew', exerciseId: 'sq', planId: 'A', weekStart: '2026-10-19', text: 'x' })
  const all = [week, ex, exWeek]
  it('finds notes for the week and the exercise', () => {
    expect(weekNotes(all, '2026-10-25').map((n) => n.id)).toEqual(['w'])
    expect(weekNotes(all, '2026-10-26')).toEqual([])
    expect(exerciseNotes(all, 'sq', '2026-10-20', 'A').map((n) => n.id)).toEqual(['ew', 'e'])
    expect(exerciseNotes(all, 'sq', '2026-10-27', 'B')).toEqual([])
    expect([...deloadWeeks(all)]).toEqual(['2026-10-19'])
  })
  it('the load of the exercise counts before the week', () => {
    expect(suggestedLoadPct(all, 'sq', '2026-10-20', 'A')).toBe(70)
    expect(suggestedLoadPct(all, 'other', '2026-10-20', 'A')).toBe(80)
  })
})
