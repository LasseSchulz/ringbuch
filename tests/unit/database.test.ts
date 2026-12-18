import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RingbuchDB, SCHEMA_VERSION, setDbForTesting, getDb } from '@/database/db'
import {
  DuplicateThrowError, addThrow, completeSession, createAthlete, deleteSession, getActiveSession, startSession, undoLastThrow,
  updateSession, updateThrow, updateSettings, getSettings,
} from '@/database/repositories'
import { analyzeBackup, createBackup, restoreBackup } from '@/services/backup'

let counter = 0
beforeEach(async () => {
  setDbForTesting(new RingbuchDB(`test-${++counter}`))
  await getDb().open()
})
afterEach(async () => {
  await getDb().delete()
  setDbForTesting(null)
})

async function setup() {
  const a = await createAthlete({ name: 'Test' })
  await updateSettings({ athleteId: a.id, onboardingDone: true })
  const s = await startSession({ athleteId: a.id, type: 'distance', environment: 'outdoor', shotWeightG: 7260, technique: 'rotation', timeZone: 'Europe/Berlin', at: new Date('2026-12-17T15:00:00Z') })
  return { a, s }
}

const t0 = new Date('2026-12-17T15:10:00Z').getTime()
const at = (sec: number) => new Date(t0 + sec * 1000)

describe('throws', () => {
  it('numbers attempts and saves valid/foul', async () => {
    const { s } = await setup()
    await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1842, shotWeightG: 7260, technique: 'rotation', at: at(0) })
    const f = await addThrow({ sessionId: s.id, status: 'foul', distanceCm: null, shotWeightG: 7260, technique: 'rotation', foulReason: 'Übergetreten', at: at(30) })
    expect(f.attemptNo).toBe(2)
    expect(f.foulReason).toBe('Übergetreten')
    expect(await getDb().throws.count()).toBe(2)
  })
  it('rejects an accidental double save', async () => {
    const { s } = await setup()
    await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1842, shotWeightG: 7260, technique: 'rotation', at: at(0) })
    await expect(addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1842, shotWeightG: 7260, technique: 'rotation', at: at(0.5) })).rejects.toBeInstanceOf(DuplicateThrowError)
    // same distance later is a legitimate new throw
    await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1842, shotWeightG: 7260, technique: 'rotation', at: at(40) })
    expect(await getDb().throws.count()).toBe(2)
  })
  it('valid throw may be counted without a distance, but a skipped one never has one', async () => {
    const { s } = await setup()
    const t = await addThrow({ sessionId: s.id, status: 'valid', distanceCm: null, shotWeightG: 7260, technique: 'rotation' })
    expect(t.distanceCm).toBeNull()
    const k = await addThrow({ sessionId: s.id, status: 'skipped', distanceCm: 1700, shotWeightG: 7260, technique: 'rotation' }).catch(() => null)
    expect(k?.distanceCm ?? null).toBeNull()
  })
  it('undo removes the last attempt; edit keeps invariants', async () => {
    const { s } = await setup()
    const t1 = await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1700, shotWeightG: 7260, technique: 'rotation', at: at(0) })
    await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1750, shotWeightG: 7260, technique: 'rotation', at: at(30) })
    const undone = await undoLastThrow(s.id)
    expect(undone?.distanceCm).toBe(1750)
    const e = await updateThrow(t1.id, { status: 'skipped' })
    expect(e.distanceCm).toBeNull()
  })
  it('remembers last weight/technique for resume', async () => {
    const { a, s } = await setup()
    await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1600, shotWeightG: 8000, technique: 'glide', at: at(0) })
    const active = await getActiveSession(a.id)
    expect(active?.id).toBe(s.id)
    expect(active?.lastShotWeightG).toBe(8000)
    expect(active?.lastTechnique).toBe('glide')
  })
})

describe('sessions', () => {
  it('two sessions on the same day stay separate', async () => {
    const { a, s } = await setup()
    const s2 = await startSession({ athleteId: a.id, type: 'technique', environment: 'indoor', shotWeightG: 6000, technique: 'rotation', timeZone: 'Europe/Berlin', at: new Date('2026-12-17T17:00:00Z') })
    await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1800, shotWeightG: 7260, technique: 'rotation' })
    await addThrow({ sessionId: s2.id, status: 'valid', distanceCm: 1900, shotWeightG: 6000, technique: 'rotation' })
    expect(s.localDate).toBe(s2.localDate)
    expect(await getDb().throws.where('sessionId').equals(s2.id).count()).toBe(1)
  })
  it('changing type to competition cascades the context to throws', async () => {
    const { s } = await setup()
    const t = await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1800, shotWeightG: 7260, technique: 'rotation' })
    await updateSession(s.id, { type: 'competition', environment: 'indoor' })
    const after = await getDb().throws.get(t.id)
    expect(after?.context).toBe('competition')
    expect(after?.environment).toBe('indoor')
  })
  it('complete and delete with cascade', async () => {
    const { s } = await setup()
    await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1800, shotWeightG: 7260, technique: 'rotation' })
    const done = await completeSession(s.id, { durationMin: 90, rpe: 7, quality: 4, focusTags: ['blockbein'], notes: ' gut ' })
    expect(done.status).toBe('completed')
    expect(done.notes).toBe('gut')
    await deleteSession(s.id)
    expect(await getDb().throws.count()).toBe(0)
  })
})

describe('backup', () => {
  it('round-trips all data (replace)', async () => {
    const { s } = await setup()
    await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1842, shotWeightG: 7260, technique: 'rotation' })
    const backup = await createBackup()
    const text = JSON.stringify(backup)
    await getDb().throws.clear()
    await getDb().sessions.clear()
    const analysis = await analyzeBackup(text)
    expect(analysis.ok).toBe(true)
    expect(analysis.counts.throws).toBe(1)
    await restoreBackup(analysis.file!, 'replace')
    const again = await createBackup()
    expect(again.tables).toEqual(backup.tables)
  })
  it('merge reports duplicates and keeps newer records', async () => {
    const { s } = await setup()
    const t = await addThrow({ sessionId: s.id, status: 'valid', distanceCm: 1842, shotWeightG: 7260, technique: 'rotation' })
    const backup = await createBackup()
    await updateThrow(t.id, { distanceCm: 1850 })
    const a = await analyzeBackup(JSON.stringify(backup))
    expect(a.duplicates.throws).toBe(1)
    expect(a.conflicts.throws).toBe(1)
    await restoreBackup(a.file!, 'merge')
    expect((await getDb().throws.get(t.id))?.distanceCm).toBe(1850)
  })
  it('rejects invalid files', async () => {
    expect((await analyzeBackup('nope')).ok).toBe(false)
    expect((await analyzeBackup('{"format":"other"}')).ok).toBe(false)
    const bad = { format: 'ringbuch-backup', schemaVersion: 1, appVersion: 'x', exportedAt: '2026-01-01T00:00:00Z', tables: { throws: [{ id: 'x', distanceCm: 'viel' }] } }
    const r = await analyzeBackup(JSON.stringify(bad))
    expect(r.ok).toBe(false)
    expect(r.errors.length).toBeGreaterThan(0)
  })
  it('rejects backups from newer schema versions', async () => {
    const r = await analyzeBackup(JSON.stringify({ format: 'ringbuch-backup', schemaVersion: 99, appVersion: 'x', exportedAt: '2026-01-01T00:00:00Z', tables: {} }))
    expect(r.errors[0]).toMatch(/neueren/)
  })
})

describe('settings & migration', () => {
  it('creates defaults on first read', async () => {
    const s = await getSettings()
    expect(s.competitionShotWeightG).toBe(7260)
    expect(s.shotWeightsG).toContain(7260)
  })
  it('opens with the current schema version', async () => {
    expect(getDb().verno).toBe(SCHEMA_VERSION)
  })
})
