/**
 * Synthetic demo data. Lives only in the separate demo database (see db.ts) and is never mixed with real data.
 * Values are technical demonstration data, not real performances.
 */
import { getDb } from '@/database/db'
import { defaultSettings } from '@/database/defaults'
import type { Season, Throw, TrainingSession } from '@/types/entities'
import { addDays, todayLocal } from '@/utils/dates'
import { newId, nowIso } from '@/utils/id'

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export async function seedDemoData(): Promise<void> {
  const db = getDb()
  if ((await db.athletes.count()) > 0) return
  const r = rng(42)
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r())
  const now = nowIso()
  const today = todayLocal()
  const athleteId = newId()
  const start = addDays(today, -160)
  const year = Number(today.slice(0, 4))
  const seasons: Season[] = [
    { id: newId(), athleteId, createdAt: now, updatedAt: now, name: `Saison ${year}/${String(year + 1).slice(2)}`, startDate: addDays(today, -200), endDate: addDays(today, 165), peakDate: addDays(today, 120) },
  ]
  const sessions: TrainingSession[] = []
  const throws: Throw[] = []
  const types = ['technique', 'distance', 'distance', 'simulation', 'technique']
  for (let d = 0; d <= 160; d++) {
    const date = addDays(start, d)
    const dow = new Date(date + 'T12:00:00Z').getUTCDay()
    if (![1, 2, 4, 6].includes(dow)) continue
    if (r() < 0.12) continue
    const progress = d / 160
    const isComp = dow === 6 && r() < 0.18 && d > 40
    const type = isComp ? 'competition' : types[Math.floor(r() * types.length)]
    const indoor = d > 60 && d < 140
    const startedAt = new Date(`${date}T${isComp ? '14' : '16'}:${String(Math.floor(r() * 50)).padStart(2, '0')}:00+01:00`)
    const id = newId()
    const duration = isComp ? 60 : 70 + Math.round(r() * 40)
    const rpe = isComp ? 8 : 5 + Math.round(r() * 3)
    const weights = isComp ? [7260] : type === 'technique' ? [6000, 7260] : r() < 0.5 ? [7260, 8000] : [6000, 7260, 8000]
    const base: Record<number, number> = { 6000: 1930, 7260: 1765, 8000: 1590 }
    const form = 1 + progress * 0.045 + 0.012 * Math.sin(d / 9)
    let attempt = 0
    let at = startedAt.getTime()
    for (const w of weights) {
      const n = isComp ? 6 : 5 + Math.floor(r() * 6)
      for (let i = 0; i < n; i++) {
        attempt++
        at += 90_000 + r() * 120_000
        const foul = r() < (isComp ? 0.2 : 0.1)
        const dist = Math.round(base[w] * form + gauss() * 32 + (isComp ? 8 : 0))
        throws.push({
          id: newId(), athleteId, createdAt: now, updatedAt: now, sessionId: id, competitionId: null,
          at: new Date(at).toISOString(), localDate: date, attemptNo: attempt,
          distanceCm: foul && r() < 0.5 ? null : Math.min(2300, Math.max(1300, dist)),
          shotWeightG: w, technique: r() < 0.9 ? 'rotation' : 'standing', status: foul ? 'foul' : 'valid',
          foulReason: foul ? 'Übergetreten' : null, feel: r() < 0.3 ? ((1 + Math.floor(r() * 5)) as 1) : null,
          tags: [], notes: null, videoUrl: null, context: isComp ? 'competition' : 'training', environment: indoor ? 'indoor' : 'outdoor',
        })
      }
    }
    sessions.push({
      id, athleteId, createdAt: now, updatedAt: now, localDate: date, startedAt: startedAt.toISOString(),
      endedAt: new Date(startedAt.getTime() + duration * 60_000).toISOString(), durationMin: r() < 0.9 ? duration : null,
      location: indoor ? 'Leichtathletikhalle' : 'Stadion', environment: indoor ? 'indoor' : 'outdoor', type,
      weather: null, surface: null, focusTags: r() < 0.5 ? ['blockbein'] : ['linker_arm', 'rhythmus'],
      quality: (2 + Math.floor(r() * 4)) as 2, rpe: r() < 0.9 ? rpe : null, notes: isComp ? 'Demo-Wettkampf' : null,
      status: 'completed', lastShotWeightG: weights[weights.length - 1], lastTechnique: 'rotation',
    })
  }
  await db.transaction('rw', [db.athletes, db.seasons, db.sessions, db.throws, db.settings], async () => {
    await db.athletes.add({ id: athleteId, createdAt: now, updatedAt: now, name: 'Demo-Athlet', birthYear: null, club: null })
    await db.seasons.bulkAdd(seasons)
    await db.sessions.bulkAdd(sessions)
    await db.throws.bulkAdd(throws)
    await db.settings.put({ ...defaultSettings(), athleteId, onboardingDone: true, backupReminderDays: 0 })
  })
}
