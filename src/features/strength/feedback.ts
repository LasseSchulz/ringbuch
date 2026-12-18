import { setVerdict, summarizeReps, type SetVerdict } from '@/analytics/strength'
import type { StrengthSet } from '@/types/entities'
import { fmtMps } from '@/utils/units'

type Targets = { targetVelocityMps: number | null; velocityLossPct: number | null; plannedReps?: number | null } | null

export const VERDICT: Record<Exclude<SetVerdict, 'none'>, { label: string; mark: string; cls: string; text: string }> = {
  good: { label: 'Im Ziel', mark: '✓', cls: 'text-success', text: 'Gewicht und Geschwindigkeit passen zum Plan.' },
  light: { label: 'Schneller als Ziel', mark: '↑', cls: 'text-accent', text: 'In den ersten Sätzen normal – nächster Satz schwerer.' },
  heavy: { label: 'Unter Ziel', mark: '↓', cls: 'text-warning', text: 'Start zu langsam, Gewicht zu schwer – nächster Satz leichter.' },
  stopped: { label: 'Nicht alle Wdh.', mark: '!', cls: 'text-warning', text: 'Gewicht zu schwer – nächster Satz leichter.' },
  loss: { label: 'Verlust zu hoch', mark: '!', cls: 'text-warning', text: 'Letzte Wiederholung unter der Grenze – nächster Satz leichter.' },
}

export const feedbackFor = (s: Pick<StrengthSet, 'reps' | 'meanVelocityMps' | 'repVelocitiesMps' | 'velocityLossPct'>, t: Targets) => {
  const v = setVerdict(s, t)
  return v === 'none' ? null : VERDICT[v]
}

export const fmtLoss = (pct: number | null) => (pct === null ? '–' : `${pct.toLocaleString('de-DE')} %`)

/** "0,72 · 0,70 · 0,61", "–" for repetitions the sensor missed. */
export const fmtReps = (reps: (number | null)[]) => reps.map((v) => (v === null ? '–' : fmtMps(v))).join(' · ')

export const fastest = (s: Pick<StrengthSet, 'repVelocitiesMps'>) => (s.repVelocitiesMps ? summarizeReps(s.repVelocitiesMps).fastest : null)
