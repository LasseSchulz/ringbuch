import type { AppSettings, Exercise, PlanStrengthItem, PlanThrowItem, Weekday } from '@/types/entities'
import { fmtKg, fmtMps } from '@/utils/units'
import { techLabel } from '@/features/throwing/helpers'
import { isoWeek } from '@/utils/dates'

export const kwRange = (from: string, to: string) => {
  const a = isoWeek(from)
  const b = isoWeek(to)
  return a.year === b.year ? `KW ${a.week}–${b.week}/${b.year}` : `KW ${a.week}/${a.year} – KW ${b.week}/${b.year}`
}

export const WEEKDAY_LABEL: Record<Weekday, string> = { 1: 'Montag', 2: 'Dienstag', 3: 'Mittwoch', 4: 'Donnerstag', 5: 'Freitag', 6: 'Samstag', 7: 'Sonntag' }
export const WEEKDAY_SHORT: Record<Weekday, string> = { 1: 'Mo', 2: 'Di', 3: 'Mi', 4: 'Do', 5: 'Fr', 6: 'Sa', 7: 'So' }

export const BLOCK_KIND_LABEL = { throw: 'Stöße', strength: 'Kraft (Sätze erfassen)', note: 'Notiz / Sonstiges' } as const

export function exerciseName(exercises: Exercise[], id: string): string {
  return exercises.find((e) => e.id === id)?.name ?? 'Unbekannte Übung'
}

export function fmtThrowItem(settings: AppSettings, t: PlanThrowItem): string {
  return `${t.sets}×${t.reps} ${techLabel(settings, t.technique)} · ${fmtKg(t.shotWeightG)}${t.note ? ` · ${t.note}` : ''}`
}

export function fmtTargets(i: { targetVelocityMps: number | null; velocityLossPct: number | null }): string {
  const parts: string[] = []
  if (i.targetVelocityMps !== null) parts.push(`${fmtMps(i.targetVelocityMps)} m/s`)
  if (i.velocityLossPct !== null) parts.push(`VL ${i.velocityLossPct.toLocaleString('de-DE')} %`)
  return parts.join(' · ')
}

export function fmtStrengthItem(exercises: Exercise[], s: PlanStrengthItem): string {
  const t = fmtTargets(s)
  return `${exerciseName(exercises, s.exerciseId)} ${s.sets}×${s.repsText ?? s.reps}${t ? ` · ${t}` : ''}${s.note ? ` · ${s.note}` : ''}`
}
