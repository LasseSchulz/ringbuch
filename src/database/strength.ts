/**
 * Data access for Phase 2: exercises, training plans and weight-room sessions/sets.
 */
import { getDb } from './db'
import { DEFAULT_EXERCISES } from './defaults'
import { exerciseSchema, planSchema, strengthSessionSchema, strengthSetSchema } from './schemas'
import { ValidationError } from './repositories'
import type {
  Exercise, ExerciseCategory, Id, PlanDay, PlanRef, Reflection, StrengthSession, StrengthSessionItem, StrengthSet, TrainingPlan, Weekday,
} from '@/types/entities'
import { newId, nowIso } from '@/utils/id'
import { toLocalDate } from '@/utils/dates'

function check<T>(schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } } }, value: T): T {
  const r = schema.safeParse(value)
  if (!r.success) throw new ValidationError(r.error?.issues.map((i) => i.message).join(', ') ?? 'Ungültige Daten')
  return value
}

const norm = (s: string) => s.trim().toLocaleLowerCase('de-DE')

// ------------------------------------------------------------------ exercises

/** Creates the starter library once per athlete. Safe to call repeatedly. */
export async function ensureDefaultExercises(athleteId: Id): Promise<void> {
  const db = getDb()
  await db.transaction('rw', db.exercises, async () => {
    const existing = await db.exercises.where('athleteId').equals(athleteId).count()
    if (existing > 0) return
    const now = nowIso()
    await db.exercises.bulkAdd(
      DEFAULT_EXERCISES.map((e) => ({ id: newId(), athleteId, createdAt: now, updatedAt: now, name: e.name, category: e.category, builtin: true, archived: false, mvtMps: null })),
    )
  })
}

export async function saveExercise(input: { id?: Id; athleteId: Id; name: string; category: ExerciseCategory; archived?: boolean; mvtMps?: number | null }): Promise<Exercise> {
  const db = getDb()
  return db.transaction('rw', db.exercises, async () => {
    const all = await db.exercises.where('athleteId').equals(input.athleteId).toArray()
    const clash = all.find((e) => e.id !== input.id && norm(e.name) === norm(input.name))
    if (clash) throw new ValidationError(`Übung „${clash.name}“ gibt es schon`)
    const cur = input.id ? all.find((e) => e.id === input.id) : undefined
    const now = nowIso()
    const e = check(exerciseSchema, {
      id: cur?.id ?? newId(),
      athleteId: input.athleteId,
      createdAt: cur?.createdAt ?? now,
      updatedAt: now,
      name: input.name.trim(),
      category: input.category,
      builtin: cur?.builtin ?? false,
      archived: input.archived ?? cur?.archived ?? false,
      mvtMps: input.mvtMps !== undefined ? input.mvtMps : (cur?.mvtMps ?? null),
    }) as Exercise
    await db.exercises.put(e)
    return e
  })
}

/** Finds an exercise by name (case-insensitive) or creates it. Used by plan import. */
export async function findOrCreateExercise(athleteId: Id, name: string, category: ExerciseCategory = 'other'): Promise<Exercise> {
  const db = getDb()
  const all = await db.exercises.where('athleteId').equals(athleteId).toArray()
  const hit = all.find((e) => norm(e.name) === norm(name))
  if (hit) {
    if (hit.archived) await db.exercises.update(hit.id, { archived: false, updatedAt: nowIso() })
    return hit
  }
  return saveExercise({ athleteId, name, category })
}

// ------------------------------------------------------------------ plans

export const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7]

export function emptyPlanDays(): PlanDay[] {
  return WEEKDAYS.map((weekday) => ({ weekday, blocks: [] }))
}

export async function savePlan(input: Omit<TrainingPlan, 'id' | 'createdAt' | 'updatedAt'> & { id?: Id }): Promise<TrainingPlan> {
  const db = getDb()
  const now = nowIso()
  const cur = input.id ? await db.plans.get(input.id) : undefined
  const p = check(planSchema, { ...input, id: cur?.id ?? input.id ?? newId(), createdAt: cur?.createdAt ?? now, updatedAt: now }) as TrainingPlan
  await db.plans.put(p)
  return p
}

/** Deletes a plan. Sessions that were started from it keep their data; their plan link just points nowhere. */
export async function deletePlan(id: Id): Promise<void> {
  await getDb().plans.delete(id)
}

/** ISO weekday (1 = Monday) of a local date. */
export function weekdayOf(localDate: string): Weekday {
  const d = new Date(`${localDate}T12:00:00Z`).getUTCDay()
  return (d === 0 ? 7 : d) as Weekday
}

/** The plan covering a date; with overlaps the one that started latest wins. */
export function planForDate(plans: TrainingPlan[], localDate: string): TrainingPlan | null {
  return (
    plans
      .filter((p) => p.startDate <= localDate && p.endDate >= localDate)
      .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
  )
}

export function planDay(plan: TrainingPlan, weekday: Weekday): PlanDay {
  return plan.days.find((d) => d.weekday === weekday) ?? { weekday, blocks: [] }
}

/** Session items (exercise + targets) for a plan day, in plan order. */
export function strengthItemsForDay(day: PlanDay): StrengthSessionItem[] {
  return day.blocks
    .filter((b) => b.kind === 'strength')
    .flatMap((b) => b.strengthItems)
    .map((i) => ({ exerciseId: i.exerciseId, plannedSets: i.sets, plannedReps: i.reps, targetVelocityMps: i.targetVelocityMps, velocityLossPct: i.velocityLossPct, repsText: i.repsText ?? null, note: i.note }))
}

// ------------------------------------------------------------------ strength sessions

export async function startStrengthSession(input: { athleteId: Id; timeZone: string; items: StrengthSessionItem[]; planRef: PlanRef | null; at?: Date }): Promise<StrengthSession> {
  const at = input.at ?? new Date()
  const now = nowIso()
  const s = check(strengthSessionSchema, {
    id: newId(),
    athleteId: input.athleteId,
    createdAt: now,
    updatedAt: now,
    localDate: toLocalDate(at, input.timeZone),
    startedAt: at.toISOString(),
    endedAt: null,
    durationMin: null,
    rpe: null,
    notes: null,
    status: 'active',
    planRef: input.planRef,
    items: input.items,
  }) as StrengthSession
  await getDb().strengthSessions.add(s)
  return s
}

export async function updateStrengthSession(id: Id, patch: Partial<Pick<StrengthSession, 'localDate' | 'durationMin' | 'rpe' | 'notes' | 'items' | 'status' | 'endedAt' | keyof Reflection>>): Promise<StrengthSession> {
  const db = getDb()
  return db.transaction('rw', db.strengthSessions, db.strengthSets, async () => {
    const cur = await db.strengthSessions.get(id)
    if (!cur) throw new ValidationError('Krafteinheit nicht gefunden')
    const next = check(strengthSessionSchema, { ...cur, ...patch, updatedAt: nowIso() }) as StrengthSession
    await db.strengthSessions.put(next)
    if (next.localDate !== cur.localDate) {
      const now = nowIso()
      await db.strengthSets.where('sessionId').equals(id).modify((s) => {
        s.localDate = next.localDate
        s.updatedAt = now
      })
    }
    return next
  })
}

/** Adds an exercise to a running session (no planned targets). */
export async function addSessionExercise(sessionId: Id, exerciseId: Id): Promise<void> {
  const s = await getDb().strengthSessions.get(sessionId)
  if (!s) throw new ValidationError('Krafteinheit nicht gefunden')
  if (s.items.some((i) => i.exerciseId === exerciseId)) return
  await updateStrengthSession(sessionId, { items: [...s.items, { exerciseId, plannedSets: null, plannedReps: null, targetVelocityMps: null, velocityLossPct: null }] })
}

export async function completeStrengthSession(id: Id, input: { rpe: number | null; durationMin: number | null; notes: string | null } & Reflection): Promise<void> {
  await updateStrengthSession(id, { ...input, status: 'completed', endedAt: nowIso() })
}

export async function reopenStrengthSession(id: Id): Promise<void> {
  await updateStrengthSession(id, { status: 'active', endedAt: null })
}

export async function deleteStrengthSession(id: Id): Promise<void> {
  const db = getDb()
  await db.transaction('rw', db.strengthSessions, db.strengthSets, async () => {
    await db.strengthSets.where('sessionId').equals(id).delete()
    await db.strengthSessions.delete(id)
  })
}

export class DuplicateSetError extends Error {}
export const DUPLICATE_SET_WINDOW_MS = 2000

export interface SetInput {
  sessionId: Id
  exerciseId: Id
  loadG: number
  reps: number
  meanVelocityMps: number | null
  velocityLossPct: number | null
  repVelocitiesMps?: (number | null)[] | null
  peakVelocityMps?: number | null
  notes?: string | null
}

export async function addStrengthSet(input: SetInput, opts: { allowDuplicate?: boolean } = {}): Promise<StrengthSet> {
  const db = getDb()
  return db.transaction('rw', db.strengthSessions, db.strengthSets, async () => {
    const session = await db.strengthSessions.get(input.sessionId)
    if (!session) throw new ValidationError('Krafteinheit nicht gefunden')
    const prev = (await db.strengthSets.where('sessionId').equals(input.sessionId).toArray()).filter((s) => s.exerciseId === input.exerciseId)
    const last = prev.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    if (
      !opts.allowDuplicate &&
      last &&
      Date.now() - new Date(last.createdAt).getTime() < DUPLICATE_SET_WINDOW_MS &&
      last.loadG === input.loadG &&
      last.reps === input.reps &&
      last.meanVelocityMps === input.meanVelocityMps
    ) {
      throw new DuplicateSetError('Gleicher Satz wurde gerade schon gespeichert')
    }
    const now = nowIso()
    const set = check(strengthSetSchema, {
      id: newId(),
      athleteId: session.athleteId,
      createdAt: now,
      updatedAt: now,
      exerciseId: input.exerciseId,
      sessionId: input.sessionId,
      localDate: session.localDate,
      setNo: prev.reduce((m, s) => Math.max(m, s.setNo), 0) + 1,
      loadG: input.loadG,
      reps: input.reps,
      repVelocitiesMps: input.repVelocitiesMps ?? null,
      meanVelocityMps: input.meanVelocityMps,
      peakVelocityMps: input.peakVelocityMps ?? null,
      velocityLossPct: input.velocityLossPct,
      meanPowerW: null,
      peakPowerW: null,
      rpe: null,
      source: 'manual',
      importBatchId: null,
      notes: input.notes?.trim() || null,
    }) as StrengthSet
    await db.strengthSets.add(set)
    if (!session.items.some((i) => i.exerciseId === input.exerciseId)) {
      await db.strengthSessions.put({
        ...session,
        updatedAt: now,
        items: [...session.items, { exerciseId: input.exerciseId, plannedSets: null, plannedReps: null, targetVelocityMps: null, velocityLossPct: null }],
      })
    }
    return set
  })
}

export async function updateStrengthSet(id: Id, patch: Partial<Pick<StrengthSet, 'loadG' | 'reps' | 'repVelocitiesMps' | 'meanVelocityMps' | 'velocityLossPct' | 'peakVelocityMps' | 'notes'>>): Promise<void> {
  const db = getDb()
  const cur = await db.strengthSets.get(id)
  if (!cur) throw new ValidationError('Satz nicht gefunden')
  await db.strengthSets.put(check(strengthSetSchema, { ...cur, ...patch, updatedAt: nowIso() }) as StrengthSet)
}

/** Deletes a set and renumbers the following sets of the same exercise in that session. */
export async function deleteStrengthSet(id: Id): Promise<StrengthSet | null> {
  const db = getDb()
  return db.transaction('rw', db.strengthSets, async () => {
    const cur = await db.strengthSets.get(id)
    if (!cur) return null
    await db.strengthSets.delete(id)
    if (cur.sessionId) {
      const now = nowIso()
      await db.strengthSets
        .where('sessionId')
        .equals(cur.sessionId)
        .filter((s) => s.exerciseId === cur.exerciseId && s.setNo > cur.setNo)
        .modify((s) => {
          s.setNo -= 1
          s.updatedAt = now
        })
    }
    return cur
  })
}

/** Puts a deleted set back (undo). */
export async function restoreStrengthSet(set: StrengthSet): Promise<void> {
  const db = getDb()
  await db.transaction('rw', db.strengthSets, async () => {
    if (set.sessionId) {
      const now = nowIso()
      await db.strengthSets
        .where('sessionId')
        .equals(set.sessionId)
        .filter((s) => s.exerciseId === set.exerciseId && s.setNo >= set.setNo)
        .modify((s) => {
          s.setNo += 1
          s.updatedAt = now
        })
    }
    await db.strengthSets.put(set)
  })
}
