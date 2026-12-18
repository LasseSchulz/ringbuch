/**
 * Synthetic demo data. Lives only in the separate demo database (see db.ts) and is never mixed with real data.
 * Values are technical demonstration data, not real performances.
 */
import { getDb } from '@/database/db'
import { DEFAULT_EXERCISES, defaultSettings } from '@/database/defaults'
import { emptyPlanDays } from '@/database/strength'
import type { Exercise, PlanBlock, Season, DailyCheckIn, SprintSession, StrengthSession, StrengthSet, Throw, TrainingPlan, TrainingSession } from '@/types/entities'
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
  // ---------------------------------------------------------------- weight room (Phase 2)
  const exercises: Exercise[] = DEFAULT_EXERCISES.map((e) => ({ id: newId(), athleteId, createdAt: now, updatedAt: now, name: e.name, category: e.category, builtin: true, archived: false, mvtMps: null }))
  const ex = (name: string) => exercises.find((e) => e.name === name)!.id
  // Per exercise: target velocity, load at that velocity at the start, slope of the load–velocity line (m/s per kg).
  const lifts: Record<string, { v: number; kg: number; slope: number; sets: number; reps: number; vl: number }> = {
    Reißen: { v: 1.2, kg: 72, slope: -0.012, sets: 4, reps: 3, vl: 20 },
    Kniebeuge: { v: 0.5, kg: 165, slope: -0.006, sets: 4, reps: 5, vl: 20 },
    Schwungdrücken: { v: 1.2, kg: 82, slope: -0.012, sets: 4, reps: 3, vl: 20 },
    Bankdrücken: { v: 0.4, kg: 145, slope: -0.007, sets: 4, reps: 5, vl: 20 },
  }
  const dayLifts: Record<number, string[]> = { 1: ['Reißen', 'Kniebeuge'], 2: ['Schwungdrücken', 'Bankdrücken'], 4: ['Reißen', 'Kniebeuge'], 5: ['Schwungdrücken', 'Bankdrücken'] }
  const planDays = emptyPlanDays()
  const block = (title: string, kind: PlanBlock['kind'], extra: Partial<PlanBlock> = {}): PlanBlock => ({ id: newId(), title, kind, text: null, throwItems: [], strengthItems: [], ...extra })
  for (const [wd, names] of Object.entries(dayLifts)) {
    const d = planDays[Number(wd) - 1]
    d.blocks.push(block('Einlaufen', 'note', { text: 'Hürdenkoordination' }))
    if (wd === '1' || wd === '4')
      d.blocks.push(block('Stöße', 'throw', { throwItems: [
        { id: newId(), sets: 1, reps: 5, technique: 'standing', shotWeightG: 7260, note: null },
        { id: newId(), sets: 4, reps: 5, technique: 'rotation', shotWeightG: 6000, note: null },
      ] }))
    d.blocks.push(block('Maximalkraft', 'strength', { strengthItems: names.map((n) => ({ id: newId(), exerciseId: ex(n), sets: lifts[n].sets, reps: lifts[n].reps, targetVelocityMps: lifts[n].v, velocityLossPct: lifts[n].vl, note: null })) }))
  }
  planDays[2].blocks.push(block('Sprint', 'note', { text: '2x3x20m + 5kg (WP: 4\' / SP: 6\')' }))
  const plan: TrainingPlan = { id: newId(), athleteId, createdAt: now, updatedAt: now, name: 'Demo-Plan Maximalkraft', startDate: addDays(today, -160), endDate: addDays(today, 60), notes: 'Demo-Daten', days: planDays }
  const strengthSessions: StrengthSession[] = []
  const strengthSets: StrengthSet[] = []
  for (let d = 0; d <= 160; d++) {
    const date = addDays(start, d)
    const dow = new Date(date + 'T12:00:00Z').getUTCDay()
    const names = dayLifts[dow]
    if (!names || r() < 0.15) continue
    const form = 1 + (d / 160) * 0.06 + 0.015 * Math.sin(d / 11)
    const sid = newId()
    const startedAt = new Date(`${date}T17:30:00+01:00`)
    for (const n of names) {
      const l = lifts[n]
      const target = l.kg * form
      for (let i = 1; i <= l.sets; i++) {
        const loadKg = Math.round(((target * (0.94 + 0.03 * i)) / 2.5)) * 2.5
        const v = l.v + l.slope * (loadKg - target) + gauss() * 0.03
        strengthSets.push({
          id: newId(), athleteId, createdAt: now, updatedAt: now, exerciseId: ex(n), sessionId: sid, localDate: date, setNo: i,
          loadG: Math.round(loadKg * 1000), reps: l.reps, meanVelocityMps: r() < 0.95 ? Math.round(v * 100) / 100 : null, peakVelocityMps: null,
          velocityLossPct: r() < 0.8 ? Math.round(8 + r() * 16) : null, meanPowerW: null, peakPowerW: null, rpe: null, source: 'manual', importBatchId: null, notes: null,
        })
      }
    }
    strengthSessions.push({
      id: sid, athleteId, createdAt: now, updatedAt: now, localDate: date, startedAt: startedAt.toISOString(), endedAt: new Date(startedAt.getTime() + 60 * 60_000).toISOString(),
      durationMin: 60, rpe: r() < 0.9 ? 6 + Math.round(r() * 2) : null, notes: null, status: 'completed', planRef: { planId: plan.id, weekday: (dow === 0 ? 7 : dow) as 1 },
      items: names.map((n) => ({ exerciseId: ex(n), plannedSets: lifts[n].sets, plannedReps: lifts[n].reps, targetVelocityMps: lifts[n].v, velocityLossPct: lifts[n].vl })),
    })
  }

  const sprintSessions: SprintSession[] = []
  for (let d = 0; d <= 160; d++) {
    const date = addDays(start, d)
    if (new Date(date + 'T12:00:00Z').getUTCDay() !== 3 || r() < 0.15) continue
    const base = 3.62 - (d / 160) * 0.12 + gauss() * 0.03
    sprintSessions.push({
      id: newId(), athleteId, createdAt: now, updatedAt: now, localDate: date, source: 'manual', notes: null,
      target: { sets: 2, reps: 3, distanceCm: 2000, loadG: 5000, timeMs: null },
      runs: Array.from({ length: 6 }, (_, i) => {
        const t = base + i * 0.015 + Math.abs(gauss()) * 0.03
        return { set: i < 3 ? 1 : 2, distanceCm: 2000, timeMs: Math.round(t * 100) * 10, topSpeedMps: Math.round((25.3 / t) * 100) / 100, loadG: 5000 }
      }),
    })
  }

  const checkIns: DailyCheckIn[] = []
  for (let d = 100; d <= 160; d++) {
    if (r() < 0.1) continue
    const s = (base: number) => Math.min(5, Math.max(1, Math.round(base + gauss() * 0.8))) as 3
    const sleepMin = Math.round(455 + gauss() * 40)
    const date = addDays(start, d)
    checkIns.push({ id: `check-${date}`, athleteId, createdAt: now, updatedAt: now, localDate: date, sleepMin, deepMin: null, remMin: null, awakeMin: null, sleepFrom: null, sleepTo: null, sleepSource: 'manual', sleepQuality: s(3.6), bodyFeel: s(3.4), soreness: s(3.1), mood: s(3.8), stress: s(3.5), notes: null })
  }
  for (const s of sessions.slice(-12)) {
    if (r() < 0.6) s.wentWell = ['Druckbein aktiv gehalten', 'Rhythmus im Angleiten passt', 'Linke Seite lange geschlossen'][Math.floor(r() * 3)]
    if (r() < 0.5) s.wentBadly = ['Zu früh aufgemacht', 'Abstoß zu flach', 'Beim Umspringen zu hoch'][Math.floor(r() * 3)]
  }

  await db.transaction('rw', [db.athletes, db.seasons, db.sessions, db.throws, db.settings, db.exercises, db.plans, db.strengthSessions, db.strengthSets, db.sprintSessions, db.checkIns], async () => {
    await db.checkIns.bulkAdd(checkIns)
    await db.sprintSessions.bulkAdd(sprintSessions)
    await db.exercises.bulkAdd(exercises)
    await db.plans.add(plan)
    await db.strengthSessions.bulkAdd(strengthSessions)
    await db.strengthSets.bulkAdd(strengthSets)
    await db.athletes.add({ id: athleteId, createdAt: now, updatedAt: now, name: 'Demo-Athlet', birthYear: null, club: null })
    await db.seasons.bulkAdd(seasons)
    await db.sessions.bulkAdd(sessions)
    await db.throws.bulkAdd(throws)
    await db.settings.put({ ...defaultSettings(), athleteId, onboardingDone: true, backupReminderDays: 0 })
  })
}
