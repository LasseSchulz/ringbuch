import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { RingbuchDB, setDbForTesting, SCHEMA_VERSION } from '@/database/db'
import { createAthlete, getSettings, saveSeason, startOver, updateSettings } from '@/database/repositories'
import { createBackup, restoreBackup, analyzeBackup } from '@/services/backup'
import { deletePlan, emptyPlanDays, savePlan } from '@/database/strength'
import { canonical, syncOnce, type SyncTransport } from '@/services/sync/engine'
// @ts-expect-error plain JS test helper
import { createBackend } from '../syncBackend.mjs'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let be: any
beforeAll(async () => { be = await createBackend() }, 60_000)
afterAll(() => be.pg.close())

let n = 0
let phone: RingbuchDB, mac: RingbuchDB, uid: string, t: SyncTransport
const open: RingbuchDB[] = []
const device = async () => {
  const db = new RingbuchDB(`sync-${++n}`)
  await db.open()
  open.push(db)
  return db
}
beforeEach(async () => {
  uid = crypto.randomUUID()
  await be.addUser(uid)
  t = be.transport(uid)
  phone = await device()
  mac = await device()
})
afterEach(async () => {
  setDbForTesting(null)
  for (const d of open.splice(0)) await d.delete()
})

async function setupPhone(db = phone) {
  setDbForTesting(db)
  const a = await createAthlete({ name: 'Test' })
  await updateSettings({ athleteId: a.id, onboardingDone: true })
  const s = await saveSeason({ athleteId: a.id, name: 'S1', startDate: '2026-10-01', endDate: '2027-09-30', peakDate: null })
  return { a, s }
}
const sync = (db: RingbuchDB, opts = {}) => syncOnce(db, t, uid, opts)
const rename = (db: RingbuchDB, id: string, name: string, at: number) => db.seasons.update(id, { name, updatedAt: new Date(at).toISOString() })
const name = async (db: RingbuchDB, id: string) => (await db.seasons.get(id))?.name

describe('device sync against the real SQL', () => {
  it('brings everything to a new device and is quiet afterwards', async () => {
    const { a, s } = await setupPhone()
    setDbForTesting(mac)
    await getSettings()
    expect(await sync(mac)).toMatchObject({ received: 0, sent: 0, empty: true })
    expect((await sync(phone)).sent).toBe(3)
    expect((await sync(mac)).received).toBe(3)
    expect(await mac.seasons.get(s.id)).toEqual(s)
    expect(await mac.settings.get('app')).toMatchObject({ athleteId: a.id, onboardingDone: true })
    for (const d of [phone, mac, phone]) expect(await sync(d)).toMatchObject({ received: 0, sent: 0 })
  })

  it('keeps theme and backup date per device', async () => {
    await setupPhone()
    await updateSettings({ theme: 'light', lastBackupAt: '2026-12-01T00:00:00.000Z' })
    await sync(phone)
    setDbForTesting(mac)
    await getSettings()
    await sync(mac)
    expect(await mac.settings.get('app')).toMatchObject({ theme: 'dark', lastBackupAt: null })
    await updateSettings({ theme: 'system' })
    expect((await sync(mac)).sent).toBe(0)
  })

  it('merges changes of different records, later change of the same record wins', async () => {
    const { a, s } = await setupPhone()
    const s2 = await saveSeason({ athleteId: a.id, name: 'S2', startDate: '2027-10-01', endDate: '2028-09-30', peakDate: null })
    await sync(phone)
    await sync(mac)
    const now = Date.now()
    await rename(phone, s.id, 'alt', now + 1000)
    await rename(mac, s.id, 'neu', now + 2000)
    await rename(phone, s2.id, 'nur iPhone', now + 1000)
    const opts = { now: () => now + 5000 }
    for (const d of [mac, phone, mac, phone]) await sync(d, opts)
    for (const d of [phone, mac]) {
      expect(await name(d, s.id)).toBe('neu')
      expect(await name(d, s2.id)).toBe('nur iPhone')
    }
  })

  it('the later change also wins when its device syncs last', async () => {
    const { s } = await setupPhone()
    await sync(phone)
    await sync(mac)
    const now = Date.now()
    await rename(phone, s.id, 'alt', now + 1000)
    await rename(mac, s.id, 'neu', now + 2000)
    const opts = { now: () => now + 5000 }
    for (const d of [phone, mac, phone]) await sync(d, opts)
    expect([await name(phone, s.id), await name(mac, s.id)]).toEqual(['neu', 'neu'])
  })

  it('a device clock in the past does not block changes', async () => {
    const { s } = await setupPhone()
    await sync(phone)
    await sync(mac)
    await rename(mac, s.id, 'falsche Uhr', 1000)
    await sync(mac, { now: () => 1000 })
    await sync(phone)
    expect(await name(phone, s.id)).toBe('falsche Uhr')
  })

  it('transfers deletions and undo', async () => {
    const { s } = await setupPhone()
    await sync(phone)
    await sync(mac)
    await phone.seasons.delete(s.id)
    await sync(phone)
    await sync(mac)
    expect(await mac.seasons.count()).toBe(0)
    await phone.seasons.put(s)
    await sync(phone)
    await sync(mac)
    expect(await mac.seasons.get(s.id)).toEqual(s)
  })

  it('a lost connection loses nothing', async () => {
    await setupPhone()
    const broken: SyncTransport = { pull: t.pull, push: async (e, i) => { await t.push(e, i); throw new Error('offline') } }
    await expect(syncOnce(phone, broken, uid)).rejects.toThrow('offline')
    await sync(phone)
    await sync(mac)
    expect(await mac.seasons.count()).toBe(1)
    expect(await sync(phone)).toMatchObject({ received: 0, sent: 0 })
  })

  it('changes made during the transfer are sent next time', async () => {
    const { s } = await setupPhone()
    const slow: SyncTransport = { pull: t.pull, push: async (e, i) => { await rename(phone, s.id, 'währenddessen', Date.now() + 10); return t.push(e, i) } }
    await syncOnce(phone, slow, uid)
    expect((await sync(phone)).sent).toBe(1)
    await sync(mac)
    expect(await name(mac, s.id)).toBe('währenddessen')
  })

  it('handles more records than one page', async () => {
    const { a } = await setupPhone()
    const now = new Date().toISOString()
    await phone.throws.bulkAdd(Array.from({ length: 2500 }, (_, i) => ({ id: `t${i}`, athleteId: a.id, createdAt: now, updatedAt: now }) as never))
    await sync(phone)
    await sync(mac)
    expect(await mac.throws.count()).toBe(2500)
  }, 60_000)

  it('never mixes two profiles, replaces only on request', async () => {
    const { a } = await setupPhone()
    await sync(phone)
    const other = await setupPhone(mac)
    await expect(sync(mac)).rejects.toMatchObject({ problem: 'other-profile' })
    expect(await mac.athletes.get(other.a.id)).toBeDefined()
    await sync(mac, { replaceLocal: true })
    expect((await mac.athletes.toArray()).map((x) => x.id)).toEqual([a.id])
    expect(await sync(phone)).toMatchObject({ received: 0, sent: 0 })
  })

  it('does not replace local data with an empty cloud', async () => {
    await setupPhone()
    await expect(sync(phone, { replaceLocal: true })).rejects.toThrow(/keine Daten/)
    expect(await phone.seasons.count()).toBe(1)
  })

  it('stops after the cloud copy was deleted and keeps local data', async () => {
    await setupPhone()
    await sync(phone)
    await sync(mac)
    await be.as(uid, 'select public.sync_wipe()')
    expect(await be.as(uid, 'select * from public.sync_records')).toHaveLength(0)
    await expect(sync(mac)).rejects.toMatchObject({ problem: 'wiped' })
    expect(await mac.seasons.count()).toBe(1)
  })

  it('refuses data of a newer app version without changing anything', async () => {
    await setupPhone()
    await sync(phone)
    const newer: SyncTransport = { ...t, pull: async (x) => { const r = await t.pull(x); return { ...r, rows: r.rows.map((y) => ({ ...y, schema: SCHEMA_VERSION + 1 })) } } }
    await expect(syncOnce(mac, newer, uid)).rejects.toMatchObject({ problem: 'app-outdated' })
    expect(await mac.seasons.count()).toBe(0)
  })

  it('restoring an old backup does not delete newer data elsewhere', async () => {
    const { a } = await setupPhone()
    const file = (await analyzeBackup(JSON.stringify(await createBackup()))).file!
    await saveSeason({ athleteId: a.id, name: 'später', startDate: '2027-10-01', endDate: '2028-09-30', peakDate: null })
    await sync(phone)
    await sync(mac)
    await restoreBackup(file, 'replace')
    expect(await phone.seasons.count()).toBe(1)
    await sync(phone)
    await sync(mac)
    expect([await phone.seasons.count(), await mac.seasons.count()]).toEqual([2, 2])
  })
})

describe('access rules of the server', () => {
  it('other accounts see and change nothing', async () => {
    await setupPhone()
    await sync(phone)
    const spy = crypto.randomUUID()
    await be.addUser(spy)
    expect((await be.transport(spy).pull(0)).rows).toEqual([])
    expect(await be.as(spy, 'select * from public.sync_records')).toEqual([])
    expect(await be.as(spy, 'select * from public.sync_accounts where owner = $1', [uid])).toEqual([])
    expect(await be.as(spy, 'update public.sync_records set ts = 1 returning id')).toEqual([])
    expect(await be.as(spy, 'delete from public.sync_records returning id')).toEqual([])
    await expect(be.as(spy, `insert into public.sync_records values ($1, 'throws', 'x', '{}', false, 1, 1, 1)`, [uid])).rejects.toThrow(/row-level security/)
    await be.as(spy, 'select public.sync_wipe()')
    expect((await t.pull(0)).rows).toHaveLength(3)
  })
  it('nothing works without login', async () => {
    for (const q of ['select * from public.sync_records', 'select * from public.sync_accounts', 'select public.sync_pull(0)', 'select public.sync_wipe()', `select public.sync_push(gen_random_uuid(), '[]')`]) {
      await expect(be.as(null, q)).rejects.toThrow(/permission denied/)
    }
  })
  it('a newer version is not overwritten by an older one', async () => {
    const { epoch } = await t.pull(0)
    const item = { tbl: 'seasons', id: 'a', data: { v: 2 }, deleted: false, ts: 20, schema: 4 }
    expect(await t.push(epoch, [item])).toEqual(['seasons|a'])
    expect(await t.push(epoch, [{ ...item, data: { v: 1 }, ts: 10 }])).toEqual([])
    expect((await t.pull(0)).rows[0].data).toEqual({ v: 2 })
  })
})

describe('trainer access', () => {
  const plan = (athleteId: string) => savePlan({ athleteId, name: 'Vom Trainer', startDate: '2026-10-12', endDate: '2026-11-22', notes: null, days: emptyPlanDays() })
  async function linked() {
    const { a, s } = await setupPhone()
    await sync(phone)
    const trainer = crypto.randomUUID()
    await be.addUser(trainer, `t-${trainer}@example.test`)
    await be.as(uid, 'select public.sync_add_trainer($1)', [`T-${trainer}@example.test `])
    const tt: SyncTransport = be.transport(trainer, uid)
    const syncT = (opts = {}) => syncOnce(mac, tt, uid, { trainer: true, ...opts })
    return { a, s, trainer, tt, syncT }
  }

  it('trainer sees everything, sends plans, techniques and weights only', async () => {
    const { a, s, syncT } = await linked()
    await syncT()
    expect(await mac.seasons.get(s.id)).toEqual(s)
    setDbForTesting(mac)
    const p = await plan(a.id)
    const cur = await getSettings()
    await updateSettings({ theme: 'light', timeZone: 'Asia/Tokyo', shotWeightsG: [...cur.shotWeightsG, 9999] })
    expect((await syncT()).sent).toBe(2)
    await sync(phone)
    expect(await phone.plans.get(p.id)).toEqual(p)
    expect(await phone.settings.get('app')).toMatchObject({ theme: 'dark', timeZone: 'Europe/Berlin', shotWeightsG: [...cur.shotWeightsG, 9999] })
    await deletePlan(p.id)
    await syncT()
    await sync(phone)
    expect(await phone.plans.count()).toBe(0)
  })

  it('training data is read-only on the device of the trainer', async () => {
    const { a, s, syncT } = await linked()
    await syncT()
    await expect(mac.seasons.update(s.id, { name: 'x' })).rejects.toThrow(/nur ansehen/)
    await expect(mac.seasons.delete(s.id)).rejects.toThrow(/nur ansehen/)
    setDbForTesting(mac)
    await expect(saveSeason({ athleteId: a.id, name: 'x', startDate: '2027-10-01', endDate: '2028-09-30', peakDate: null })).rejects.toThrow(/nur ansehen/)
    // also after a restart
    mac.close()
    const again = new RingbuchDB(mac.name)
    open.push(again)
    await expect(again.seasons.delete(s.id)).rejects.toThrow(/nur ansehen/)
    // changes of the athlete still arrive
    await rename(phone, s.id, 'neu', Date.now() + 50)
    await new Promise((r) => setTimeout(r, 60))
    await sync(phone)
    await syncOnce(again, be.transport((await be.as(uid, 'select member from public.sync_members'))[0].member, uid), uid, { trainer: true })
    expect(await name(again, s.id)).toBe('neu')
  })

  it('sleep and daily check reach the own devices but never the trainer', async () => {
    const { syncT, trainer, tt, a } = await linked()
    await phone.table('checkIns').add({ id: 'check-2026-12-18', athleteId: a.id, localDate: '2026-12-18', sleepMin: 400, updatedAt: '2026-12-18T06:00:00Z' })
    // an older server setup would show them: keep them here
    const hold = ['checkIns', 'complaints']
    expect((await sync(phone, { hold })).sent).toBe(0)
    expect(await phone.checkIns.count()).toBe(1)
    expect((await be.as(uid, 'select public.sync_context() c'))[0].c.private).toEqual(hold)
    expect((await sync(phone)).sent).toBe(1)
    expect((await t.pull(0)).rows.some((r) => r.tbl === 'checkIns')).toBe(true)
    expect((await tt.pull(0)).rows.some((r) => r.tbl === 'checkIns')).toBe(false)
    expect(await be.as(trainer, `select id from public.sync_records where tbl = 'checkIns'`)).toEqual([])
    await syncT()
    expect(await mac.checkIns.count()).toBe(0)
  })

  it('starting over empties the trainer device too and keeps profile, seasons and access', async () => {
    const { syncT, trainer } = await linked()
    const season = (await phone.seasons.toArray())[0]
    await phone.table('throws').add({ id: 'x', updatedAt: '2026-12-01T00:00:00Z' })
    await phone.table('plans').add({ id: 'p', updatedAt: '2026-12-01T00:00:00Z' })
    await sync(phone)
    await syncT()
    expect([await mac.throws.count(), await mac.plans.count()]).toEqual([1, 1])
    setDbForTesting(phone)
    await startOver()
    await sync(phone)
    await syncT()
    for (const d of [phone, mac]) {
      expect([await d.throws.count(), await d.plans.count()]).toEqual([0, 0])
      expect(await d.seasons.get(season.id)).toBeDefined()
      expect((await d.settings.get('app'))?.onboardingDone).toBe(true)
    }
    expect((await be.as(trainer, 'select public.sync_context() c'))[0].c.athlete).toBe(uid)
    expect((await t.pull(0)).rows.filter((r) => ['throws', 'plans'].includes(r.tbl)).every((r) => r.deleted && r.data === null)).toBe(true)
  })

  it('the server refuses everything else from a trainer', async () => {
    const { tt, trainer } = await linked()
    const { epoch } = await tt.pull(0)
    const item = { tbl: 'throws', id: 'a', data: {}, deleted: false, ts: Date.now() + 1e6, schema: 5 }
    await expect(tt.push(epoch, [item])).rejects.toThrow(/not allowed/)
    await expect(tt.push(epoch, [{ ...item, tbl: 'sessions', data: null, deleted: true }])).rejects.toThrow(/not allowed/)
    await expect(tt.push(epoch, [{ ...item, tbl: 'settings', id: 'app', data: null, deleted: true }])).rejects.toThrow(/not allowed/)
    expect(await be.as(trainer, 'update public.sync_records set ts = 1 returning id')).toEqual([])
    expect(await be.as(trainer, 'delete from public.sync_records returning id')).toEqual([])
    await expect(be.as(trainer, `insert into public.sync_records values ($1, 'throws', 'x', '{}', false, 1, 1, 1)`, [uid])).rejects.toThrow(/row-level security/)
    await be.as(trainer, 'select public.sync_wipe()')
    expect((await t.pull(0)).rows).toHaveLength(3)
    await expect(be.as(trainer, 'select public.sync_add_trainer($1)', ['x@example.test'])).rejects.toThrow(/trainers cannot/)
    await expect(be.as(trainer, 'insert into public.sync_members (owner, member, email) values ($1, $2, $3)', [trainer, uid, 'x'])).rejects.toThrow(/permission denied/)
  })

  it('access ends when the athlete removes the trainer', async () => {
    const { trainer, tt, syncT } = await linked()
    await syncT()
    expect((await be.as(trainer, 'select public.sync_context() c'))[0].c.athlete).toBe(uid)
    expect((await be.as(uid, 'select public.sync_context() c'))[0].c.trainers).toHaveLength(1)
    await be.as(uid, 'select public.sync_remove_trainer($1)', [trainer])
    expect((await be.as(trainer, 'select public.sync_context() c'))[0].c.athlete).toBeNull()
    await expect(tt.pull(0)).rejects.toThrow(/no access/)
    await expect(tt.push(crypto.randomUUID(), [])).rejects.toThrow(/no access/)
    expect(await be.as(trainer, 'select * from public.sync_records')).toEqual([])
  })

  it('only existing accounts without own data can become trainers', async () => {
    await setupPhone()
    await sync(phone)
    const other = crypto.randomUUID()
    await be.addUser(other, 'other@example.test')
    await expect(be.as(other, 'select public.sync_add_trainer($1)', ['nobody@example.test'])).rejects.toThrow(/unknown account/)
    await be.pg.query('update auth.users set email = $1 where id = $2', [`a-${uid}@example.test`, uid])
    await expect(be.as(other, 'select public.sync_add_trainer($1)', [`a-${uid}@example.test`])).rejects.toThrow(/has own data/)
    await expect(be.as(uid, 'select public.sync_add_trainer($1)', [`a-${uid}@example.test`])).rejects.toThrow(/own account/)
    await expect(be.as(null, 'select public.sync_context()')).rejects.toThrow(/permission denied/)
    await expect(be.as(null, 'select public.sync_add_trainer($1)', ['x'])).rejects.toThrow(/permission denied/)
  })

  it('own data on a device never becomes a trainer copy without asking', async () => {
    const { syncT, a } = await linked()
    await sync(mac)
    await mac.table('throws').add({ id: 'own', updatedAt: '2026-12-01T00:00:00Z' })
    await expect(syncT()).rejects.toMatchObject({ problem: 'other-profile' })
    expect(await mac.throws.get('own')).toBeDefined()
    await syncT({ replaceLocal: true })
    expect(await mac.athletes.get(a.id)).toBeDefined()
    expect(mac.trainer).toBe(true)
    await expect(sync(mac)).rejects.toMatchObject({ problem: 'other-profile' })
  })

  it('an unused profile set up by mistake gives way to the data of the athlete', async () => {
    const { syncT, a } = await linked()
    const wrong = await setupPhone(mac)
    await syncT()
    expect(await mac.athletes.toCollection().primaryKeys()).toEqual([a.id])
    expect(await mac.athletes.get(wrong.a.id)).toBeUndefined()
    expect(mac.trainer).toBe(true)
  })
})

it('canonical ignores key order and undefined', () => {
  expect(canonical({ b: 1, a: [{ y: null, x: 2 }], c: undefined })).toBe(canonical({ a: [{ x: 2, y: null }], b: 1 }))
})
