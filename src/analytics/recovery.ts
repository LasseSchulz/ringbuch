/** Daily check and sleep. Pure functions. No medical statements: values are only compared with the athlete's own average. */
import type { DailyCheckIn, LocalDate } from '@/types/entities'
import { addDays } from '@/utils/dates'
import { mean } from './stats'

export const CHECK_KEYS = ['sleepQuality', 'bodyFeel', 'soreness', 'mood', 'stress'] as const
export type CheckKey = (typeof CHECK_KEYS)[number]

/** Average of the given answers, 1–5, 5 = best. null with fewer than three answers. */
export function checkScore(c: DailyCheckIn): number | null {
  const v = CHECK_KEYS.map((k) => c[k]).filter((x): x is NonNullable<typeof x> => x !== null)
  return v.length >= 3 ? mean(v) : null
}

export interface RecoveryAverage {
  sleepMin: number | null
  sleepDays: number
  score: number | null
  scoreDays: number
}

export function recoveryAverage(checks: DailyCheckIn[], from: LocalDate, to: LocalDate): RecoveryAverage {
  const cs = checks.filter((c) => c.localDate >= from && c.localDate <= to)
  const sleep = cs.map((c) => c.sleepMin).filter((v): v is number => v !== null)
  const score = cs.map(checkScore).filter((v): v is number => v !== null)
  return { sleepMin: mean(sleep), sleepDays: sleep.length, score: mean(score), scoreDays: score.length }
}

/** Last 7 days against the 28 days before. The comparison needs at least 7 earlier days, otherwise `usual` values are null. */
export function recoveryTrend(checks: DailyCheckIn[], today: LocalDate): { week: RecoveryAverage; usual: RecoveryAverage } {
  const usual = recoveryAverage(checks, addDays(today, -34), addDays(today, -7))
  return {
    week: recoveryAverage(checks, addDays(today, -6), today),
    usual: { ...usual, sleepMin: usual.sleepDays >= 7 ? usual.sleepMin : null, score: usual.scoreDays >= 7 ? usual.score : null },
  }
}

// ---------------------------------------------------------------- sleep from Apple Health

export interface SleepNight {
  sleepMin: number
  deepMin: number | null
  remMin: number | null
  awakeMin: number | null
  /** Local wall-clock times "HH:MM". */
  from: string
  to: string
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mär: 3, mrz: 3, mar: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dez: 12, dec: 12 }
const DATE = new RegExp(
  [
    '(\\d{4})-(\\d{2})-(\\d{2})[T ](\\d{1,2}):(\\d{2})(?::\\d{2}(?:\\.\\d+)?)?(Z|[+-]\\d{2}:?\\d{2})?', // ISO
    '(\\d{1,2})\\.\\s?(\\d{1,2})\\.\\s?(\\d{2,4}),?\\s+(?:um\\s+)?(\\d{1,2}):(\\d{2})(?::\\d{2})?', // 17.12.2026, 23:14
    '(\\d{1,2})\\.?\\s+([A-Za-zä]{3,9})\\.?\\s+(\\d{4}),?\\s+(?:um\\s+|at\\s+)?(\\d{1,2}):(\\d{2})(?::\\d{2})?', // 17. Dez. 2026 um 23:14
  ].join('|'),
  'g',
)

interface Moment {
  /** Comparable time in minutes. */
  min: number
  date: LocalDate
  time: string
}
const two = (n: number | string) => String(n).padStart(2, '0')

function moments(line: string): { found: Moment[]; rest: string } {
  const found: Moment[] = []
  const rest = line.replace(DATE, (...m: (string | undefined)[]) => {
    const iso = m[1] !== undefined
    const num = m[7] !== undefined
    const [y, mo, d, h, mi] = iso ? [m[1], m[2], m[3], m[4], m[5]].map(Number) : num ? [m[9], m[8], m[7], m[10], m[11]].map(Number) : [Number(m[14]), MONTHS[m[13]!.slice(0, 3).toLowerCase()] ?? 0, Number(m[12]), Number(m[15]), Number(m[16])]
    const year = y < 100 ? 2000 + y : y
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return ' '
    const zone = iso ? m[6] : undefined
    const offset = !zone || zone === 'Z' ? 0 : (zone[0] === '-' ? -1 : 1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(-2)))
    found.push({ min: Date.UTC(year, mo - 1, d, h, mi) / 60_000 - offset, date: `${year}-${two(mo)}-${two(d)}`, time: `${two(h)}:${two(mi)}` })
    return ' '
  })
  return { found, rest }
}

type Stage = 'deep' | 'rem' | 'asleep' | 'awake'
function stageOf(text: string): Stage | null {
  const t = text.toLowerCase()
  if (/im bett|in bed|inbed/.test(t)) return null
  if (/wach|awake/.test(t)) return 'awake'
  if (/rem/.test(t)) return 'rem'
  if (/tief|deep/.test(t)) return 'deep'
  if (/kern|core|schlaf|asleep/.test(t)) return 'asleep'
  return null
}

type Span = { a: Moment; b: Moment; stage: Stage }
/** Total length without counting overlaps twice (iPhone and watch can both record the same night). */
function covered(spans: Span[]): number {
  let sum = 0
  let end = -Infinity
  for (const s of [...spans].sort((x, y) => x.a.min - y.a.min)) {
    sum += Math.max(0, s.b.min - Math.max(s.a.min, end))
    end = Math.max(end, s.b.min)
  }
  return sum
}
const GAP_MIN = 180

/**
 * Reads the text an Apple shortcut puts on the clipboard: one sleep sample per line with value, start and end.
 * Takes the longest sleep that ended on `day`, naps stay out. null = nothing usable for that day.
 */
export function parseHealthSleep(text: string, day: LocalDate): SleepNight | null {
  const spans: Span[] = []
  for (const line of text.split(/\r?\n/)) {
    const { found, rest } = moments(line)
    const stage = stageOf(rest)
    if (found.length < 2 || !stage) continue
    const [a, b] = found[0].min <= found[1].min ? [found[0], found[1]] : [found[1], found[0]]
    if (b.min > a.min && b.min - a.min <= 24 * 60) spans.push({ a, b, stage })
  }
  const nights: Span[][] = []
  let end = -Infinity
  for (const s of spans.filter((x) => x.stage !== 'awake').sort((x, y) => x.a.min - y.a.min)) {
    if (s.a.min - end > GAP_MIN) nights.push([])
    nights[nights.length - 1].push(s)
    end = Math.max(end, s.b.min)
  }
  const last = (n: Span[]) => n.reduce((m, s) => (s.b.min > m.min ? s.b : m), n[0].b)
  const night = nights.filter((n) => last(n).date === day).sort((x, y) => covered(y) - covered(x))[0]
  if (!night) return null
  const from = night[0].a
  const to = last(night)
  const only = (st: Stage) => covered(night.filter((s) => s.stage === st))
  const staged = night.some((s) => s.stage === 'deep' || s.stage === 'rem')
  const awake = spans.filter((s) => s.stage === 'awake' && s.a.min >= from.min && s.b.min <= to.min)
  const sleepMin = covered(night)
  if (sleepMin < 30 || sleepMin > 20 * 60) return null
  return { sleepMin, deepMin: staged ? only('deep') : null, remMin: staged ? only('rem') : null, awakeMin: staged || awake.length ? covered(awake) : null, from: from.time, to: to.time }
}
