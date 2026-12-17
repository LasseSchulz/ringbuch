/**
 * Throwing analytics. All distances in cm. See docs/ANALYTICS.md for definitions.
 * Only throws with status 'valid' and a measured distance enter distance metrics.
 */
import type { Environment, Throw, ThrowContext, TrainingSession } from '@/types/entities'
import { coefficientOfVariation, mean, median, range, sampleStdDev } from './stats'
import { isoWeek, startOfIsoWeek } from '@/utils/dates'

export const isMeasuredValid = (t: Throw): t is Throw & { distanceCm: number } => t.status === 'valid' && t.distanceCm !== null

export function validDistances(throws: Throw[]): number[] {
  return throws.filter(isMeasuredValid).map((t) => t.distanceCm)
}

export function bestThrow(throws: Throw[]): (Throw & { distanceCm: number }) | null {
  let best: (Throw & { distanceCm: number }) | null = null
  for (const t of throws) if (isMeasuredValid(t) && (!best || t.distanceCm > best.distanceCm)) best = t
  return best
}

/** Mean of the three longest valid throws. null when fewer than three valid measurements exist. */
export function top3Average(throws: Throw[]): number | null {
  const d = validDistances(throws).sort((a, b) => b - a)
  if (d.length < 3) return null
  return (d[0] + d[1] + d[2]) / 3
}

/** Valid / executed × 100. Skipped attempts are not executed. null when nothing was executed. */
export function validityRate(throws: Throw[]): number | null {
  const executed = throws.filter((t) => t.status !== 'skipped')
  if (executed.length === 0) return null
  return (executed.filter((t) => t.status === 'valid').length / executed.length) * 100
}

export interface Consistency {
  n: number
  mean: number | null
  median: number | null
  sd: number | null
  range: number | null
  cv: number | null
}

export function consistency(throws: Throw[]): Consistency {
  const d = validDistances(throws)
  return { n: d.length, mean: mean(d), median: median(d), sd: sampleStdDev(d), range: range(d), cv: coefficientOfVariation(d) }
}

// ------------------------------------------------------------------ grouping

export interface GroupKey {
  shotWeightG: number
  technique: string
}

export const groupKeyOf = (t: GroupKey) => `${t.shotWeightG}|${t.technique}`

export function groupThrows(throws: Throw[]): Map<string, { key: GroupKey; throws: Throw[] }> {
  const m = new Map<string, { key: GroupKey; throws: Throw[] }>()
  for (const t of throws) {
    const k = groupKeyOf(t)
    const g = m.get(k) ?? { key: { shotWeightG: t.shotWeightG, technique: t.technique }, throws: [] }
    g.throws.push(t)
    m.set(k, g)
  }
  return m
}

export interface ThrowSummary {
  attempts: number
  executed: number
  valid: number
  fouls: number
  best: number | null
  top3: number | null
  mean: number | null
  validity: number | null
  consistency: Consistency
}

export function summarize(throws: Throw[]): ThrowSummary {
  const executed = throws.filter((t) => t.status !== 'skipped')
  const c = consistency(throws)
  return {
    attempts: throws.length,
    executed: executed.length,
    valid: throws.filter((t) => t.status === 'valid').length,
    fouls: throws.filter((t) => t.status === 'foul').length,
    best: bestThrow(throws)?.distanceCm ?? null,
    top3: top3Average(throws),
    mean: c.mean,
    validity: validityRate(throws),
    consistency: c,
  }
}

// ------------------------------------------------------------------ filters

export interface ThrowFilter {
  shotWeightG?: number | null
  technique?: string | null
  context?: ThrowContext | null
  environment?: Environment | null
  from?: string | null
  to?: string | null
}

export function filterThrows(throws: Throw[], f: ThrowFilter): Throw[] {
  return throws.filter(
    (t) =>
      (f.shotWeightG == null || t.shotWeightG === f.shotWeightG) &&
      (f.technique == null || t.technique === f.technique) &&
      (f.context == null || t.context === f.context) &&
      (f.environment == null || t.environment === f.environment) &&
      (f.from == null || t.localDate >= f.from) &&
      (f.to == null || t.localDate <= f.to),
  )
}

// ------------------------------------------------------------------ bests

export interface BestsResult {
  /** Official competition PB (all time) at this shot weight. */
  competitionPb: (Throw & { distanceCm: number }) | null
  competitionPbIndoor: (Throw & { distanceCm: number }) | null
  competitionPbOutdoor: (Throw & { distanceCm: number }) | null
  /** Competition season best (within the given date range). */
  competitionSb: (Throw & { distanceCm: number }) | null
  /** Training bests – never mixed with competition values. */
  trainingBest: (Throw & { distanceCm: number }) | null
  trainingSeasonBest: (Throw & { distanceCm: number }) | null
}

export function bests(throws: Throw[], shotWeightG: number, season: { from: string; to: string } | null, technique: string | null = null): BestsResult {
  const atWeight = filterThrows(throws, { shotWeightG })
  const comp = atWeight.filter((t) => t.context === 'competition')
  const train = filterThrows(atWeight, { context: 'training', technique })
  const inSeason = (t: Throw) => season !== null && t.localDate >= season.from && t.localDate <= season.to
  return {
    competitionPb: bestThrow(comp),
    competitionPbIndoor: bestThrow(comp.filter((t) => t.environment === 'indoor')),
    competitionPbOutdoor: bestThrow(comp.filter((t) => t.environment === 'outdoor')),
    competitionSb: season ? bestThrow(comp.filter(inSeason)) : null,
    trainingBest: bestThrow(train),
    trainingSeasonBest: season ? bestThrow(train.filter(inSeason)) : null,
  }
}

/** Best valid distance per shot weight. */
export function bestsByWeight(throws: Throw[]): { shotWeightG: number; best: Throw & { distanceCm: number } }[] {
  const m = new Map<number, Throw & { distanceCm: number }>()
  for (const t of throws) {
    if (!isMeasuredValid(t)) continue
    const cur = m.get(t.shotWeightG)
    if (!cur || t.distanceCm > cur.distanceCm) m.set(t.shotWeightG, t)
  }
  return [...m.entries()].map(([shotWeightG, best]) => ({ shotWeightG, best })).sort((a, b) => a.shotWeightG - b.shotWeightG)
}

// ------------------------------------------------------------------ series & comparisons

export interface SessionPoint {
  sessionId: string
  localDate: string
  startedAt: string
  best: number | null
  top3: number | null
  mean: number | null
  valid: number
  executed: number
}

/** One point per session for the given (already filtered) throws. Sessions without throws are omitted. */
export function sessionSeries(throws: Throw[], sessions: TrainingSession[]): SessionPoint[] {
  const bySession = new Map<string, Throw[]>()
  for (const t of throws) bySession.set(t.sessionId, [...(bySession.get(t.sessionId) ?? []), t])
  const sMap = new Map(sessions.map((s) => [s.id, s]))
  const out: SessionPoint[] = []
  for (const [sessionId, ts] of bySession) {
    const s = sMap.get(sessionId)
    const sum = summarize(ts)
    out.push({
      sessionId,
      localDate: ts[0].localDate,
      startedAt: s?.startedAt ?? ts[0].at,
      best: sum.best,
      top3: sum.top3,
      mean: sum.mean,
      valid: sum.valid,
      executed: sum.executed,
    })
  }
  return out.sort((a, b) => a.startedAt.localeCompare(b.startedAt))
}

export interface Comparison {
  metric: 'top3' | 'best'
  current: number
  previous: number
  delta: number
  previousSessionId: string
  previousDate: string
}

/**
 * Compares a session with the most recent earlier session that has valid throws in the same group
 * (shot weight + technique). Uses the top-3 average when both sessions have ≥ 3 valid throws, else the best throw.
 */
export function compareWithPrevious(sessionId: string, group: GroupKey, throws: Throw[], sessions: TrainingSession[]): Comparison | null {
  const inGroup = throws.filter((t) => t.shotWeightG === group.shotWeightG && t.technique === group.technique)
  const series = sessionSeries(inGroup, sessions).filter((p) => p.best !== null)
  const idx = series.findIndex((p) => p.sessionId === sessionId)
  if (idx <= 0) return null
  const cur = series[idx]
  const prev = series[idx - 1]
  const useTop3 = cur.top3 !== null && prev.top3 !== null
  const c = (useTop3 ? cur.top3 : cur.best) as number
  const p = (useTop3 ? prev.top3 : prev.best) as number
  return { metric: useTop3 ? 'top3' : 'best', current: c, previous: p, delta: c - p, previousSessionId: prev.sessionId, previousDate: prev.localDate }
}

// ------------------------------------------------------------------ volume & load

export interface WeekBucket {
  weekStart: string
  label: string
  /** Executed attempts per shot weight (grams → count). */
  byWeight: Record<number, number>
  total: number
}

export function weeklyThrowVolume(throws: Throw[], weekStarts: string[]): WeekBucket[] {
  const buckets = new Map<string, WeekBucket>(
    weekStarts.map((w) => [w, { weekStart: w, label: `KW ${isoWeek(w).week}`, byWeight: {}, total: 0 }]),
  )
  for (const t of throws) {
    if (t.status === 'skipped') continue
    const b = buckets.get(startOfIsoWeek(t.localDate))
    if (!b) continue
    b.byWeight[t.shotWeightG] = (b.byWeight[t.shotWeightG] ?? 0) + 1
    b.total++
  }
  return [...buckets.values()]
}

/** Session-RPE load = RPE × duration (min). null when either value is missing. */
export function sessionLoad(s: Pick<TrainingSession, 'rpe' | 'durationMin'>): number | null {
  return s.rpe === null || s.durationMin === null ? null : s.rpe * s.durationMin
}

export interface WeekLoad {
  weekStart: string
  label: string
  load: number | null
  sessions: number
  /** Sessions in this week without RPE or duration. */
  missing: number
}

export function weeklyLoad(sessions: Pick<TrainingSession, 'localDate' | 'rpe' | 'durationMin'>[], weekStarts: string[]): WeekLoad[] {
  const m = new Map<string, WeekLoad>(
    weekStarts.map((w) => [w, { weekStart: w, label: `KW ${isoWeek(w).week}`, load: null, sessions: 0, missing: 0 }]),
  )
  for (const s of sessions) {
    const b = m.get(startOfIsoWeek(s.localDate))
    if (!b) continue
    b.sessions++
    const l = sessionLoad(s)
    if (l === null) b.missing++
    else b.load = (b.load ?? 0) + l
  }
  return [...m.values()]
}
