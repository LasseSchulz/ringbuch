import { execSync } from 'node:child_process'
import { afterEach, beforeEach, expect, it } from 'vitest'
import Dexie from 'dexie'
import { getDb, RingbuchDB, setDbForTesting } from '@/database/db'
import { deleteCompetition, saveCoachNote, saveCompetition } from '@/database/coaching'
import { analyzeBackup, createBackup } from '@/services/backup'

let n = 0
beforeEach(() => setDbForTesting(new RingbuchDB(`coach-${++n}`)))
afterEach(async () => { await getDb().delete(); setDbForTesting(null) })

const comp = { athleteId: 'a', name: 'Test', localDate: '2027-01-16', startTime: '14:00', location: 'Halle', environment: 'indoor', importance: 'regular', shotWeightG: 7260, status: 'planned', placement: null, goals: null, notes: null } as const
const noteIn = { athleteId: 'a', planId: 'p', weekStart: '2026-11-16', exerciseId: null, deload: true, loadPct: 80, text: ' leicht ' }

it('competitions: create, change, validate, delete', async () => {
  const c = await saveCompetition(comp)
  const c2 = await saveCompetition({ ...comp, id: c.id, name: 'Neu', placement: 2 })
  expect(c2).toMatchObject({ id: c.id, createdAt: c.createdAt, name: 'Neu', placement: 2 })
  await expect(saveCompetition({ ...comp, name: ' ' })).rejects.toThrow(/Name fehlt/)
  await expect(saveCompetition({ ...comp, localDate: '' })).rejects.toThrow()
  await deleteCompetition(c.id)
  expect(await getDb().competitions.count()).toBe(0)
})
it('notes: trims, needs content and a place', async () => {
  expect((await saveCoachNote(noteIn)).text).toBe('leicht')
  await expect(saveCoachNote({ ...noteIn, deload: false, loadPct: null, text: ' ' })).rejects.toThrow(/leer/)
  await expect(saveCoachNote({ ...noteIn, weekStart: null })).rejects.toThrow(/fehlt/)
  await expect(saveCoachNote({ ...noteIn, loadPct: 500 })).rejects.toThrow(/10–150/)
})
it('both are part of the backup', async () => {
  await saveCompetition(comp)
  await saveCoachNote(noteIn)
  const a = await analyzeBackup(JSON.stringify(await createBackup()))
  expect(a).toMatchObject({ ok: true, counts: { competitions: 1, coachNotes: 1 } })
})
it('migrates schema v4 to v5 without touching data', async () => {
  const name = `mig-${++n}`
  const old = new Dexie(name)
  old.version(4).stores({ seasons: 'id, athleteId, startDate, endDate', plans: 'id, athleteId, startDate, endDate', syncState: 'key', syncMeta: 'id' })
  await old.table('seasons').add({ id: 's', name: 'x' })
  await old.table('syncMeta').add({ id: 'sync', owner: 'o', epoch: 'e', cursor: 5 })
  old.close()
  const db = new RingbuchDB(name)
  await db.open()
  expect(await db.seasons.get('s')).toEqual({ id: 's', name: 'x' })
  expect(await db.syncMeta.get('sync')).toMatchObject({ cursor: 5 })
  expect(await db.coachNotes.count()).toBe(0)
  expect(db.trainer).toBe(false)
  await db.delete()
})
it('server setup upgrades the first published version and keeps the data', async () => {
  // @ts-expect-error plain JS test helper
  const { createBackend, SQL } = await import('../syncBackend.mjs')
  let first: string
  try {
    first = execSync('git show ee4d879:supabase/setup.sql', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return // shallow clone (CI)
  }
  const be = await createBackend(first)
  const uid = crypto.randomUUID()
  await be.addUser(uid, 'a@example.test')
  const epoch = (await be.as(uid, 'select public.sync_pull(0) r'))[0].r.epoch
  await be.as(uid, 'select public.sync_push($1, $2::jsonb)', [epoch, JSON.stringify([{ tbl: 'seasons', id: 's', data: { id: 's' }, deleted: false, ts: 1, schema: 4 }])])
  await be.pg.exec(SQL)
  await be.pg.exec(SQL)
  const r = await be.transport(uid).pull(0)
  expect(r).toMatchObject({ epoch, rows: [{ id: 's' }] })
  // an app version without trainer support keeps working
  expect((await be.as(uid, 'select public.sync_pull(p_after => 0) r'))[0].r.rows).toHaveLength(1)
  await be.pg.close()
}, 60_000)
