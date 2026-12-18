import { z } from 'zod'

/** Central validation rules. Used for user input, imports and backup restore. */

const id = z.string().min(1).max(64)
const iso = z.string().min(10).max(40)
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum im Format JJJJ-MM-TT')
const scale5 = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
const shortText = z.string().max(200)
const longText = z.string().max(5000)

const reflection = { wentWell: longText.nullable().optional(), wentBadly: longText.nullable().optional() }

const base = { id, createdAt: iso, updatedAt: iso }
const scoped = { ...base, athleteId: id }

export const labeledOptionSchema = z.object({
  key: z.string().min(1).max(60),
  label: z.string().min(1).max(60),
  builtin: z.boolean(),
  archived: z.boolean().optional(),
})

export const athleteSchema = z.object({
  ...base,
  name: z.string().min(1, 'Name fehlt').max(100),
  birthYear: z.number().int().min(1900).max(2100).nullable(),
  club: shortText.nullable(),
})

export const seasonSchema = z
  .object({
    ...scoped,
    name: z.string().min(1, 'Name fehlt').max(60),
    startDate: localDate,
    endDate: localDate,
    peakDate: localDate.nullable(),
  })
  .refine((s) => s.endDate >= s.startDate, { message: 'Ende liegt vor dem Beginn', path: ['endDate'] })

export const sessionSchema = z.object({
  ...scoped,
  ...reflection,
  localDate,
  startedAt: iso,
  endedAt: iso.nullable(),
  durationMin: z.number().int().min(0).max(600).nullable(),
  location: shortText.nullable(),
  environment: z.enum(['indoor', 'outdoor']),
  type: z.string().min(1).max(60),
  weather: shortText.nullable(),
  surface: shortText.nullable(),
  focusTags: z.array(z.string().max(60)).max(50),
  quality: scale5.nullable(),
  rpe: z.number().min(0).max(10).nullable(),
  notes: longText.nullable(),
  status: z.enum(['active', 'completed']),
  lastShotWeightG: z.number().int().min(1000).max(30000),
  lastTechnique: z.string().min(1).max(60),
  planRef: z.object({ planId: id, weekday: z.number().int().min(1).max(7) }).nullable().optional(),
  withDistance: z.boolean().optional(),
})

export const throwSchema = z
  .object({
    ...scoped,
    sessionId: id,
    competitionId: id.nullable(),
    at: iso,
    localDate,
    attemptNo: z.number().int().min(1).max(1000),
    distanceCm: z.number().int().min(50).max(3000).nullable(),
    shotWeightG: z.number().int().min(1000).max(30000),
    technique: z.string().min(1).max(60),
    status: z.enum(['valid', 'foul', 'skipped']),
    foulReason: shortText.nullable(),
    feel: scale5.nullable(),
    tags: z.array(z.string().max(60)).max(30),
    notes: longText.nullable(),
    videoUrl: z.string().max(2000).regex(/^https?:\/\//i, 'Nur http(s)-Links').nullable(),
    context: z.enum(['training', 'competition']),
    environment: z.enum(['indoor', 'outdoor']),
  })
  .refine((t) => t.status !== 'skipped' || t.distanceCm === null, { message: 'Ausgelassener Versuch hat keine Weite', path: ['distanceCm'] })

export const settingsSchema = z.object({
  id: z.literal('app'),
  athleteId: id.nullable(),
  onboardingDone: z.boolean(),
  competitionShotWeightG: z.number().int().min(1000).max(30000),
  shotWeightsG: z.array(z.number().int().min(1000).max(30000)).min(1).max(40),
  techniques: z.array(labeledOptionSchema).min(1).max(40),
  sessionTypes: z.array(labeledOptionSchema).min(1).max(40),
  techniqueTags: z.array(labeledOptionSchema).max(200),
  foulReasons: z.array(z.string().max(60)).max(40),
  timeZone: z.string().min(1).max(60),
  locale: z.enum(['de', 'en']),
  theme: z.enum(['dark', 'light', 'system']),
  backupReminderDays: z.number().int().min(0).max(365),
  lastBackupAt: iso.nullable(),
  updatedAt: iso,
})

// ------------------------------------------------------------------ Phase 2

const weekday = z.number().int().min(1).max(7)
const planRef = z.object({ planId: id, weekday })
const velocity = z.number().min(0.01).max(5)
const vlPct = z.number().min(0).max(100)
const count = (max: number) => z.number().int().min(1).max(max)

export const exerciseSchema = z.object({
  ...scoped,
  name: z.string().trim().min(1, 'Name fehlt').max(60),
  category: z.enum(['olympic', 'squat', 'press', 'pull', 'hinge', 'other']),
  builtin: z.boolean(),
  archived: z.boolean(),
  mvtMps: velocity.nullable(),
})

export const planThrowItemSchema = z.object({
  id,
  sets: count(50),
  reps: count(100),
  technique: z.string().min(1).max(60),
  shotWeightG: z.number().int().min(1000).max(30000),
  note: shortText.nullable(),
})

export const planStrengthItemSchema = z.object({
  id,
  exerciseId: id,
  sets: count(50),
  reps: count(100),
  targetVelocityMps: velocity.nullable(),
  velocityLossPct: vlPct.nullable(),
  note: shortText.nullable(),
  repsText: z.string().max(40).nullable().optional(),
})

export const planBlockSchema = z.object({
  id,
  title: z.string().trim().min(1, 'Titel fehlt').max(80),
  kind: z.enum(['throw', 'strength', 'note']),
  text: z.string().max(1000).nullable(),
  throwItems: z.array(planThrowItemSchema).max(30),
  strengthItems: z.array(planStrengthItemSchema).max(30),
})

export const planSchema = z
  .object({
    ...scoped,
    name: z.string().trim().min(1, 'Name fehlt').max(80),
    startDate: localDate,
    endDate: localDate,
    notes: longText.nullable(),
    days: z
      .array(z.object({ weekday, blocks: z.array(planBlockSchema).max(20) }))
      .length(7)
      .refine((d) => d.every((x, i) => x.weekday === i + 1), 'Wochentage in falscher Reihenfolge'),
  })
  .refine((p) => p.endDate >= p.startDate, { message: 'Ende liegt vor dem Beginn', path: ['endDate'] })

export const strengthSessionSchema = z.object({
  ...scoped,
  ...reflection,
  localDate,
  startedAt: iso,
  endedAt: iso.nullable(),
  durationMin: z.number().int().min(0).max(600).nullable(),
  rpe: z.number().min(0).max(10).nullable(),
  notes: longText.nullable(),
  status: z.enum(['active', 'completed']),
  planRef: planRef.nullable(),
  items: z
    .array(
      z.object({
        exerciseId: id,
        plannedSets: count(50).nullable(),
        plannedReps: count(100).nullable(),
        targetVelocityMps: velocity.nullable(),
        velocityLossPct: vlPct.nullable(),
        repsText: z.string().max(40).nullable().optional(),
        note: shortText.nullable().optional(),
      }),
    )
    .max(40),
})

export const strengthSetSchema = z.object({
  ...scoped,
  exerciseId: id,
  sessionId: id.nullable(),
  localDate,
  setNo: count(200),
  loadG: z.number().int().min(0, 'Gewicht fehlt').max(500_000, 'Gewicht über 500 kg'),
  reps: count(100),
  repVelocitiesMps: z.array(velocity.nullable()).max(100).nullable().optional(),
  meanVelocityMps: velocity.nullable(),
  peakVelocityMps: velocity.nullable(),
  velocityLossPct: vlPct.nullable(),
  meanPowerW: z.number().min(0).max(20000).nullable(),
  peakPowerW: z.number().min(0).max(20000).nullable(),
  rpe: z.number().min(0).max(10).nullable(),
  source: z.enum(['manual', 'import']),
  importBatchId: id.nullable(),
  notes: longText.nullable(),
})

export const jumpTestSchema = z
  .object({
    ...scoped,
    localDate,
    type: z.enum(['SJ', 'CMJ', 'CMJ_ARMS', 'DJ']),
    boxHeightCm: z.number().min(5, 'Kastenhöhe 5–150 cm').max(150, 'Kastenhöhe 5–150 cm').nullable(),
    attempts: z
      .array(
        z.object({
          heightCm: z.number().min(1).max(100, 'Höhe über 100 cm').nullable(),
          contactMs: z.number().min(50, 'Kontaktzeit 50–1000 ms').max(1000, 'Kontaktzeit 50–1000 ms').nullable(),
          rsi: z.number().min(0).max(10).nullable(),
          heightImpulseCm: z.number().min(0).max(150).nullable(),
          maxForceN: z.number().min(0).max(50_000).nullable(),
          relForcePct: z.number().min(0).max(5000).nullable(),
          flagged: z.boolean(),
        }),
      )
      .min(1, 'Mindestens ein Versuch')
      .max(50),
    reportBests: z.array(z.object({ metric: z.enum(['height', 'contact', 'rsi']), value: z.number().min(0).max(2000), localDate })).max(10),
    source: z.enum(['manual', 'pdf']),
    notes: longText.nullable(),
  })
  .refine((t) => t.attempts.some((a) => a.heightCm !== null), { message: 'Mindestens ein Versuch mit Sprunghöhe', path: ['attempts'] })

const sprintDistance = z.number().int().min(300, 'Strecke 3–100 m').max(10_000, 'Strecke 3–100 m')
const sprintLoad = z.number().int().min(0).max(60_000, 'Widerstand höchstens 60 kg')
const sprintTime = z.number().int().min(500, 'Zeit 0,5–30 s').max(30_000, 'Zeit 0,5–30 s')
export const sprintSessionSchema = z.object({
  ...scoped,
  ...reflection,
  localDate,
  runs: z
    .array(
      z.object({
        set: z.number().int().min(1).max(20),
        distanceCm: sprintDistance,
        timeMs: sprintTime,
        topSpeedMps: z.number().min(0.5, 'Höchstgeschwindigkeit 0,5–13 m/s').max(13, 'Höchstgeschwindigkeit 0,5–13 m/s').nullable(),
        loadG: sprintLoad.nullable(),
      }),
    )
    .min(1, 'Mindestens ein Lauf mit Zeit')
    .max(60),
  target: z.object({ sets: z.number().int().min(1).max(20), reps: z.number().int().min(1).max(50), distanceCm: sprintDistance, loadG: sprintLoad.nullable(), timeMs: sprintTime.nullable() }).nullable(),
  source: z.enum(['manual', 'photo']),
  notes: longText.nullable(),
})

const minutes = z.number().int().min(0).max(1200)
const clock = z.string().regex(/^\d{2}:\d{2}$/)
export const checkInSchema = z.object({
  ...scoped,
  localDate,
  sleepMin: z.number().int().min(0, 'Schlaf 0–20 Stunden').max(1200, 'Schlaf 0–20 Stunden').nullable(),
  deepMin: minutes.nullable(),
  remMin: minutes.nullable(),
  awakeMin: minutes.nullable(),
  sleepFrom: clock.nullable(),
  sleepTo: clock.nullable(),
  sleepSource: z.enum(['manual', 'health']).nullable(),
  sleepQuality: scale5.nullable(),
  bodyFeel: scale5.nullable(),
  soreness: scale5.nullable(),
  mood: scale5.nullable(),
  stress: scale5.nullable(),
  notes: longText.nullable(),
})

export const competitionSchema = z.object({
  ...scoped,
  name: z.string().trim().min(1, 'Name fehlt').max(100),
  localDate,
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Uhrzeit im Format HH:MM').nullable(),
  location: shortText.nullable(),
  environment: z.enum(['indoor', 'outdoor']),
  category: shortText.nullable(),
  importance: z.enum(['buildup', 'regular', 'qualification', 'championship', 'peak']),
  shotWeightG: z.number().int().min(1000).max(30000),
  status: z.enum(['planned', 'completed', 'cancelled']),
  placement: z.number().int().min(1).max(999).nullable(),
  fieldSize: z.number().int().min(1).max(999).nullable(),
  conditions: shortText.nullable(),
  goals: longText.nullable(),
  notes: longText.nullable(),
  resultSource: shortText.nullable(),
  sessionId: id.nullable(),
})

export const coachNoteSchema = z
  .object({
    ...scoped,
    planId: id.nullable(),
    weekStart: localDate.nullable(),
    exerciseId: id.nullable(),
    deload: z.boolean(),
    loadPct: z.number().int().min(10, 'Gewicht 10–150 %').max(150, 'Gewicht 10–150 %').nullable(),
    text: z.string().max(2000).nullable(),
  })
  .refine((n) => n.weekStart !== null || (n.exerciseId !== null && n.planId !== null), { message: 'Woche oder Übung fehlt' })
  .refine((n) => !!n.text || n.deload || n.loadPct !== null, { message: 'Notiz ist leer', path: ['text'] })

/** Tables without a UI yet are validated loosely (object with id) so backups round-trip them. */
export const looseRecordSchema = z.object({ id }).passthrough()

export const BACKUP_FORMAT = 'ringbuch-backup'

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.number().int().min(1),
  appVersion: z.string(),
  exportedAt: iso,
  tables: z.record(z.string(), z.array(z.unknown())),
})
export type BackupFile = z.infer<typeof backupSchema>
