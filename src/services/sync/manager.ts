/** Login, scheduling and status of the device sync. Does nothing until the athlete signs in. */
import Dexie from 'dexie'
import type { GoTrueClient } from '@supabase/auth-js'
import { getDataMode, getDb, PRIVATE_TABLES, wipeLocal } from '@/database/db'
import { SYNC_CONFIGURED, SYNC_KEY, SYNC_URL } from './config'
import { hasTrainingData, resetSyncState, syncOnce, SyncError, type SyncProblem, type SyncTransport } from './engine'

export interface SyncStatus {
  signedIn: boolean
  email: string | null
  busy: boolean
  lastSyncAt: string | null
  /** Last attempt failed, will be retried automatically. */
  error: string | null
  /** Needs a decision by the athlete; automatic sync is paused. */
  problem: SyncProblem | null
  /** This account is the trainer of an athlete. */
  trainer: boolean
  /** Accounts that may see the own data. null = unknown, or the server setup is too old for trainers. */
  trainers: TrainerAccess[] | null
  serverOutdated: boolean
  /** The server does not yet hide private tables from trainers, so they stay on this device. */
  privateHeld: boolean
}

export interface TrainerAccess {
  id: string
  email: string
}

interface Context {
  athlete: string | null
  trainers: TrainerAccess[]
  /** Tables the server hides from trainers. Missing = older server setup. */
  private?: string[]
}

const SESSION_KEY = 'ringbuch.auth'
const LAST_KEY = 'ringbuch.lastSync'
const OFFLINE = 'Keine Verbindung zum Server. Deine Daten sind auf diesem Gerät gespeichert und werden später abgeglichen.'
const CHANGE_DELAY_MS = 3000
const POLL_MS = 60_000

/** Available in the real database only, never for demo data. */
export const syncAvailable = () => SYNC_CONFIGURED && getDataMode() === 'real'

let status: SyncStatus = { signedIn: false, email: null, busy: false, lastSyncAt: null, error: null, problem: null, trainer: false, trainers: null, serverOutdated: false, privateHeld: false }
const listeners = new Set<() => void>()
function set(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch }
  listeners.forEach((l) => l())
}
export const getSyncStatus = () => status
export function subscribeSync(l: () => void): () => void {
  listeners.add(l)
  return () => void listeners.delete(l)
}

let client: Promise<GoTrueClient> | null = null
function auth(): Promise<GoTrueClient> {
  client ??= import('@supabase/auth-js').then(
    ({ AuthClient: Client }) => new Client({ url: `${SYNC_URL}/auth/v1`, headers: { apikey: SYNC_KEY }, storageKey: SESSION_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }),
  )
  return client
}

class HttpError extends Error {
  /** Error text of the database, if any. */
  detail: string
  missing: boolean
  constructor(message: string, detail = '', missing = false) {
    super(message)
    this.detail = detail
    this.missing = missing
  }
}

const NOTICE_KEY = 'ringbuch.notice'
/** One-time message that survives the reload after the local data was removed. */
export function takeNotice(): string | null {
  const n = sessionStorage.getItem(NOTICE_KEY)
  sessionStorage.removeItem(NOTICE_KEY)
  return n
}

async function rpc<T>(fn: string, args: object): Promise<T> {
  const { data } = await (await auth()).getSession()
  if (!data.session) throw new HttpError('Anmeldung abgelaufen. Bitte melde dich neu an.')
  const res = await fetch(`${SYNC_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SYNC_KEY, Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string; code?: string } | null
    if (body?.message === 'epoch changed') throw new SyncError('wiped')
    throw new HttpError(res.status === 401 ? 'Anmeldung abgelaufen. Bitte melde dich neu an.' : `Der Server hat den Abgleich abgelehnt (Fehler ${res.status}).`, body?.message ?? '', body?.code === 'PGRST202')
  }
  return (res.status === 204 ? undefined : await res.json()) as T
}

/** `owner` only for trainers. Without it the calls also work with an older server setup. */
const transport = (owner?: string): SyncTransport => ({
  pull: (after) => rpc('sync_pull', { p_after: after, ...(owner && { p_owner: owner }) }),
  push: (epoch, items) => rpc('sync_push', { p_epoch: epoch, p_items: items, ...(owner && { p_owner: owner }) }),
})

async function loadContext(): Promise<Context | null> {
  try {
    return await rpc<Context>('sync_context', {})
  } catch (e) {
    if (e instanceof HttpError && e.missing) return null
    throw e
  }
}

/** Only one tab syncs at a time. */
const exclusive = <T,>(fn: () => Promise<T>): Promise<T> => (navigator.locks ? navigator.locks.request('ringbuch-sync', fn) as Promise<T> : fn())

let running: Promise<void> | null = null
let again = false

async function run(replaceLocal: boolean): Promise<void> {
  set({ busy: true })
  try {
    const { data } = await (await auth()).getSession()
    if (!data.session) {
      // Offline the session cannot be renewed; only a definite answer of the server signs out.
      if (localStorage.getItem(SESSION_KEY) === null) set({ signedIn: false, email: null })
      else set({ error: OFFLINE })
      return
    }
    const ctx = await loadContext()
    const athlete = ctx?.athlete ?? null
    const db = getDb()
    if (!athlete && (await db.syncMeta.get('sync'))?.role === 'trainer') return await endTrainerAccess('Der Athlet hat deinen Trainerzugang beendet. Die Daten wurden von diesem Gerät entfernt.')
    const wasTrainer = db.trainer
    const hold = PRIVATE_TABLES.filter((t) => !ctx?.private?.includes(t))
    set({ trainer: athlete !== null, trainers: ctx?.trainers ?? null, serverOutdated: ctx === null, privateHeld: !athlete && hold.length > 0 })
    const owner = athlete ?? data.session.user.id
    await exclusive(() => syncOnce(db, transport(athlete ?? undefined), owner, { replaceLocal, trainer: athlete !== null, hold }))
    if (db.trainer !== wasTrainer) listeners.forEach((l) => l())
    const at = new Date().toISOString()
    localStorage.setItem(LAST_KEY, at)
    set({ lastSyncAt: at, error: null, problem: null })
  } catch (e) {
    if (e instanceof SyncError) set({ problem: e.problem, error: null })
    else set({ error: e instanceof HttpError ? e.message : OFFLINE })
  } finally {
    set({ busy: false })
  }
}

/** Syncs now. Calls during a running sync lead to one more run afterwards. */
export function syncNow(): Promise<void> {
  if (!syncAvailable() || !status.signedIn || status.problem) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = run(false).finally(() => {
    running = null
    if (again) {
      again = false
      schedule(0)
    }
  })
  return running
}

let timer: ReturnType<typeof setTimeout> | undefined
function schedule(delay: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void (navigator.onLine && syncNow()), delay)
}

let started = false
export function startSync(): void {
  if (started || !syncAvailable()) return
  started = true
  set({ lastSyncAt: localStorage.getItem(LAST_KEY) })
  const raw = localStorage.getItem(SESSION_KEY)
  if (raw !== null) {
    let email: string | null = null
    try {
      email = (JSON.parse(raw) as { user?: { email?: string } }).user?.email ?? null
    } catch { /* shown without address */ }
    set({ signedIn: true, email })
    schedule(0)
  }
  window.addEventListener('online', () => schedule(0))
  document.addEventListener('visibilitychange', () => schedule(0))
  setInterval(() => {
    if (document.visibilityState === 'visible') schedule(0)
  }, POLL_MS)
  // Every change of training data, also by other tabs. The own bookkeeping tables do not count.
  Dexie.on('storagemutated', (parts) => {
    if (status.signedIn && Object.keys(parts).some((k) => !/\/sync(State|Meta)\//.test(k))) schedule(CHANGE_DELAY_MS)
  })
}

async function stopRunning() {
  clearTimeout(timer)
  again = false
  await running?.catch(() => undefined)
}

/** Removes the copy of the athlete's data from the device of the trainer and signs out. */
async function endTrainerAccess(notice: string | null): Promise<void> {
  clearTimeout(timer)
  again = false
  await wipeLocal(getDb())
  await (await auth()).signOut({ scope: 'local' }).catch(() => undefined)
  localStorage.removeItem(SESSION_KEY)
  localStorage.removeItem(LAST_KEY)
  localStorage.removeItem('ringbuch.season')
  if (notice) sessionStorage.setItem(NOTICE_KEY, notice)
  location.reload()
}

export async function signIn(email: string, password: string): Promise<void> {
  const { data, error } = await (await auth()).signInWithPassword({ email: email.trim(), password })
  if (error) {
    if (error.code === 'invalid_credentials') throw new Error('E-Mail oder Passwort stimmt nicht.')
    if (error.status === 429) throw new Error('Zu viele Versuche. Warte ein paar Minuten.')
    throw new Error(error.status ? `Anmeldung nicht möglich (Fehler ${error.status}).` : 'Keine Verbindung zum Server.')
  }
  set({ signedIn: true, email: data.user.email ?? null, problem: null, error: null })
  await syncNow()
}

/** Ends the sync on this device. Data stays here and in the cloud. */
export async function signOut(): Promise<void> {
  await stopRunning()
  if (getDb().trainer) {
    // send the last notes, then leave nothing of the athlete on this device
    if (!status.problem) await run(false)
    return endTrainerAccess(status.error ? 'Abgemeldet. Deine letzten Änderungen konnten nicht mehr übertragen werden.' : null)
  }
  await (await auth()).signOut({ scope: 'local' }).catch(() => undefined)
  localStorage.removeItem(SESSION_KEY)
  localStorage.removeItem(LAST_KEY)
  set({ signedIn: false, email: null, problem: null, error: null, lastSyncAt: null, trainer: false, trainers: null })
}

/** Discards the data on this device and takes over the cloud copy. */
export async function takeOverCloud(): Promise<void> {
  await stopRunning()
  set({ problem: null })
  await run(true)
}

/** After the cloud copy was deleted elsewhere: upload the data of this device again. */
export async function uploadAgain(): Promise<void> {
  await stopRunning()
  await resetSyncState(getDb())
  set({ problem: null })
  await syncNow()
}

/** Deletes the cloud copy and ends the sync. Data on the devices stays. */
export async function deleteCloudCopy(): Promise<void> {
  await stopRunning()
  await rpc('sync_wipe', {})
  await resetSyncState(getDb())
  await signOut()
}

/** For trainers who set up an athlete profile by mistake: removes the unused profile, the account stays signed in. */
export async function discardEmptyProfile(): Promise<void> {
  await stopRunning()
  await run(false)
  if (status.error) throw new Error(status.error)
  if (status.trainer) return
  if (status.problem || (status.trainers?.length ?? 0) > 0 || (await hasTrainingData(getDb()))) throw new Error('Dieses Konto enthält Trainingsdaten. Es wurde nichts verändert.')
  await rpc('sync_wipe', {})
  await wipeLocal(getDb())
  localStorage.removeItem(LAST_KEY)
  localStorage.removeItem('ringbuch.season')
  location.hash = '#/'
  location.reload()
}

const TRAINER_ERRORS: Record<string, string> = {
  'unknown account': 'Zu dieser E-Mail gibt es noch kein Konto. Lege es zuerst in Supabase unter Authentication → Users an.',
  'own account': 'Das ist deine eigene E-Mail.',
  'has own data': 'Mit diesem Konto wurde ein eigenes Sportlerprofil angelegt. Melde dich damit an und tippe unter Datenverwaltung auf „Als Trainer nutzen“. Danach hier nochmal freischalten.',
}

export async function addTrainer(email: string): Promise<void> {
  try {
    await rpc('sync_add_trainer', { p_email: email })
  } catch (e) {
    throw e instanceof HttpError && TRAINER_ERRORS[e.detail] ? new Error(TRAINER_ERRORS[e.detail]) : e
  }
  await syncNow()
}

export async function removeTrainer(id: string): Promise<void> {
  await rpc('sync_remove_trainer', { p_member: id })
  await syncNow()
}

export async function changePassword(password: string): Promise<void> {
  const { error } = await (await auth()).updateUser({ password })
  if (!error) return
  if (error.code === 'same_password') throw new Error('Das ist schon dein aktuelles Passwort.')
  if (error.code === 'weak_password') throw new Error('Das Passwort ist zu schwach. Nimm ein längeres.')
  throw new Error(error.status ? `Passwort konnte nicht geändert werden (Fehler ${error.status}).` : 'Keine Verbindung zum Server.')
}
