import type { Throw, TrainingSession } from '@/types/entities'

let n = 0
export function mkThrow(p: Partial<Throw> & { distanceCm: number | null }): Throw {
  n++
  return {
    id: `t${n}`, athleteId: 'a', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    sessionId: 's1', competitionId: null, at: `2026-01-01T10:00:${String(n % 60).padStart(2, '0')}Z`, localDate: '2026-01-01',
    attemptNo: n, shotWeightG: 7260, technique: 'rotation', status: 'valid', foulReason: null, feel: null,
    tags: [], notes: null, videoUrl: null, context: 'training', environment: 'outdoor', ...p,
  }
}

export function mkSession(p: Partial<TrainingSession> & { id: string; localDate: string }): TrainingSession {
  return {
    athleteId: 'a', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    startedAt: `${p.localDate}T10:00:00Z`, endedAt: null, durationMin: null, location: null, environment: 'outdoor',
    type: 'distance', weather: null, surface: null, focusTags: [], quality: null, rpe: null, notes: null,
    status: 'completed', lastShotWeightG: 7260, lastTechnique: 'rotation', ...p,
  }
}
