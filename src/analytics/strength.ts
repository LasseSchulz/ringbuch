/**
 * Weight-room analytics (Phase 2). Pure functions, no database access.
 *
 * Load–velocity profile: ordinary least squares of mean velocity (m/s) on load (kg) over the
 * sets of one exercise. It is only reported when the data can support it (see MIN_* constants);
 * every derived load is an estimate and labelled as such in the UI.
 */
import type { StrengthSession, StrengthSet } from '@/types/entities'
import { linearRegression } from './stats'
import { isoWeek, startOfIsoWeek } from '@/utils/dates'

export const MIN_LV_POINTS = 4
/** Loads must span at least this relative range, otherwise the slope is noise. */
export const MIN_LV_LOAD_SPREAD = 0.15

export const volumeKg = (s: Pick<StrengthSet, 'loadG' | 'reps'>) => (s.loadG / 1000) * s.reps

export function totalVolumeKg(sets: Pick<StrengthSet, 'loadG' | 'reps'>[]): number {
  return sets.reduce((a, s) => a + volumeKg(s), 0)
}

export type TargetStatus = 'hit' | 'below' | 'unknown'

/** Velocity target: reached when the set's mean velocity is at or above the target. */
export function velocityStatus(set: Pick<StrengthSet, 'meanVelocityMps'>, targetMps: number | null): TargetStatus {
  if (targetMps === null || set.meanVelocityMps === null) return 'unknown'
  return set.meanVelocityMps + 1e-9 >= targetMps ? 'hit' : 'below'
}

/** Velocity-loss limit: kept when the recorded loss is at or below the planned limit. */
export function velocityLossStatus(set: Pick<StrengthSet, 'velocityLossPct'>, limitPct: number | null): 'ok' | 'over' | 'unknown' {
  if (limitPct === null || set.velocityLossPct === null) return 'unknown'
  return set.velocityLossPct <= limitPct + 1e-9 ? 'ok' : 'over'
}

export interface LvProfile {
  /** v = intercept + slope · kg */
  intercept: number
  slope: number
  r2: number
  n: number
  minKg: number
  maxKg: number
}

export function lvProfile(sets: Pick<StrengthSet, 'loadG' | 'meanVelocityMps'>[]): LvProfile | null {
  const pts = sets.filter((s) => s.meanVelocityMps !== null && s.loadG > 0).map((s) => ({ x: s.loadG / 1000, y: s.meanVelocityMps as number }))
  if (pts.length < MIN_LV_POINTS) return null
  const xs = pts.map((p) => p.x)
  const minKg = Math.min(...xs)
  const maxKg = Math.max(...xs)
  if ((maxKg - minKg) / maxKg < MIN_LV_LOAD_SPREAD) return null
  const r = linearRegression(pts)
  if (!r || r.slope >= 0) return null
  return { intercept: r.intercept, slope: r.slope, r2: r.r2, n: r.n, minKg, maxKg }
}

/** Load (kg) at which the profile predicts the given mean velocity. */
export function loadAtVelocity(p: LvProfile, velocityMps: number): number | null {
  const kg = (velocityMps - p.intercept) / p.slope
  return Number.isFinite(kg) && kg > 0 ? kg : null
}

/** True when the requested velocity lies outside the measured range (extrapolation). */
export function isExtrapolated(p: LvProfile, kg: number): boolean {
  return kg < p.minKg * 0.95 || kg > p.maxKg * 1.05
}

export interface ExerciseSessionPoint {
  sessionId: string
  localDate: string
  /** Heaviest set; ties broken by higher velocity. */
  topLoadKg: number
  topVelocityMps: number | null
  sets: number
  volumeKg: number
  /** Mean of the set mean velocities that were recorded. */
  avgVelocityMps: number | null
}

/** One point per session for one exercise, oldest first. */
export function exerciseHistory(sets: StrengthSet[], exerciseId: string): ExerciseSessionPoint[] {
  const by = new Map<string, StrengthSet[]>()
  for (const s of sets) {
    if (s.exerciseId !== exerciseId) continue
    const k = s.sessionId ?? `${s.localDate}`
    by.set(k, [...(by.get(k) ?? []), s])
  }
  return [...by.entries()]
    .map(([k, ss]) => {
      const top = [...ss].sort((a, b) => b.loadG - a.loadG || (b.meanVelocityMps ?? -1) - (a.meanVelocityMps ?? -1))[0]
      const vs = ss.map((s) => s.meanVelocityMps).filter((v): v is number => v !== null)
      return {
        sessionId: k,
        localDate: ss[0].localDate,
        topLoadKg: top.loadG / 1000,
        topVelocityMps: top.meanVelocityMps,
        sets: ss.length,
        volumeKg: totalVolumeKg(ss),
        avgVelocityMps: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null,
      }
    })
    .sort((a, b) => a.localDate.localeCompare(b.localDate))
}

export interface WeekVolume {
  weekStart: string
  label: string
  volumeKg: number
  sets: number
}

export function weeklyVolume(sets: StrengthSet[], weekStarts: string[]): WeekVolume[] {
  const m = new Map<string, WeekVolume>(weekStarts.map((w) => [w, { weekStart: w, label: `KW ${isoWeek(w).week}`, volumeKg: 0, sets: 0 }]))
  for (const s of sets) {
    const b = m.get(startOfIsoWeek(s.localDate))
    if (!b) continue
    b.sets++
    b.volumeKg += volumeKg(s)
  }
  return [...m.values()]
}

export interface PlanProgress {
  planned: number
  done: number
}

/** Sets done vs. planned for one exercise of a session. */
export function itemProgress(session: Pick<StrengthSession, 'items'>, sets: StrengthSet[], exerciseId: string): PlanProgress {
  const item = session.items.find((i) => i.exerciseId === exerciseId)
  return { planned: item?.plannedSets ?? 0, done: sets.filter((s) => s.exerciseId === exerciseId).length }
}

/** Share of sets with a recorded velocity that reached their target. null when nothing measurable. */
export function targetHitRate(session: Pick<StrengthSession, 'items'>, sets: StrengthSet[]): { hit: number; measured: number } {
  let hit = 0
  let measured = 0
  for (const s of sets) {
    const t = session.items.find((i) => i.exerciseId === s.exerciseId)?.targetVelocityMps ?? null
    const st = velocityStatus(s, t)
    if (st === 'unknown') continue
    measured++
    if (st === 'hit') hit++
  }
  return { hit, measured }
}

/** Tolerance for "sets in the target zone" (m/s). */
export const TARGET_ZONE_MPS = 0.05

/**
 * Simple alternative to the profile when loads are too similar for a regression:
 * mean load of the sets whose mean velocity lies within ±TARGET_ZONE_MPS of the target.
 */
export function loadInTargetZone(sets: Pick<StrengthSet, 'loadG' | 'meanVelocityMps'>[], targetMps: number): { kg: number; n: number } | null {
  const hits = sets.filter((s) => s.meanVelocityMps !== null && Math.abs(s.meanVelocityMps - targetMps) <= TARGET_ZONE_MPS + 1e-9)
  if (hits.length === 0) return null
  return { kg: hits.reduce((a, s) => a + s.loadG, 0) / hits.length / 1000, n: hits.length }
}
