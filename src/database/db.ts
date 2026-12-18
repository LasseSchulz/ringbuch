import Dexie, { type EntityTable } from 'dexie'
import type {
  AppSettings, AthleteProfile, Competition, Complaint, DailyCheckIn, Exercise, ImportBatch, ImportMapping, JumpTest,
  MediaReference, PerformanceGoal, PlannedSession, SavedAnalysis, Season, StrengthRepetition, StrengthSet,
  StrengthSession, TestDefinition, TestResult, Throw, TrainingBlock, TrainingPlan, TrainingSession,
} from '@/types/entities'

export const SCHEMA_VERSION = 4

/** Last synced version of a record. `hash` null = deleted. Device-local, never part of a backup. */
export interface SyncState {
  /** "table|id" */
  key: string
  hash: string | null
  ts: number
}

export interface SyncMeta {
  id: 'sync'
  owner: string
  epoch: string
  cursor: number
}

/**
 * IndexedDB schema. Only indexed fields are listed; all other fields are stored as-is.
 * Add new versions with `this.version(n).stores({...}).upgrade(tx => …)` – never edit an old version.
 */
export class RingbuchDB extends Dexie {
  athletes!: EntityTable<AthleteProfile, 'id'>
  seasons!: EntityTable<Season, 'id'>
  sessions!: EntityTable<TrainingSession, 'id'>
  throws!: EntityTable<Throw, 'id'>
  settings!: EntityTable<AppSettings, 'id'>
  plans!: EntityTable<TrainingPlan, 'id'>
  strengthSessions!: EntityTable<StrengthSession, 'id'>
  jumpTests!: EntityTable<JumpTest, 'id'>
  syncState!: EntityTable<SyncState, 'key'>
  syncMeta!: EntityTable<SyncMeta, 'id'>
  // Reserved for later phases (tables exist so no migration is needed to start using them).
  trainingBlocks!: EntityTable<TrainingBlock, 'id'>
  exercises!: EntityTable<Exercise, 'id'>
  strengthSets!: EntityTable<StrengthSet, 'id'>
  strengthReps!: EntityTable<StrengthRepetition, 'id'>
  testDefinitions!: EntityTable<TestDefinition, 'id'>
  testResults!: EntityTable<TestResult, 'id'>
  checkIns!: EntityTable<DailyCheckIn, 'id'>
  complaints!: EntityTable<Complaint, 'id'>
  competitions!: EntityTable<Competition, 'id'>
  media!: EntityTable<MediaReference, 'id'>
  goals!: EntityTable<PerformanceGoal, 'id'>
  plannedSessions!: EntityTable<PlannedSession, 'id'>
  importBatches!: EntityTable<ImportBatch, 'id'>
  importMappings!: EntityTable<ImportMapping, 'id'>
  savedAnalyses!: EntityTable<SavedAnalysis, 'id'>

  constructor(name: string) {
    super(name)
    this.version(1).stores({
      athletes: 'id',
      seasons: 'id, athleteId, startDate, endDate',
      sessions: 'id, athleteId, localDate, status, type, [athleteId+localDate]',
      throws: 'id, athleteId, sessionId, competitionId, localDate, shotWeightG, technique, status, context, [sessionId+attemptNo]',
      settings: 'id',
      trainingBlocks: 'id, athleteId, seasonId, startDate',
      exercises: 'id, athleteId, name',
      strengthSets: 'id, athleteId, exerciseId, sessionId, localDate, importBatchId',
      strengthReps: 'id, athleteId, setId',
      testDefinitions: 'id, athleteId',
      testResults: 'id, athleteId, testId, localDate',
      checkIns: 'id, athleteId, localDate',
      complaints: 'id, athleteId, localDate, checkInId',
      competitions: 'id, athleteId, localDate, status',
      media: 'id, athleteId, sessionId, throwId',
      goals: 'id, athleteId, seasonId',
      plannedSessions: 'id, athleteId, localDate, blockId',
      importBatches: 'id, athleteId, createdAt',
      importMappings: 'id, athleteId, source',
      savedAnalyses: 'id, athleteId',
    })
    // Phase 2: training plans and weight-room sessions. Reserved tables had no UI, so no data migration is needed.
    this.version(2).stores({
      plans: 'id, athleteId, startDate, endDate',
      strengthSessions: 'id, athleteId, localDate, status',
    })
    // 0.3.0: jump tests. New optional fields on sessions, plans and strength sets need no data migration.
    this.version(3).stores({
      jumpTests: 'id, athleteId, localDate, type',
    })
    // 0.4.0: bookkeeping of the optional device sync.
    this.version(4).stores({
      syncState: 'key',
      syncMeta: 'id',
    })
  }
}

/** Tables included in backups, in restore order. */
export const BACKUP_TABLES = [
  'settings', 'athletes', 'seasons', 'sessions', 'throws', 'exercises', 'plans', 'strengthSessions', 'strengthSets', 'jumpTests',
  'trainingBlocks', 'strengthReps', 'testDefinitions', 'testResults',
  'checkIns', 'complaints', 'competitions', 'media', 'goals', 'plannedSessions',
  'importBatches', 'importMappings', 'savedAnalyses',
] as const
export type BackupTable = (typeof BACKUP_TABLES)[number]

export const REAL_DB_NAME = 'ringbuch'
export const DEMO_DB_NAME = 'ringbuch-demo'
const MODE_KEY = 'ringbuch.mode'

export type DataMode = 'real' | 'demo'

export function getDataMode(): DataMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'demo' ? 'demo' : 'real'
  } catch {
    return 'real'
  }
}

export function setDataMode(mode: DataMode): void {
  localStorage.setItem(MODE_KEY, mode)
}

let instance: RingbuchDB | null = null

/** The active database. Demo data lives in a separate IndexedDB database and never mixes with real data. */
export function getDb(): RingbuchDB {
  if (!instance) instance = new RingbuchDB(getDataMode() === 'demo' ? DEMO_DB_NAME : REAL_DB_NAME)
  return instance
}

/** For tests: use a specific database instance. */
export function setDbForTesting(db: RingbuchDB | null): void {
  instance = db
}
