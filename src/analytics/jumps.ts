/** Jump test analytics. Pure functions. Same definitions as in docs/ANALYTICS.md. */
import type { JumpAttempt, JumpMetric, JumpTest, JumpType } from '@/types/entities'
import { coefficientOfVariation, mean, sampleStdDev } from './stats'

/** Earlier test days used for the comparison. */
export const COMPARE_DAYS = 8
/** Test days needed before a z-score is shown. */
export const MIN_Z_DAYS = 3

export const JUMP_TYPE_LABEL: Record<JumpType, string> = { SJ: 'Squat Jump', CMJ: 'CMJ ohne Arme', CMJ_ARMS: 'CMJ mit Armen', DJ: 'Drop Jump' }
export const METRIC_LABEL: Record<JumpMetric, string> = { height: 'Sprunghöhe', contact: 'Kontaktzeit', rsi: 'RKI' }
export const METRIC_UNIT: Record<JumpMetric, string> = { height: 'cm', contact: 'ms', rsi: '' }
export const higherIsBetter = (m: JumpMetric) => m !== 'contact'

export const metricsFor = (t: JumpType): JumpMetric[] => (t === 'DJ' ? ['rsi', 'height', 'contact'] : ['height'])

/** Reactive strength index (RKI): jump height in m / contact time in s, two decimals. */
export function rsi(heightCm: number | null, contactMs: number | null): number | null {
  if (heightCm === null || contactMs === null || contactMs <= 0) return null
  return Math.round((heightCm * 1000) / contactMs) / 100
}

export function metricValue(a: JumpAttempt, m: JumpMetric): number | null {
  return m === 'height' ? a.heightCm : m === 'contact' ? a.contactMs : a.rsi
}

export const metricValues = (t: JumpTest, m: JumpMetric) => t.attempts.map((a) => metricValue(a, m)).filter((v): v is number => v !== null)

export function bestOf(values: number[], m: JumpMetric): number | null {
  return values.length === 0 ? null : higherIsBetter(m) ? Math.max(...values) : Math.min(...values)
}

/** Only identical tests are comparable: same jump type and, for drop jumps, same box height. */
export const seriesKey = (t: Pick<JumpTest, 'type' | 'boxHeightCm'>) => (t.type === 'DJ' ? `DJ|${t.boxHeightCm ?? '?'}` : t.type)
export const seriesLabel = (t: Pick<JumpTest, 'type' | 'boxHeightCm'>) =>
  t.type === 'DJ' ? `${JUMP_TYPE_LABEL.DJ}${t.boxHeightCm !== null ? ` ${t.boxHeightCm.toLocaleString('de-DE')} cm` : ''}` : JUMP_TYPE_LABEL[t.type]

export interface DayPoint {
  test: JumpTest
  best: number
  mean: number
  cv: number | null
  n: number
}

/** One point per test of a series, oldest first. */
export function jumpHistory(tests: JumpTest[], key: string, m: JumpMetric): DayPoint[] {
  return tests
    .filter((t) => seriesKey(t) === key)
    .flatMap((test) => {
      const v = metricValues(test, m)
      return v.length ? [{ test, best: bestOf(v, m)!, mean: mean(v)!, cv: coefficientOfVariation(v), n: v.length }] : []
    })
    .sort((a, b) => a.test.localDate.localeCompare(b.test.localDate) || a.test.createdAt.localeCompare(b.test.createdAt))
}

/** Personal best including bests quoted in imported reports. */
export function jumpPb(tests: JumpTest[], key: string, m: JumpMetric): { value: number; localDate: string; fromReport: boolean } | null {
  let pb: { value: number; localDate: string; fromReport: boolean } | null = null
  const offer = (c: { value: number; localDate: string; fromReport: boolean }) => {
    if (!pb || (higherIsBetter(m) ? c.value > pb.value : c.value < pb.value)) pb = c
  }
  for (const p of jumpHistory(tests, key, m)) offer({ value: p.best, localDate: p.test.localDate, fromReport: false })
  for (const t of tests) if (seriesKey(t) === key) for (const b of t.reportBests) if (b.metric === m) offer({ value: b.value, localDate: b.localDate, fromReport: true })
  return pb
}

export interface DayComparison {
  /** Day best minus previous day best. */
  vsLast: number | null
  /** Day best minus mean of the previous day bests (max. COMPARE_DAYS). */
  vsMean: number | null
  days: number
  /** (best − mean) / sample SD of the previous day bests; from MIN_Z_DAYS days. */
  z: number | null
}

export function compareDay(history: DayPoint[], index: number): DayComparison {
  const prev = history.slice(Math.max(0, index - COMPARE_DAYS), index).map((p) => p.best)
  const cur = history[index].best
  const avg = mean(prev)
  const sd = sampleStdDev(prev)
  return {
    vsLast: prev.length ? cur - prev[prev.length - 1] : null,
    vsMean: avg === null ? null : cur - avg,
    days: prev.length,
    z: prev.length >= MIN_Z_DAYS && sd !== null && sd > 0 && avg !== null ? (cur - avg) / sd : null,
  }
}
