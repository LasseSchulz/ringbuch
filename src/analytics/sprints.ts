/** Resisted sprints (1080 Sprint). Pure functions. Same definitions as in docs/ANALYTICS.md. */
import type { PlanDay, SprintRun, SprintSession, SprintTarget } from '@/types/entities'
import { mean } from './stats'

const num = (s: string) => Number(s.replace(',', '.'))

/** Reads "1080 · 2x3x20m + 10kg" from the text of a plan block. "Ziel 3,80 s" adds a target time. */
export function parseSprintPlan(title: string, text: string | null): SprintTarget | null {
  const all = `${title} ${text ?? ''}`
  if (!/\bsprints?\b|1080/i.test(all) || /abc/i.test(title)) return null
  const m = all.match(/(?:(\d{1,2})\s*[x×]\s*)?(\d{1,2})\s*[x×]\s*(\d{1,3}(?:[.,]\d+)?)\s*m(?![a-z/])/i)
  if (!m) return null
  const kg = all.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*kg/i)
  const s = all.match(/(\d{1,2}[.,]\d{1,2})\s*(?:s|sek|sec)\b/i)
  return {
    sets: m[1] ? Number(m[1]) : 1,
    reps: Number(m[2]),
    distanceCm: Math.round(num(m[3]) * 100),
    loadG: kg ? Math.round(num(kg[1]) * 1000) : null,
    timeMs: s ? Math.round(num(s[1]) * 1000) : null,
  }
}

export function planSprint(day: PlanDay | null | undefined): SprintTarget | null {
  for (const b of day?.blocks ?? []) {
    const t = b.kind === 'note' ? parseSprintPlan(b.title, b.text) : null
    if (t) return t
  }
  return null
}

/** Times are only comparable over the same distance with the same resistance. */
export const sprintKey = (r: Pick<SprintRun, 'distanceCm' | 'loadG'>) => `${r.distanceCm}|${r.loadG ?? '?'}`

export interface SprintGroup {
  key: string
  distanceCm: number
  loadG: number | null
  runs: SprintRun[]
  best: number
  mean: number
  /** How much slower the average is than the best run, in percent. null with fewer than 3 runs. */
  dropPct: number | null
  topSpeed: number | null
  /** Average of the top speeds of all runs. */
  meanSpeed: number | null
}

export function sprintGroups(runs: SprintRun[]): SprintGroup[] {
  const m = new Map<string, SprintRun[]>()
  for (const r of runs) m.set(sprintKey(r), [...(m.get(sprintKey(r)) ?? []), r])
  return [...m.entries()].map(([key, rs]) => {
    const ts = rs.map((r) => r.timeMs)
    const best = Math.min(...ts)
    const avg = mean(ts)!
    const vs = rs.map((r) => r.topSpeedMps).filter((v): v is number => v !== null)
    return { key, distanceCm: rs[0].distanceCm, loadG: rs[0].loadG, runs: rs, best, mean: avg, dropPct: rs.length >= 3 ? (avg / best - 1) * 100 : null, topSpeed: vs.length ? Math.max(...vs) : null, meanSpeed: mean(vs) }
  })
}

export type SprintDay = SprintGroup & { localDate: string }

/** One entry per training day of a distance/load combination, oldest first. */
export function sprintHistory(sessions: SprintSession[], key: string): SprintDay[] {
  const days = new Map<string, SprintRun[]>()
  for (const s of sessions) {
    const rs = s.runs.filter((r) => sprintKey(r) === key)
    if (rs.length) days.set(s.localDate, [...(days.get(s.localDate) ?? []), ...rs])
  }
  return [...days.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([localDate, rs]) => ({ ...sprintGroups(rs)[0], localDate }))
}

/** Distance/load combinations, the most recently trained one first. */
export function sprintSeries(sessions: SprintSession[]): { key: string; distanceCm: number; loadG: number | null }[] {
  const seen = new Map<string, { key: string; distanceCm: number; loadG: number | null }>()
  for (const s of [...sessions].sort((a, b) => b.localDate.localeCompare(a.localDate))) {
    for (const r of s.runs) if (!seen.has(sprintKey(r))) seen.set(sprintKey(r), { key: sprintKey(r), distanceCm: r.distanceCm, loadG: r.loadG })
  }
  return [...seen.values()]
}

export interface SprintCheck {
  planned: number
  done: number
  /** Runs with a resistance or distance other than planned. Runs without a recorded load are not counted. */
  otherLoad: number
  otherDistance: number
  /** Runs at least as fast as the target time. null = no target time. */
  inTime: number | null
}

export function checkSprint(runs: SprintRun[], t: SprintTarget | null): SprintCheck | null {
  if (!t) return null
  return {
    planned: t.sets * t.reps,
    done: runs.length,
    otherLoad: t.loadG === null ? 0 : runs.filter((r) => r.loadG !== null && r.loadG !== t.loadG).length,
    otherDistance: runs.filter((r) => r.distanceCm !== t.distanceCm).length,
    inTime: t.timeMs === null ? null : runs.filter((r) => r.timeMs <= t.timeMs!).length,
  }
}
