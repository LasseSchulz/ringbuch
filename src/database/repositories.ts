/**
 * Data access layer. UI and services only talk to these functions, never to Dexie directly
 * (reads via hooks are the exception). A future sync backend (e.g. Supabase) can be added here.
 */
import { BACKUP_TABLES, getDb } from './db'
import { defaultSettings, COMPETITION_TYPE_KEY } from './defaults'
import { athleteSchema, seasonSchema, sessionSchema, settingsSchema, throwSchema } from './schemas'
import type {
  AppSettings, AthleteProfile, Environment, Id, PlanRef, Reflection, Scale5, Season, Throw, ThrowStatus, TrainingSession,
} from '@/types/entities'
import { newId, nowIso } from '@/utils/id'
import { toLocalDate } from '@/utils/dates'

export class ValidationError extends Error {}

function check<T>(schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } } }, value: T): T {
  const r = schema.safeParse(value)
  if (!r.success) throw new ValidationError(r.error?.issues.map((i) => i.message).join(', ') ?? 'Ungültige Daten')
  return value
}

// ------------------------------------------------------------------ settings

export async function getSettings(): Promise<AppSettings> {
  const db = getDb()
  const s = await db.settings.get('app')
  if (s) return s
  const d = defaultSettings()
  await db.settings.put(d)
  return d
}

export async function updateSettings(patch: Partial<Omit<AppSettings, 'id'>>): Promise<AppSettings> {
  const db = getDb()
  return db.transaction('rw', db.settings, async () => {
    const cur = await getSettings()
    const next = check(settingsSchema, { ...cur, ...patch, id: 'app' as const, updatedAt: nowIso() })
    await db.settings.put(next)
    return next
  })
}

// ------------------------------------------------------------------ athlete & seasons

export async function createAthlete(input: { name: string; birthYear?: number | null; club?: string | null }): Promise<AthleteProfile> {
  const now = nowIso()
  const a = check(athleteSchema, { id: newId(), createdAt: now, updatedAt: now, name: input.name.trim(), birthYear: input.birthYear ?? null, club: input.club?.trim() || null })
  await getDb().athletes.add(a)
  return a
}

export async function updateAthlete(id: Id, patch: Partial<Pick<AthleteProfile, 'name' | 'birthYear' | 'club'>>): Promise<void> {
  const db = getDb()
  const cur = await db.athletes.get(id)
  if (!cur) throw new ValidationError('Profil nicht gefunden')
  await db.athletes.put(check(athleteSchema, { ...cur, ...patch, updatedAt: nowIso() }))
}

export async function saveSeason(input: Omit<Season, 'id' | 'createdAt' | 'updatedAt'> & { id?: Id }): Promise<Season> {
  const db = getDb()
  const now = nowIso()
  const existing = input.id ? await db.seasons.get(input.id) : undefined
  const s = check(seasonSchema, { ...input, id: input.id ?? newId(), createdAt: existing?.createdAt ?? now, updatedAt: now }) as Season
  await db.seasons.put(s)
  return s
}

export async function deleteSeason(id: Id): Promise<void> {
  await getDb().seasons.delete(id)
}

// ------------------------------------------------------------------ sessions

export interface StartSessionInput {
  athleteId: Id
  type: string
  environment: Environment
  shotWeightG: number
  technique: string
  location?: string | null
  focusTags?: string[]
  withDistance?: boolean
  timeZone: string
  at?: Date
  planRef?: PlanRef | null
}

export async function startSession(input: StartSessionInput): Promise<TrainingSession> {
  const at = input.at ?? new Date()
  const now = nowIso()
  const s: TrainingSession = check(sessionSchema, {
    id: newId(),
    athleteId: input.athleteId,
    createdAt: now,
    updatedAt: now,
    localDate: toLocalDate(at, input.timeZone),
    startedAt: at.toISOString(),
    endedAt: null,
    durationMin: null,
    location: input.location?.trim() || null,
    environment: input.environment,
    type: input.type,
    weather: null,
    surface: null,
    focusTags: input.focusTags ?? [],
    withDistance: input.withDistance ?? true,
    quality: null,
    rpe: null,
    notes: null,
    status: 'active',
    lastShotWeightG: input.shotWeightG,
    lastTechnique: input.technique,
    planRef: input.planRef ?? null,
  })
  await getDb().sessions.add(s)
  return s
}

export function contextForType(type: string): Throw['context'] {
  return type === COMPETITION_TYPE_KEY ? 'competition' : 'training'
}

export type SessionPatch = Partial<Omit<TrainingSession, 'id' | 'athleteId' | 'createdAt' | 'updatedAt'>>

/** Updates a session; type/environment/date changes cascade to the denormalised throw fields. */
export async function updateSession(id: Id, patch: SessionPatch): Promise<TrainingSession> {
  const db = getDb()
  return db.transaction('rw', db.sessions, db.throws, async () => {
    const cur = await db.sessions.get(id)
    if (!cur) throw new ValidationError('Einheit nicht gefunden')
    const next = check(sessionSchema, { ...cur, ...patch, updatedAt: nowIso() }) as TrainingSession
    await db.sessions.put(next)
    if (next.type !== cur.type || next.environment !== cur.environment || next.localDate !== cur.localDate) {
      const now = nowIso()
      await db.throws.where('sessionId').equals(id).modify((t) => {
        t.context = contextForType(next.type)
        t.environment = next.environment
        t.localDate = next.localDate
        t.updatedAt = now
      })
    }
    return next
  })
}

export async function completeSession(
  id: Id,
  input: { durationMin: number | null; rpe: number | null; quality: Scale5 | null; focusTags: string[]; notes: string | null; type?: string; endedAt?: Date } & Reflection,
): Promise<TrainingSession> {
  return updateSession(id, {
    status: 'completed',
    endedAt: (input.endedAt ?? new Date()).toISOString(),
    durationMin: input.durationMin,
    rpe: input.rpe,
    quality: input.quality,
    focusTags: input.focusTags,
    ...(input.type ? { type: input.type } : {}),
    notes: input.notes?.trim() || null,
    wentWell: input.wentWell ?? null,
    wentBadly: input.wentBadly ?? null,
  })
}

/** Kept when the athlete starts over: profile, settings, exercises and seasons. */
const KEEP_ON_RESTART: readonly string[] = ['settings', 'athletes', 'exercises', 'seasons']

/**
 * Deletes all training data and plans, the profile and the account stay. While the device sync is on, the next sync
 * deletes the same records in the cloud and on all other devices.
 */
export async function startOver(): Promise<void> {
  const db = getDb()
  const tables = BACKUP_TABLES.filter((t) => !KEEP_ON_RESTART.includes(t)).map((t) => db.table(t))
  await db.transaction('rw', tables, async () => {
    for (const t of tables) await t.clear()
  })
}

export async function reopenSession(id: Id): Promise<void> {
  await updateSession(id, { status: 'active', endedAt: null })
}

export async function deleteSession(id: Id): Promise<void> {
  const db = getDb()
  await db.transaction('rw', db.sessions, db.throws, async () => {
    await db.throws.where('sessionId').equals(id).delete()
    await db.sessions.delete(id)
  })
}

export async function getActiveSession(athleteId: Id): Promise<TrainingSession | undefined> {
  const list = await getDb().sessions.where('status').equals('active').toArray()
  return list.filter((s) => s.athleteId === athleteId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
}

// ------------------------------------------------------------------ throws

export interface AddThrowInput {
  sessionId: Id
  status: ThrowStatus
  distanceCm: number | null
  shotWeightG: number
  technique: string
  foulReason?: string | null
  /** Counted throws without distance are identical by nature, so the double-tap check is skipped. */
  allowRepeat?: boolean
  at?: Date
}

export class DuplicateThrowError extends Error {}

/** Window in which an identical entry is treated as an accidental double tap. */
export const DUPLICATE_WINDOW_MS = 2000

export async function addThrow(input: AddThrowInput): Promise<Throw> {
  const db = getDb()
  return db.transaction('rw', db.sessions, db.throws, async () => {
    const session = await db.sessions.get(input.sessionId)
    if (!session) throw new ValidationError('Einheit nicht gefunden')
    const existing = await db.throws.where('sessionId').equals(input.sessionId).sortBy('attemptNo')
    const last = existing[existing.length - 1]
    const at = input.at ?? new Date()
    if (
      last &&
      !input.allowRepeat &&
      last.distanceCm === input.distanceCm &&
      last.status === input.status &&
      last.shotWeightG === input.shotWeightG &&
      at.getTime() - new Date(last.at).getTime() < DUPLICATE_WINDOW_MS
    ) {
      throw new DuplicateThrowError('Identischer Versuch wurde gerade schon gespeichert.')
    }
    const now = nowIso()
    const t: Throw = check(throwSchema, {
      id: newId(),
      athleteId: session.athleteId,
      createdAt: now,
      updatedAt: now,
      sessionId: session.id,
      competitionId: null,
      at: at.toISOString(),
      localDate: session.localDate,
      attemptNo: (last?.attemptNo ?? 0) + 1,
      distanceCm: input.status === 'skipped' ? null : input.distanceCm,
      shotWeightG: input.shotWeightG,
      technique: input.technique,
      status: input.status,
      foulReason: input.status === 'foul' ? input.foulReason ?? null : null,
      feel: null,
      tags: [],
      notes: null,
      videoUrl: null,
      context: contextForType(session.type),
      environment: session.environment,
    }) as Throw
    await db.throws.add(t)
    if (session.lastShotWeightG !== input.shotWeightG || session.lastTechnique !== input.technique) {
      await db.sessions.update(session.id, { lastShotWeightG: input.shotWeightG, lastTechnique: input.technique, updatedAt: now })
    }
    return t
  })
}

export type ThrowPatch = Partial<Pick<Throw, 'distanceCm' | 'shotWeightG' | 'technique' | 'status' | 'foulReason' | 'feel' | 'tags' | 'notes' | 'videoUrl'>>

export async function updateThrow(id: Id, patch: ThrowPatch): Promise<Throw> {
  const db = getDb()
  const cur = await db.throws.get(id)
  if (!cur) throw new ValidationError('Stoß nicht gefunden')
  const merged = { ...cur, ...patch, updatedAt: nowIso() }
  if (merged.status === 'skipped') merged.distanceCm = null
  if (merged.status !== 'foul') merged.foulReason = null
  const next = check(throwSchema, merged) as Throw
  await db.throws.put(next)
  return next
}

export async function deleteThrow(id: Id): Promise<void> {
  await getDb().throws.delete(id)
}

/** Removes the most recent attempt of a session and returns it (for undo). */
export async function undoLastThrow(sessionId: Id): Promise<Throw | undefined> {
  const db = getDb()
  return db.transaction('rw', db.throws, async () => {
    const list = await db.throws.where('sessionId').equals(sessionId).sortBy('attemptNo')
    const last = list[list.length - 1]
    if (last) await db.throws.delete(last.id)
    return last
  })
}

export async function setSessionDefaults(sessionId: Id, shotWeightG: number, technique: string): Promise<void> {
  await getDb().sessions.update(sessionId, { lastShotWeightG: shotWeightG, lastTechnique: technique, updatedAt: nowIso() })
}

/** Adds a technique focus tag (or re-activates an existing one with the same name) and returns its key. */
export async function addTechniqueTag(label: string): Promise<string> {
  const name = label.trim().slice(0, 60)
  if (!name) throw new ValidationError('Bitte einen Schwerpunkt eingeben')
  const { techniqueTags } = await getSettings()
  const norm = (s: string) => s.trim().toLocaleLowerCase('de-DE')
  const hit = techniqueTags.find((t) => norm(t.label) === norm(name))
  if (hit) {
    if (hit.archived) await updateSettings({ techniqueTags: techniqueTags.map((t) => (t.key === hit.key ? { ...t, archived: false } : t)) })
    return hit.key
  }
  const key = `tag_${newId()}`
  await updateSettings({ techniqueTags: [...techniqueTags, { key, label: name, builtin: false }] })
  return key
}
