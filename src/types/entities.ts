/**
 * RINGBUCH domain model.
 *
 * Conventions
 * - All ids are UUID v4 strings.
 * - Distances are stored as integer centimetres (`…Cm`), masses as integer grams (`…G`).
 * - `localDate` is the training day as `YYYY-MM-DD` in the athlete's time zone (default Europe/Berlin).
 *   Absolute moments (`…At`) are ISO-8601 UTC strings.
 * - `null` means "not recorded". It is never replaced by 0.
 * - Every entity carries `athleteId` so that several athletes, sync and coach access can be added later.
 */

export type Id = string
export type IsoDateTime = string
export type LocalDate = string

export interface BaseEntity {
  id: Id
  createdAt: IsoDateTime
  updatedAt: IsoDateTime
}

export interface AthleteScoped extends BaseEntity {
  athleteId: Id
}

export type Environment = 'indoor' | 'outdoor'
export type ThrowStatus = 'valid' | 'foul' | 'skipped'
export type ThrowContext = 'training' | 'competition'
export type Scale5 = 1 | 2 | 3 | 4 | 5

// ---------------------------------------------------------------- Phase 1 (implemented)

export interface AthleteProfile extends BaseEntity {
  name: string
  birthYear: number | null
  club: string | null
}

export interface Season extends AthleteScoped {
  name: string
  startDate: LocalDate
  endDate: LocalDate
  /** Optional main target date (e.g. championship) used for countdowns. */
  peakDate: LocalDate | null
}

export interface TrainingSession extends AthleteScoped {
  localDate: LocalDate
  startedAt: IsoDateTime
  endedAt: IsoDateTime | null
  /** Effective training time in minutes, entered or derived from start/end. */
  durationMin: number | null
  location: string | null
  environment: Environment
  /** Key of a session type from settings (e.g. 'technique', 'competition'). */
  type: string
  weather: string | null
  surface: string | null
  focusTags: string[]
  quality: Scale5 | null
  /** Session RPE, 0–10 (CR-10). */
  rpe: number | null
  notes: string | null
  status: 'active' | 'completed'
  /** Last selections of the live mode, used to resume an interrupted session. */
  lastShotWeightG: number
  lastTechnique: string
}

export interface Throw extends AthleteScoped {
  sessionId: Id
  /** Reserved for the competition module (Phase 3). */
  competitionId: Id | null
  at: IsoDateTime
  localDate: LocalDate
  attemptNo: number
  /** null for fouls without measurement and skipped attempts. */
  distanceCm: number | null
  shotWeightG: number
  technique: string
  status: ThrowStatus
  foulReason: string | null
  feel: Scale5 | null
  tags: string[]
  notes: string | null
  videoUrl: string | null
  /** Denormalised from the session so analytics need no joins. */
  context: ThrowContext
  environment: Environment
}

export interface LabeledOption {
  key: string
  label: string
  builtin: boolean
  archived?: boolean
}

export interface AppSettings {
  id: 'app'
  athleteId: Id | null
  onboardingDone: boolean
  competitionShotWeightG: number
  shotWeightsG: number[]
  techniques: LabeledOption[]
  sessionTypes: LabeledOption[]
  techniqueTags: LabeledOption[]
  foulReasons: string[]
  timeZone: string
  locale: 'de' | 'en'
  theme: 'dark' | 'light' | 'system'
  backupReminderDays: number
  lastBackupAt: IsoDateTime | null
  updatedAt: IsoDateTime
}

// ---------------------------------------------------------------- Phase 2+ (schema reserved, UI not yet built)

export interface TrainingBlock extends AthleteScoped {
  seasonId: Id
  name: string
  phase: 'general_prep' | 'specific_prep' | 'competition_prep' | 'competition' | 'taper' | 'transition'
  startDate: LocalDate
  endDate: LocalDate
  notes: string | null
}

export interface Exercise extends AthleteScoped {
  name: string
  category: 'olympic' | 'squat' | 'press' | 'hinge' | 'other'
  builtin: boolean
  /** Individual minimum velocity threshold for 1RM estimation (m/s), null = not configured. */
  mvtMps: number | null
}

export interface StrengthSet extends AthleteScoped {
  exerciseId: Id
  sessionId: Id | null
  localDate: LocalDate
  setNo: number
  loadG: number
  reps: number
  meanVelocityMps: number | null
  peakVelocityMps: number | null
  meanPowerW: number | null
  peakPowerW: number | null
  rpe: number | null
  source: 'manual' | 'import'
  importBatchId: Id | null
  notes: string | null
}

export interface StrengthRepetition extends AthleteScoped {
  setId: Id
  repNo: number
  meanVelocityMps: number | null
  peakVelocityMps: number | null
  meanPowerW: number | null
  peakPowerW: number | null
  durationMs: number | null
  romCm: number | null
}

export interface TestDefinition extends AthleteScoped {
  name: string
  category: string
  unit: string
  description: string | null
  protocol: string | null
  higherIsBetter: boolean
  targetValue: number | null
  builtin: boolean
}

export interface TestResult extends AthleteScoped {
  testId: Id
  localDate: LocalDate
  value: number
  attemptNo: number
  conditions: string | null
  method: string | null
  implementWeightG: number | null
  notes: string | null
}

export interface DailyCheckIn extends AthleteScoped {
  localDate: LocalDate
  sleepHours: number | null
  sleepQuality: Scale5 | null
  bodyFeel: Scale5 | null
  soreness: Scale5 | null
  motivation: Scale5 | null
  mood: Scale5 | null
  stress: Scale5 | null
  bodyWeightG: number | null
  notes: string | null
}

export interface Complaint extends AthleteScoped {
  checkInId: Id | null
  localDate: LocalDate
  bodyRegion: string
  intensity: number | null
  notes: string | null
}

export interface Competition extends AthleteScoped {
  name: string
  localDate: LocalDate
  startTime: string | null
  location: string | null
  environment: Environment
  category: string | null
  importance: 'buildup' | 'regular' | 'qualification' | 'championship' | 'peak'
  shotWeightG: number
  status: 'planned' | 'completed' | 'cancelled'
  placement: number | null
  fieldSize: number | null
  conditions: string | null
  goals: string | null
  notes: string | null
  resultSource: string | null
  sessionId: Id | null
}

export interface MediaReference extends AthleteScoped {
  url: string
  sessionId: Id | null
  throwId: Id | null
  title: string | null
}

export interface PerformanceGoal extends AthleteScoped {
  seasonId: Id | null
  metric: string
  targetValue: number
  unit: string
  dueDate: LocalDate | null
  notes: string | null
}

export interface PlannedSession extends AthleteScoped {
  blockId: Id | null
  localDate: LocalDate
  type: string
  plannedDurationMin: number | null
  plannedRpe: number | null
  notes: string | null
  completedSessionId: Id | null
}

export interface ImportBatch extends AthleteScoped {
  fileName: string
  source: string
  rowCount: number
  importedCount: number
  mappingId: Id | null
}

export interface ImportMapping extends AthleteScoped {
  name: string
  source: string
  columns: Record<string, string>
}

export interface SavedAnalysis extends AthleteScoped {
  name: string
  config: Record<string, unknown>
}
