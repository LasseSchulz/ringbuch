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

/** What went well or badly in a session. Missing on records before 0.7.0 = null. */
export interface Reflection {
  wentWell?: string | null
  wentBadly?: string | null
}

export interface TrainingSession extends AthleteScoped, Reflection {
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
  /** Plan day this session was started from (Phase 2). Missing on older records = null. */
  planRef?: PlanRef | null
  /**
   * false = throws are only counted, without distances (typical technique session).
   * Missing on older records = true. Can be switched at any time; single throws keep what was recorded.
   */
  withDistance?: boolean
}

export interface Throw extends AthleteScoped {
  sessionId: Id
  /** Reserved for the competition module (Phase 3). */
  competitionId: Id | null
  at: IsoDateTime
  localDate: LocalDate
  attemptNo: number
  /** null = not measured (counted throws of technique sessions, fouls without measurement, skipped attempts). */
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

// ---------------------------------------------------------------- Phase 2 (implemented): plans & weight room

export type ExerciseCategory = 'olympic' | 'squat' | 'press' | 'pull' | 'hinge' | 'other'

export interface Exercise extends AthleteScoped {
  name: string
  category: ExerciseCategory
  builtin: boolean
  archived: boolean
  /** Individual minimum velocity threshold for 1RM estimation (m/s), null = not configured. */
  mvtMps: number | null
}

/** Weekday 1 = Monday … 7 = Sunday (ISO). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export interface PlanRef {
  planId: Id
  weekday: Weekday
}

export interface PlanThrowItem {
  id: Id
  sets: number
  reps: number
  /** Technique key from settings. */
  technique: string
  shotWeightG: number
  note: string | null
}

export interface PlanStrengthItem {
  id: Id
  exerciseId: Id
  sets: number
  reps: number
  /** Target mean velocity (m/s). */
  targetVelocityMps: number | null
  /** Allowed velocity loss within a set in percent. */
  velocityLossPct: number | null
  note: string | null
  /** Repetitions as written in the plan when a number is not enough, e.g. "6–8 pro Seite". `reps` is then the lower bound. */
  repsText?: string | null
}

export type PlanBlockKind = 'throw' | 'strength' | 'note'

export interface PlanBlock {
  id: Id
  title: string
  kind: PlanBlockKind
  /** Free text (e.g. "2x3x20m + 5kg (WP: 4' / SP: 6')"). */
  text: string | null
  throwItems: PlanThrowItem[]
  strengthItems: PlanStrengthItem[]
}

export interface PlanDay {
  weekday: Weekday
  /** Empty = rest day. */
  blocks: PlanBlock[]
}

/** A weekly template that repeats every week between startDate and endDate. */
export interface TrainingPlan extends AthleteScoped {
  name: string
  startDate: LocalDate
  endDate: LocalDate
  notes: string | null
  /** Always 7 entries, Monday first. */
  days: PlanDay[]
}

export interface StrengthSessionItem {
  exerciseId: Id
  plannedSets: number | null
  plannedReps: number | null
  targetVelocityMps: number | null
  velocityLossPct: number | null
  repsText?: string | null
  note?: string | null
}

export interface StrengthSession extends AthleteScoped, Reflection {
  localDate: LocalDate
  startedAt: IsoDateTime
  endedAt: IsoDateTime | null
  durationMin: number | null
  /** Session RPE, 0–10 (CR-10). */
  rpe: number | null
  notes: string | null
  status: 'active' | 'completed'
  planRef: PlanRef | null
  /** Exercises of this session in order, with the planned targets copied at start. */
  items: StrengthSessionItem[]
}

export interface StrengthSet extends AthleteScoped {
  exerciseId: Id
  sessionId: Id | null
  localDate: LocalDate
  /** 1-based per session and exercise. */
  setNo: number
  loadG: number
  reps: number
  /**
   * Mean velocity of every repetition in order (m/s); null = repetition not captured by the sensor.
   * When present, `meanVelocityMps` and `velocityLossPct` are calculated from it.
   */
  repVelocitiesMps?: (number | null)[] | null
  meanVelocityMps: number | null
  peakVelocityMps: number | null
  /** Velocity loss within the set in percent: (fastest − last repetition) / fastest. */
  velocityLossPct: number | null
  meanPowerW: number | null
  peakPowerW: number | null
  rpe: number | null
  source: 'manual' | 'import'
  importBatchId: Id | null
  notes: string | null
}

// ---------------------------------------------------------------- jump tests

export type JumpType = 'SJ' | 'CMJ' | 'CMJ_ARMS' | 'DJ'

export interface JumpAttempt {
  /** Jump height from flight time. null = no valid measurement. */
  heightCm: number | null
  /** Ground contact time, drop jump only. */
  contactMs: number | null
  /** Reactive strength index = height (m) / contact time (s), drop jump only. Taken from the report or calculated. */
  rsi: number | null
  heightImpulseCm: number | null
  maxForceN: number | null
  relForcePct: number | null
  /** Marked with a warning in the report. */
  flagged: boolean
}

/** Personal best quoted in an imported report, so it counts although the test day itself is not in the app. */
export interface JumpReportBest {
  metric: JumpMetric
  value: number
  localDate: LocalDate
}

export type JumpMetric = 'height' | 'contact' | 'rsi'

/** One jump type on one test day. */
export interface JumpTest extends AthleteScoped {
  localDate: LocalDate
  type: JumpType
  /** Drop height, drop jump only. */
  boxHeightCm: number | null
  attempts: JumpAttempt[]
  reportBests: JumpReportBest[]
  source: 'manual' | 'pdf'
  notes: string | null
}

// ---------------------------------------------------------------- sprints

/** Planned sprints of a day. */
export interface SprintTarget {
  sets: number
  reps: number
  distanceCm: number
  loadG: number | null
  timeMs: number | null
}

export interface SprintRun {
  /** 1-based. */
  set: number
  distanceCm: number
  timeMs: number
  topSpeedMps: number | null
  /** Resistance of the machine. null = not recorded, 0 = without resistance. */
  loadG: number | null
}

/** Resisted sprints of one training day (1080 Sprint). */
export interface SprintSession extends AthleteScoped, Reflection {
  localDate: LocalDate
  runs: SprintRun[]
  /** Copy of the plan on that day, so later plan changes do not change the comparison. */
  target: SprintTarget | null
  source: 'manual' | 'photo'
  notes: string | null
}

// ---------------------------------------------------------------- daily check

/** One per day, private to the athlete: the server does not give this table to trainers. All scales: 5 = best. */
export interface DailyCheckIn extends AthleteScoped {
  /** Day of waking up. */
  localDate: LocalDate
  sleepMin: number | null
  /** From the watch only. */
  deepMin: number | null
  remMin: number | null
  awakeMin: number | null
  /** "HH:MM" local time, from the watch only. */
  sleepFrom: string | null
  sleepTo: string | null
  sleepSource: 'manual' | 'health' | null
  sleepQuality: Scale5 | null
  /** 5 = very fresh. */
  bodyFeel: Scale5 | null
  /** 5 = no soreness. */
  soreness: Scale5 | null
  mood: Scale5 | null
  /** 5 = completely relaxed. */
  stress: Scale5 | null
  notes: string | null
}

// ---------------------------------------------------------------- notes of the trainer

/**
 * Week note: `weekStart` set, `exerciseId` null. Exercise note: `exerciseId` set, valid for one week
 * (`weekStart`) or for the whole plan (`planId`, `weekStart` null).
 */
export interface CoachNote extends AthleteScoped {
  planId: Id | null
  /** Monday of the week. */
  weekStart: LocalDate | null
  exerciseId: Id | null
  deload: boolean
  /** Suggested load in percent of the usual load. */
  loadPct: number | null
  text: string | null
}

// ---------------------------------------------------------------- Phase 3+ (schema reserved, UI not yet built)

export interface TrainingBlock extends AthleteScoped {
  seasonId: Id
  name: string
  phase: 'general_prep' | 'specific_prep' | 'competition_prep' | 'competition' | 'taper' | 'transition'
  startDate: LocalDate
  endDate: LocalDate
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
