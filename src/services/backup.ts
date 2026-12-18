import { BACKUP_TABLES, SCHEMA_VERSION, getDb, type BackupTable } from '@/database/db'
import {
  BACKUP_FORMAT, athleteSchema, backupSchema, coachNoteSchema, competitionSchema, exerciseSchema, jumpTestSchema, looseRecordSchema, planSchema, seasonSchema, sessionSchema, settingsSchema, checkInSchema, sprintSessionSchema,
  strengthSessionSchema, strengthSetSchema, throwSchema,
  type BackupFile,
} from '@/database/schemas'
import { nowIso } from '@/utils/id'

export const APP_VERSION = '0.7.0'

const STRICT: Partial<Record<BackupTable, { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } } }>> = {
  settings: settingsSchema,
  athletes: athleteSchema,
  seasons: seasonSchema,
  sessions: sessionSchema,
  throws: throwSchema,
  exercises: exerciseSchema,
  plans: planSchema,
  strengthSessions: strengthSessionSchema,
  strengthSets: strengthSetSchema,
  jumpTests: jumpTestSchema,
  sprintSessions: sprintSessionSchema,
  checkIns: checkInSchema,
  competitions: competitionSchema,
  coachNotes: coachNoteSchema,
}

export async function createBackup(): Promise<BackupFile> {
  const db = getDb()
  const tables: Record<string, unknown[]> = {}
  await db.transaction('r', BACKUP_TABLES.map((t) => db.table(t)), async () => {
    for (const t of BACKUP_TABLES) tables[t] = await db.table(t).toArray()
  })
  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, appVersion: APP_VERSION, exportedAt: nowIso(), tables }
}

export interface BackupAnalysis {
  ok: boolean
  errors: string[]
  file: BackupFile | null
  counts: Record<string, number>
  /** Records whose id already exists locally. */
  duplicates: Record<string, number>
  /** Of those, records whose content differs from the local copy. */
  conflicts: Record<string, number>
  exportedAt: string | null
}

/** Parses and validates a backup without touching the database. */
export async function analyzeBackup(text: string): Promise<BackupAnalysis> {
  const empty: BackupAnalysis = { ok: false, errors: [], file: null, counts: {}, duplicates: {}, conflicts: {}, exportedAt: null }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ...empty, errors: ['Die Datei ist kein gültiges JSON.'] }
  }
  const parsed = backupSchema.safeParse(json)
  if (!parsed.success) return { ...empty, errors: ['Die Datei ist kein RINGBUCH-Backup.'] }
  const file = parsed.data
  if (file.schemaVersion > SCHEMA_VERSION) {
    return { ...empty, errors: [`Das Backup stammt aus einer neueren App-Version (Schema ${file.schemaVersion}). Bitte App aktualisieren.`] }
  }
  const errors: string[] = []
  const counts: Record<string, number> = {}
  const duplicates: Record<string, number> = {}
  const conflicts: Record<string, number> = {}
  const db = getDb()
  for (const [name, rows] of Object.entries(file.tables)) {
    if (!(BACKUP_TABLES as readonly string[]).includes(name)) {
      errors.push(`Unbekannte Tabelle „${name}“.`)
      continue
    }
    const schema = STRICT[name as BackupTable] ?? looseRecordSchema
    rows.forEach((row, i) => {
      const r = schema.safeParse(row)
      if (!r.success && errors.length < 20) {
        const issue = r.error?.issues[0]
        errors.push(`${name} Zeile ${i + 1}: ${issue?.path.join('.') ?? ''} ${issue?.message ?? 'ungültig'}`.trim())
      }
    })
    counts[name] = rows.length
    const ids = rows.map((r) => (r as { id: string }).id)
    const local = await db.table(name).bulkGet(ids)
    let dup = 0
    let con = 0
    local.forEach((l, i) => {
      if (l) {
        dup++
        if (JSON.stringify(l) !== JSON.stringify(rows[i])) con++
      }
    })
    duplicates[name] = dup
    conflicts[name] = con
  }
  return { ok: errors.length === 0, errors, file, counts, duplicates, conflicts, exportedAt: file.exportedAt }
}

export type RestoreMode = 'replace' | 'merge'

/**
 * Restores a validated backup in one transaction (all or nothing).
 * - replace: all local data is deleted first.
 * - merge: records with new ids are added; for existing ids the newer `updatedAt` wins.
 */
export async function restoreBackup(file: BackupFile, mode: RestoreMode): Promise<{ written: number }> {
  const db = getDb()
  let written = 0
  await db.transaction('rw', [...BACKUP_TABLES.map((t) => db.table(t)), db.syncState, db.syncMeta], async () => {
    if (mode === 'replace') {
      for (const t of BACKUP_TABLES) await db.table(t).clear()
      // Otherwise records missing in the backup would count as deletions and vanish on the other devices.
      await db.syncState.clear()
      await db.syncMeta.clear()
    }
    for (const t of BACKUP_TABLES) {
      const rows = (file.tables[t] ?? []) as { id: string; updatedAt?: string }[]
      if (rows.length === 0) continue
      if (mode === 'replace') {
        await db.table(t).bulkPut(rows)
        written += rows.length
      } else {
        const local = (await db.table(t).bulkGet(rows.map((r) => r.id))) as ({ updatedAt?: string } | undefined)[]
        const toPut = rows.filter((r, i) => {
          const l = local[i]
          return !l || (r.updatedAt ?? '') > (l.updatedAt ?? '')
        })
        if (toPut.length) await db.table(t).bulkPut(toPut)
        written += toPut.length
      }
    }
  })
  return { written }
}

export function backupFileName(date = new Date()): string {
  return `ringbuch-backup-${date.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`
}

/** Asks the browser to keep IndexedDB data under storage pressure. Not a guarantee. */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export async function isStoragePersisted(): Promise<boolean | null> {
  if (!navigator.storage?.persisted) return null
  return navigator.storage.persisted()
}
