/**
 * Weight-room analytics (Phase 2). Pure functions, no database access.
 *
 * Load–velocity profile: ordinary least squares of set velocity (see setVelocity, m/s) on load (kg) over the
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

type VelocitySet = Pick<StrengthSet, 'meanVelocityMps' | 'repVelocitiesMps'>

export interface RepSummary {
  /** Mean of the captured repetitions. */
  mean: number | null
  fastest: number | null
  /** (fastest − last) / fastest in percent. Needs ≥ 2 captured repetitions and a captured last one. */
  lossPct: number | null
  captured: number
}

/** Derives set values from the velocity of every repetition. */
export function summarizeReps(reps: (number | null)[]): RepSummary {
  const vs = reps.filter((v): v is number => v !== null)
  if (vs.length === 0) return { mean: null, fastest: null, lossPct: null, captured: 0 }
  const fastest = Math.max(...vs)
  const last = reps[reps.length - 1]
  return {
    mean: Math.round((vs.reduce((a, b) => a + b, 0) / vs.length) * 1000) / 1000,
    fastest,
    lossPct: vs.length >= 2 && last !== null ? Math.round(((fastest - last) / fastest) * 1000) / 10 : null,
    captured: vs.length,
  }
}

/**
 * Velocity that stands for the load of a set: the fastest repetition when every repetition was recorded,
 * else the entered set mean. The set mean drops with the intended velocity loss and would make
 * long sets look too heavy.
 */
export function setVelocity(s: VelocitySet): number | null {
  return (s.repVelocitiesMps ? summarizeReps(s.repVelocitiesMps).fastest : null) ?? s.meanVelocityMps
}

/** Tolerance around the target velocity (m/s). */
export const TARGET_ZONE_MPS = 0.05

/**
 * - good:  within ±TARGET_ZONE_MPS of the target, loss within the limit
 * - light: faster than the target zone – expected for the first, lighter sets of a ramp, never a warning
 * - heavy: slower than the target zone
 * - loss:  velocity loss above the planned limit
 * - stopped: fewer repetitions than planned. The athlete ends a set when the velocity falls below the loss limit,
 *            so the load was too heavy. Lighter ramp-up sets with fewer repetitions stay "light".
 * - none:  nothing to compare
 */
export type SetVerdict = 'good' | 'light' | 'heavy' | 'loss' | 'stopped' | 'none'

/** Lowest velocity (two decimals, like the sensor) that still keeps the loss limit. */
export function stopVelocity(startMps: number | null, limitPct: number | null): number | null {
  if (startMps === null || limitPct === null) return null
  return Math.ceil(startMps * (1 - limitPct / 100) * 100 - 1e-6) / 100
}

export function setVerdict(set: VelocitySet & Pick<StrengthSet, 'velocityLossPct'> & { reps?: number }, item: { targetVelocityMps: number | null; velocityLossPct: number | null; plannedReps?: number | null } | null): SetVerdict {
  const over = velocityLossStatus(set, item?.velocityLossPct ?? null) === 'over'
  const v = setVelocity(set)
  const target = item?.targetVelocityMps ?? null
  if (v === null || target === null) return over ? 'loss' : 'none'
  const light = v > target + TARGET_ZONE_MPS + 1e-9
  if (item?.plannedReps && set.reps !== undefined && set.reps < item.plannedReps && (!light || over)) return 'stopped'
  if (v < target - TARGET_ZONE_MPS - 1e-9) return 'heavy'
  if (over) return 'loss'
  return light ? 'light' : 'good'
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

export function lvProfile(sets: (VelocitySet & Pick<StrengthSet, 'loadG'>)[]): LvProfile | null {
  const pts = sets.filter((s) => setVelocity(s) !== null && s.loadG > 0).map((s) => ({ x: s.loadG / 1000, y: setVelocity(s) as number }))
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
      const top = [...ss].sort((a, b) => b.loadG - a.loadG || (setVelocity(b) ?? -1) - (setVelocity(a) ?? -1))[0]
      const vs = ss.map((s) => s.meanVelocityMps).filter((v): v is number => v !== null)
      return {
        sessionId: k,
        localDate: ss[0].localDate,
        topLoadKg: top.loadG / 1000,
        topVelocityMps: setVelocity(top),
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

/**
 * Work sets that met the plan (velocity zone and loss limit). Lighter ramp-up sets are not work sets
 * and are left out, as are sets without a measured velocity or target.
 */
export function targetHitRate(session: Pick<StrengthSession, 'items'>, sets: StrengthSet[]): { hit: number; measured: number } {
  let hit = 0
  let measured = 0
  for (const s of sets) {
    const item = session.items.find((i) => i.exerciseId === s.exerciseId) ?? null
    if (!item?.targetVelocityMps || setVelocity(s) === null) continue
    const v = setVerdict(s, item)
    if (v === 'light') continue
    measured++
    if (v === 'good') hit++
  }
  return { hit, measured }
}

/**
 * Simple alternative to the profile when loads are too similar for a regression:
 * mean load of the sets whose velocity lies within ±TARGET_ZONE_MPS of the target.
 */
export function loadInTargetZone(sets: (VelocitySet & Pick<StrengthSet, 'loadG'>)[], targetMps: number): { kg: number; n: number } | null {
  const hits = sets.filter((s) => {
    const v = setVelocity(s)
    return v !== null && Math.abs(v - targetMps) <= TARGET_ZONE_MPS + 1e-9
  })
  if (hits.length === 0) return null
  return { kg: hits.reduce((a, s) => a + s.loadG, 0) / hits.length / 1000, n: hits.length }
}

export interface PhaseMatrix {
  phases: { key: string; label: string; startDate: string }[]
  /** Heaviest load first. `cells[phaseKey]` = fastest velocity at this load in that phase. */
  rows: { loadG: number; cells: Record<string, { velocity: number; sets: number }> }[]
}

/**
 * "Which load at which velocity in which training phase": phases are the training plans.
 * `phaseOf` maps a training day to its plan (null = outside any plan).
 */
export function phaseMatrix(sets: StrengthSet[], phaseOf: (localDate: string) => { key: string; label: string; startDate: string } | null): PhaseMatrix {
  const phases = new Map<string, PhaseMatrix['phases'][number]>()
  const rows = new Map<number, PhaseMatrix['rows'][number]>()
  for (const s of sets) {
    const velocity = setVelocity(s)
    if (velocity === null || s.loadG <= 0) continue
    const ph = phaseOf(s.localDate) ?? { key: 'none', label: 'Ohne Plan', startDate: '' }
    phases.set(ph.key, ph)
    const row = rows.get(s.loadG) ?? { loadG: s.loadG, cells: {} }
    const c = row.cells[ph.key]
    row.cells[ph.key] = { velocity: Math.max(velocity, c?.velocity ?? 0), sets: (c?.sets ?? 0) + 1 }
    rows.set(s.loadG, row)
  }
  return {
    phases: [...phases.values()].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    rows: [...rows.values()].sort((a, b) => b.loadG - a.loadG),
  }
}
