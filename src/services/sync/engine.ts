/**
 * Device sync. Local-first: the app only ever reads and writes IndexedDB, this module compares the
 * local data with the state of the last sync and exchanges the differences.
 *
 * - Changes and deletions are found by comparison with `syncState` (hash per record), so no write path
 *   has to know about the sync.
 * - Conflict (same record changed on two devices): the later change wins, per record.
 * - Pulled data is applied in one transaction. A lost connection never leaves half a state.
 */
import type { Table } from 'dexie'
import { BACKUP_TABLES, SCHEMA_VERSION, TRAINER_TABLES, allowSyncWrites, type RingbuchDB, type SyncState } from '@/database/db'

export interface RemoteRow {
  tbl: string
  id: string
  data: Record<string, unknown> | null
  deleted: boolean
  ts: number
  schema: number
  seq: number
}

export type PushItem = Omit<RemoteRow, 'seq'>

export interface SyncTransport {
  pull(after: number): Promise<{ epoch: string; rows: RemoteRow[] }>
  /** Returns accepted keys ("table|id"). */
  push(epoch: string, items: PushItem[]): Promise<string[]>
}

export type SyncProblem =
  /** This device holds data of another profile; nothing was changed. */
  | 'other-profile'
  /** The cloud copy was deleted from another device. */
  | 'wiped'
  /** The cloud holds data of a newer app version. */
  | 'app-outdated'

export class SyncError extends Error {
  problem: SyncProblem
  constructor(problem: SyncProblem) {
    super(problem)
    this.problem = problem
  }
}

const PAGE = 1000
const CHUNK = 300
type Row = { id: string; updatedAt?: string } & Record<string, unknown>

/** Settings that belong to the device, not to the athlete. */
const DEVICE_SETTINGS = ['lastBackupAt', 'theme'] as const

function outgoing(tbl: string, row: Row): Record<string, unknown> {
  if (tbl !== 'settings') return row
  const r: Record<string, unknown> = { ...row }
  for (const k of DEVICE_SETTINGS) delete r[k]
  return r
}

/** JSON with sorted keys; the server does not keep the key order. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => canonical(x === undefined ? null : x)).join(',')}]`
  if (v && typeof v === 'object') {
    return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(',')}}`
  }
  return JSON.stringify(v) ?? 'null'
}

/** 53-bit string hash (cyrb53); only used to detect changes, not for security. */
export function hash(s: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

// `updatedAt` of the settings also changes with device settings and is no change by itself.
const hashOf = (tbl: string, row: Row) => hash(canonical(tbl === 'settings' ? { ...outgoing(tbl, row), updatedAt: null } : outgoing(tbl, row)))
const keyOf = (tbl: string, id: string) => `${tbl}|${id}`
const tables = (db: RingbuchDB): Table[] => [...BACKUP_TABLES.map((t) => db.table(t)), db.syncState, db.syncMeta]

/** A change is always later than the version it is based on, even if a device clock is wrong. */
function changeTs(row: Row | undefined, state: SyncState | undefined, now: number): number {
  const at = row ? Date.parse(row.updatedAt ?? '') : now
  return Math.max(Math.min(Number.isFinite(at) ? at : now, now), (state?.ts ?? 0) + 1)
}

/** Forgets what was synced. The next sync compares everything again; nothing is deleted anywhere. */
export async function resetSyncState(db: RingbuchDB): Promise<void> {
  await db.transaction('rw', db.syncState, db.syncMeta, async () => {
    await db.syncState.clear()
    await db.syncMeta.clear()
  })
}

async function pullAll(t: SyncTransport, after: number) {
  const rows: RemoteRow[] = []
  let epoch = ''
  for (let cursor = after; ; ) {
    const page = await t.pull(cursor)
    if (epoch && page.epoch !== epoch) throw new SyncError('wiped')
    epoch = page.epoch
    rows.push(...page.rows)
    if (page.rows.length < PAGE) return { epoch, rows, cursor: page.rows.at(-1)?.seq ?? cursor }
    cursor = page.rows[page.rows.length - 1].seq
  }
}

const TRAINING_TABLES = ['sessions', 'throws', 'strengthSessions', 'strengthSets', 'jumpTests', 'sprintSessions', 'checkIns', 'plans', 'competitions', 'coachNotes'] as const
/** False for a profile that was only set up and never used. */
export async function hasTrainingData(db: RingbuchDB): Promise<boolean> {
  for (const t of TRAINING_TABLES) if ((await db.table(t).count()) > 0) return true
  return false
}

export interface SyncResult {
  received: number
  sent: number
  /** Neither this device nor the cloud has a profile yet. */
  empty: boolean
}

/**
 * One complete sync. `owner` is the account id; another account than last time starts from scratch.
 * `trainer`: the data belongs to an athlete, only TRAINER_TABLES are sent.
 * `hold`: tables that stay on this device for now and are sent later.
 * `replaceLocal`: discard the data of this device and take over the cloud data (only after confirmation).
 */
export async function syncOnce(db: RingbuchDB, transport: SyncTransport, owner: string, opts: { replaceLocal?: boolean; trainer?: boolean; hold?: readonly string[]; now?: () => number } = {}): Promise<SyncResult> {
  const now = opts.now ?? Date.now
  const trainer = opts.trainer ?? false
  const held = (tbl: string) => (trainer && !TRAINER_TABLES.includes(tbl)) || (opts.hold?.includes(tbl) ?? false)
  let meta = await db.syncMeta.get('sync')
  if (meta && meta.owner !== owner) {
    await resetSyncState(db)
    meta = undefined
  }
  // Own data on this device must never silently turn into the read-only copy of a trainer, or the other way round.
  let replaceLocal = opts.replaceLocal ?? false
  const roleChanged = !replaceLocal && (meta ? (meta.role === 'trainer') !== trainer : trainer)
  if (roleChanged && (await db.settings.get('app'))?.athleteId) {
    // A trainer who set up an unused athlete profile by mistake loses nothing.
    if (!trainer || (await hasTrainingData(db))) throw new SyncError('other-profile')
    replaceLocal = true
  }
  const remote = await pullAll(transport, replaceLocal ? 0 : meta?.cursor ?? 0)
  if (meta && meta.epoch !== remote.epoch) throw new SyncError('wiped')
  if (remote.rows.some((r) => r.schema > SCHEMA_VERSION)) throw new SyncError('app-outdated')

  let received = 0
  const pending = await db.transaction('rw', tables(db), async (tx) => {
    allowSyncWrites(tx)
    const remoteSettings = remote.rows.find((r) => r.tbl === 'settings')?.data as { athleteId?: string | null } | undefined
    const localSettings = await db.settings.get('app')
    if (replaceLocal) {
      if (!remoteSettings?.athleteId) throw new Error('In der Cloud sind noch keine Daten.')
      for (const t of BACKUP_TABLES) await db.table(t).clear()
      await db.syncState.clear()
    } else if (!meta && remoteSettings?.athleteId && localSettings?.athleteId && remoteSettings.athleteId !== localSettings.athleteId) {
      throw new SyncError('other-profile')
    }

    const states = new Map((await db.syncState.toArray()).map((s) => [s.key, s]))
    const local = new Map<string, { tbl: string; row: Row }>()
    for (const tbl of BACKUP_TABLES) for (const row of (await db.table(tbl).toArray()) as Row[]) local.set(keyOf(tbl, row.id), { tbl, row })

    const newStates: SyncState[] = []
    for (const r of remote.rows) {
      if (!(BACKUP_TABLES as readonly string[]).includes(r.tbl)) continue
      const key = keyOf(r.tbl, r.id)
      const state = states.get(key)
      if (state && r.ts <= state.ts) continue // echo of an own change
      const l = local.get(key)
      const localHash = l ? hashOf(r.tbl, l.row) : null
      const remoteHash = r.deleted ? null : hashOf(r.tbl, r.data as Row)
      if (localHash !== remoteHash) {
        const changedHere = state ? state.hash !== localHash : l !== undefined
        // Settings of a device that was never synced are only defaults or an older copy.
        const untouchedSettings = r.tbl === 'settings' && !state
        if (changedHere && !untouchedSettings && changeTs(l?.row, state, now()) >= r.ts) {
          // Local change is later and will be pushed. Remember the remote time so the push is accepted.
          states.set(key, { key, hash: state?.hash ?? null, ts: r.ts })
          newStates.push(states.get(key)!)
          continue
        }
        if (r.deleted) {
          await db.table(r.tbl).delete(r.id)
          local.delete(key)
        } else {
          const row = { ...(r.data as Row) }
          if (r.tbl === 'settings') {
            row.lastBackupAt = localSettings?.lastBackupAt ?? null
            row.theme = localSettings?.theme ?? 'dark'
          }
          await db.table(r.tbl).put(row)
          local.set(key, { tbl: r.tbl, row })
        }
        received++
      }
      states.set(key, { key, hash: remoteHash, ts: r.ts })
      newStates.push(states.get(key)!)
    }
    if (newStates.length) await db.syncState.bulkPut(newStates)
    if (!meta || meta.cursor !== remote.cursor || replaceLocal) await db.syncMeta.put({ id: 'sync', owner, epoch: remote.epoch, cursor: remote.cursor, ...(trainer && { role: 'trainer' as const }) })

    // what is different from the last synced version now has to be sent
    const out: { item: PushItem; hash: string | null }[] = []
    for (const [key, { tbl, row }] of local) {
      if (held(tbl)) continue
      if (tbl === 'settings' && !row.onboardingDone) continue
      const s = states.get(key)
      const h = hashOf(tbl, row)
      if (s?.hash !== h) out.push({ hash: h, item: { tbl, id: row.id, data: outgoing(tbl, row), deleted: false, ts: changeTs(row, s, now()), schema: SCHEMA_VERSION } })
    }
    for (const [key, s] of states) {
      if (s.hash === null || local.has(key) || key.startsWith('settings|')) continue
      const i = key.indexOf('|')
      if (held(key.slice(0, i))) continue
      out.push({ hash: null, item: { tbl: key.slice(0, i), id: key.slice(i + 1), data: null, deleted: true, ts: changeTs(undefined, s, now()), schema: SCHEMA_VERSION } })
    }
    return out
  })

  db.trainer = trainer

  let sent = 0
  for (let i = 0; i < pending.length; i += CHUNK) {
    const chunk = pending.slice(i, i + CHUNK)
    const ok = new Set(await transport.push(remote.epoch, chunk.map((p) => p.item)))
    // Only what the server accepted counts as synced. Anything else is compared again next time.
    const done = chunk.filter((p) => ok.has(keyOf(p.item.tbl, p.item.id)))
    await db.syncState.bulkPut(done.map((p) => ({ key: keyOf(p.item.tbl, p.item.id), hash: p.hash, ts: p.item.ts })))
    sent += done.length
  }
  const settings = await db.settings.get('app')
  return { received, sent, empty: !settings?.athleteId }
}
