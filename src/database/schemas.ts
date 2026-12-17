import { z } from 'zod'

/** Central validation rules. Used for user input, imports and backup restore. */

const id = z.string().min(1).max(64)
const iso = z.string().min(10).max(40)
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum im Format JJJJ-MM-TT')
const scale5 = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
const shortText = z.string().max(200)
const longText = z.string().max(5000)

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
  .refine((t) => t.status !== 'valid' || t.distanceCm !== null, { message: 'Gültiger Stoß braucht eine Weite', path: ['distanceCm'] })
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
