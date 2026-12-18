/**
 * Evaluation per training block. A block is a training plan; every day belongs to the plan that covers it
 * (with overlaps the one that started latest, same rule as "Heute laut Plan"). Pure functions.
 */
import type { DailyCheckIn, JumpTest, Season, SprintSession, StrengthSession, StrengthSet, Throw, TrainingPlan, TrainingSession } from '@/types/entities'
import { addDays, diffDays, isoWeek, startOfIsoWeek } from '@/utils/dates'
import { planDay, planForDate, weekdayOf } from '@/database/strength'
import { bestThrow, groupThrows, sessionLoad, summarize, type GroupKey, type ThrowSummary } from './throwing'
import { recoveryAverage } from './recovery'
import { planSprint, sprintGroups, sprintHistory, sprintKey, sprintSeries, type SprintDay } from './sprints'
import { setVelocity, setVerdict, totalVolumeKg, type SetVerdict } from './strength'
import { bestOf, metricsFor, metricValues, seriesKey, seriesLabel } from './jumps'

export interface TrainingData {
  sessions: TrainingSession[]
  throws: Throw[]
  strengthSessions: StrengthSession[]
  strengthSets: StrengthSet[]
  jumpTests: JumpTest[]
  sprintSessions: SprintSession[]
  /** Only on the device of the athlete. */
  checkIns?: DailyCheckIn[]
}
type Recorded = Pick<TrainingData, 'sessions' | 'strengthSessions' | 'sprintSessions'>

export interface Attendance {
  planned: number
  /** Planned days on which a session of this kind was recorded. */
  done: number
}

export interface TopSet {
  loadG: number
  reps: number
  velocity: number | null
  localDate: string
}

export interface BlockExercise {
  exerciseId: string
  days: number
  sets: number
  volumeKg: number
  heaviest: TopSet
  /** Top set of the first and last day outside deload weeks. null with fewer than two days. */
  first: TopSet | null
  last: TopSet | null
  /** Work sets with target and measured velocity. */
  measured: number
  inTarget: number
  tooHeavy: number
}

export interface BlockWeek {
  weekStart: string
  label: string
  deload: boolean
  throws: number
  volumeKg: number
  /** sRPE, null = nothing recorded with RPE and duration. */
  load: number | null
  days: number
}

/** One row of "Woche für Woche": the same training content in every week of the block. */
export interface WeekRow {
  key: string
  kind: 'exercise' | 'throw' | 'sprint' | 'load' | 'sleep' | 'check'
  exerciseId?: string
  group?: GroupKey
  sprint?: { distanceCm: number; loadG: number | null }
  /** One cell per week, null = nothing recorded. */
  cells: ({ value: number; set?: TopSet } | null)[]
}

export interface ReflectionEntry {
  localDate: string
  kind: 'throw' | 'strength' | 'sprint'
  wentWell: string | null
  wentBadly: string | null
}

/** Evaluation of a period: a training block (plan) or a season. */
export interface BlockReport {
  id: string
  name: string
  startDate: string
  endDate: string
  /** null for seasons. */
  plan: TrainingPlan | null
  state: 'past' | 'current' | 'future'
  /** Week of the block today, 1-based; last week for finished blocks. */
  week: number
  weeks: BlockWeek[]
  throwing: Attendance
  strength: Attendance
  sprint: Attendance
  throwCount: number
  /** Training throws only. */
  groups: { key: GroupKey; summary: ThrowSummary }[]
  /** Best valid throw per competition day. */
  competitions: { localDate: string; shotWeightG: number; best: number | null }[]
  exercises: BlockExercise[]
  volumeKg: number
  load: number | null
  /** Sessions without RPE or duration: the load is then too low. */
  loadMissing: number
  /** Per distance and resistance. */
  sprints: { key: string; distanceCm: number; loadG: number | null; runs: number; days: number; best: number; topSpeed: number | null; first: SprintDay; last: SprintDay }[]
  jumps: { key: string; label: string; metric: string; first: number; last: number; days: number }[]
  /** Empty for seasons: their content changes with every block. */
  weekRows: WeekRow[]
  /** Newest first. */
  reflections: ReflectionEntry[]
}

/** Heaviest set; ties broken by more repetitions, then by velocity. */
export function topSet(sets: StrengthSet[]): TopSet | null {
  const s = [...sets].sort((a, b) => b.loadG - a.loadG || b.reps - a.reps || (setVelocity(b) ?? -1) - (setVelocity(a) ?? -1))[0]
  return s ? { loadG: s.loadG, reps: s.reps, velocity: setVelocity(s), localDate: s.localDate } : null
}

const TOO_HEAVY: SetVerdict[] = ['heavy', 'stopped', 'loss']

/** Counts work sets against their planned velocity. Lighter ramp-up sets are left out. */
export function velocityCheck(sessions: StrengthSession[], sets: StrengthSet[]): { measured: number; inTarget: number; tooHeavy: number } {
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const r = { measured: 0, inTarget: 0, tooHeavy: 0 }
  for (const s of sets) {
    const item = byId.get(s.sessionId ?? '')?.items.find((i) => i.exerciseId === s.exerciseId)
    if (!item?.targetVelocityMps || setVelocity(s) === null) continue
    const v = setVerdict(s, item)
    if (v === 'light' || v === 'none') continue
    r.measured++
    if (v === 'good') r.inTarget++
    if (TOO_HEAVY.includes(v)) r.tooHeavy++
  }
  return r
}

/** What a day asks for and whether it was recorded. */
export function dayStatus(plans: TrainingPlan[], data: Recorded, localDate: string) {
  const plan = planForDate(plans, localDate)
  const day = plan ? planDay(plan, weekdayOf(localDate)) : null
  return {
    plan,
    throwPlanned: !!day?.blocks.some((b) => b.throwItems.length > 0),
    strengthPlanned: !!day?.blocks.some((b) => b.strengthItems.length > 0),
    sprintPlanned: planSprint(day) !== null,
    throwDone: data.sessions.some((s) => s.localDate === localDate),
    strengthDone: data.strengthSessions.some((s) => s.localDate === localDate),
    sprintDone: data.sprintSessions.some((s) => s.localDate === localDate),
  }
}

export function attendance(plans: TrainingPlan[], data: Recorded, from: string, to: string, today: string, planId?: string): { throwing: Attendance; strength: Attendance; sprint: Attendance } {
  const r = { throwing: { planned: 0, done: 0 }, strength: { planned: 0, done: 0 }, sprint: { planned: 0, done: 0 } }
  for (let d = from; d <= to && d <= today; d = addDays(d, 1)) {
    const s = dayStatus(plans, data, d)
    if (planId && s.plan?.id !== planId) continue
    // today still can be done, it only counts once recorded
    if (s.throwPlanned && (d < today || s.throwDone)) {
      r.throwing.planned++
      if (s.throwDone) r.throwing.done++
    }
    if (s.strengthPlanned && (d < today || s.strengthDone)) {
      r.strength.planned++
      if (s.strengthDone) r.strength.done++
    }
    if (s.sprintPlanned && (d < today || s.sprintDone)) {
      r.sprint.planned++
      if (s.sprintDone) r.sprint.done++
    }
  }
  return r
}

export function loadOf(sessions: Pick<TrainingSession, 'rpe' | 'durationMin'>[]): { load: number | null; missing: number } {
  const ls = sessions.map(sessionLoad)
  const known = ls.filter((l): l is number => l !== null)
  return { load: known.length ? known.reduce((a, b) => a + b, 0) : null, missing: ls.length - known.length }
}

export function exerciseReport(exerciseId: string, sets: StrengthSet[], sessions: StrengthSession[], deload: Set<string>): BlockExercise | null {
  const own = sets.filter((s) => s.exerciseId === exerciseId)
  const heaviest = topSet(own)
  if (!heaviest) return null
  const dates = [...new Set(own.map((s) => s.localDate))].sort()
  const normal = dates.filter((d) => !deload.has(startOfIsoWeek(d)))
  const on = (d: string) => topSet(own.filter((s) => s.localDate === d))
  return {
    exerciseId,
    days: dates.length,
    sets: own.length,
    volumeKg: totalVolumeKg(own),
    heaviest,
    first: normal.length >= 2 ? on(normal[0]) : null,
    last: normal.length >= 2 ? on(normal[normal.length - 1]) : null,
    ...velocityCheck(sessions, own),
  }
}

export function blockReport(plan: TrainingPlan, plans: TrainingPlan[], all: TrainingData, deload: Set<string>, today: string): BlockReport {
  return periodReport(plan, plan, (d) => d >= plan.startDate && d <= plan.endDate && planForDate(plans, d)?.id === plan.id, plans, all, deload, today)
}

export function seasonReport(season: Season, plans: TrainingPlan[], all: TrainingData, deload: Set<string>, today: string): BlockReport {
  return periodReport(season, null, (d) => d >= season.startDate && d <= season.endDate, plans, all, deload, today)
}

/** The fastest, heaviest or farthest of every week, so weeks with the same content can be compared directly. */
function weekRows(weeks: BlockWeek[], d: { throws: Throw[]; sets: StrengthSet[]; sprints: SprintSession[]; checkIns: DailyCheckIn[] }): WeekRow[] {
  const cells = (f: (inWeek: (x: { localDate: string }) => boolean, w: BlockWeek) => { value: number; set?: TopSet } | null) => weeks.map((w) => f((x) => startOfIsoWeek(x.localDate) === w.weekStart, w))
  const val = (v: number | null) => (v === null ? null : { value: v })
  const rows: WeekRow[] = [
    ...[...new Set(d.sets.map((s) => s.exerciseId))].map((exerciseId): WeekRow => {
      const own = d.sets.filter((s) => s.exerciseId === exerciseId)
      return { key: `e|${exerciseId}`, kind: 'exercise', exerciseId, cells: cells((i) => { const t = topSet(own.filter(i)); return t && { value: t.loadG, set: t } }) }
    }),
    ...[...groupThrows(d.throws.filter((t) => t.context === 'training')).values()].map((g): WeekRow => ({ key: `t|${g.key.shotWeightG}|${g.key.technique}`, kind: 'throw', group: g.key, cells: cells((i) => val(bestThrow(g.throws.filter(i))?.distanceCm ?? null)) })),
    ...sprintSeries(d.sprints).map((s): WeekRow => ({ key: `s|${s.key}`, kind: 'sprint', sprint: s, cells: cells((i) => val(sprintGroups(d.sprints.filter(i).flatMap((x) => x.runs.filter((r) => sprintKey(r) === s.key)))[0]?.topSpeed ?? null)) })),
    { key: 'load', kind: 'load', cells: cells((_, w) => val(w.load)) },
    { key: 'sleep', kind: 'sleep', cells: cells((_, w) => val(recoveryAverage(d.checkIns, w.weekStart, addDays(w.weekStart, 6)).sleepMin)) },
    { key: 'check', kind: 'check', cells: cells((_, w) => val(recoveryAverage(d.checkIns, w.weekStart, addDays(w.weekStart, 6)).score)) },
  ]
  return rows.filter((r) => r.cells.some((c) => c !== null))
}

/** First and last recorded week outside deload weeks, as indexes into the cells. null with fewer than two. */
export function firstLast(row: WeekRow, weeks: BlockWeek[]): [number, number] | null {
  const i = row.cells.map((c, k) => (c && !weeks[k].deload ? k : -1)).filter((k) => k >= 0)
  return i.length >= 2 ? [i[0], i[i.length - 1]] : null
}

function reflectionsOf(list: { kind: ReflectionEntry['kind']; items: (TrainingSession | StrengthSession | SprintSession)[] }[]): ReflectionEntry[] {
  return list
    .flatMap(({ kind, items }) => items.filter((s) => s.wentWell || s.wentBadly).map((s) => ({ localDate: s.localDate, kind, wentWell: s.wentWell ?? null, wentBadly: s.wentBadly ?? null })))
    .sort((a, b) => b.localDate.localeCompare(a.localDate))
}

function periodReport(plan: { id: string; name: string; startDate: string; endDate: string }, block: TrainingPlan | null, mine: (d: string) => boolean, plans: TrainingPlan[], all: TrainingData, deload: Set<string>, today: string): BlockReport {
  const sessions = all.sessions.filter((s) => mine(s.localDate))
  const throws = all.throws.filter((t) => mine(t.localDate) && t.status !== 'skipped')
  const strengthSessions = all.strengthSessions.filter((s) => mine(s.localDate))
  const sets = all.strengthSets.filter((s) => mine(s.localDate))
  const sprints = all.sprintSessions.filter((s) => mine(s.localDate))
  const jumps = all.jumpTests.filter((t) => mine(t.localDate))

  const weeks: BlockWeek[] = []
  for (let w = startOfIsoWeek(plan.startDate); w <= plan.endDate; w = addDays(w, 7)) {
    const inWeek = (d: string) => startOfIsoWeek(d) === w
    const ws = [...sessions, ...strengthSessions].filter((s) => inWeek(s.localDate))
    weeks.push({
      weekStart: w,
      label: `KW ${isoWeek(w).week}`,
      deload: deload.has(w),
      throws: throws.filter((t) => inWeek(t.localDate)).length,
      volumeKg: totalVolumeKg(sets.filter((s) => inWeek(s.localDate))),
      load: loadOf(ws).load,
      days: new Set([...ws, ...sprints.filter((s) => inWeek(s.localDate))].map((s) => s.localDate)).size,
    })
  }

  const jumpKeys = [...new Set(jumps.map(seriesKey))]
  const total = loadOf([...sessions, ...strengthSessions])
  const state = today < plan.startDate ? 'future' : today > plan.endDate ? 'past' : 'current'
  return {
    id: plan.id,
    name: plan.name,
    startDate: plan.startDate,
    endDate: plan.endDate,
    plan: block,
    state,
    week: state === 'future' ? 0 : state === 'past' ? weeks.length : Math.floor(diffDays(startOfIsoWeek(today), startOfIsoWeek(plan.startDate)) / 7) + 1,
    weeks,
    ...attendance(plans, all, plan.startDate, plan.endDate, today, block?.id),
    throwCount: throws.length,
    groups: [...groupThrows(throws.filter((t) => t.context === 'training')).values()].map((g) => ({ key: g.key, summary: summarize(g.throws) })).sort((a, b) => b.key.shotWeightG - a.key.shotWeightG || b.summary.executed - a.summary.executed),
    competitions: [...new Set(throws.filter((t) => t.context === 'competition').map((t) => `${t.localDate}|${t.shotWeightG}`))].sort().map((k) => {
      const [localDate, g] = k.split('|')
      return { localDate, shotWeightG: Number(g), best: bestThrow(throws.filter((t) => t.context === 'competition' && t.localDate === localDate && t.shotWeightG === Number(g)))?.distanceCm ?? null }
    }),
    exercises: [...new Set(sets.map((s) => s.exerciseId))]
      .map((e) => exerciseReport(e, sets, strengthSessions, deload))
      .filter((e): e is BlockExercise => e !== null)
      .sort((a, b) => b.measured - a.measured || b.volumeKg - a.volumeKg),
    volumeKg: totalVolumeKg(sets),
    load: total.load,
    loadMissing: total.missing,
    sprints: sprintSeries(sprints).map((s) => {
      const h = sprintHistory(sprints, s.key)
      const speeds = h.map((d) => d.topSpeed).filter((v): v is number => v !== null)
      return { ...s, runs: h.reduce((n, d) => n + d.runs.length, 0), days: h.length, best: Math.min(...h.map((d) => d.best)), topSpeed: speeds.length ? Math.max(...speeds) : null, first: h[0], last: h[h.length - 1] }
    }),
    jumps: jumpKeys.flatMap((key) => {
      const ts = jumps.filter((t) => seriesKey(t) === key).sort((a, b) => a.localDate.localeCompare(b.localDate))
      const metric = metricsFor(ts[0].type)[0]
      const vals = ts.map((t) => bestOf(metricValues(t, metric), metric)).filter((v): v is number => v !== null)
      return vals.length ? [{ key, label: seriesLabel(ts[0]), metric, first: vals[0], last: vals[vals.length - 1], days: vals.length }] : []
    }),
    weekRows: block ? weekRows(weeks, { throws, sets, sprints, checkIns: (all.checkIns ?? []).filter((c) => mine(c.localDate)) }) : [],
    reflections: reflectionsOf([{ kind: 'throw', items: sessions }, { kind: 'strength', items: strengthSessions }, { kind: 'sprint', items: sprints }]),
  }
}

/** Average per week that already has training, so a running block compares fairly with a finished one. */
export function perWeek(r: BlockReport, value: (w: BlockWeek) => number | null): number | null {
  const ws = r.weeks.filter((w) => w.days > 0)
  if (ws.length === 0) return null
  return ws.reduce((a, w) => a + (value(w) ?? 0), 0) / ws.length
}
