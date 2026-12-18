import type { CheckKey } from '@/analytics/recovery'
import { fmtNum } from '@/utils/units'

/** 5 is always the best answer. */
export const CHECK_LABEL: Record<CheckKey, { title: string; values: Record<number, string> }> = {
  sleepQuality: { title: 'Wie hast du geschlafen?', values: { 1: 'sehr schlecht', 2: 'schlecht', 3: 'mittel', 4: 'gut', 5: 'sehr gut' } },
  bodyFeel: { title: 'Wie frisch fühlst du dich?', values: { 1: 'völlig platt', 2: 'müde', 3: 'mittel', 4: 'frisch', 5: 'sehr frisch' } },
  soreness: { title: 'Wie fühlen sich die Muskeln an?', values: { 1: 'starker Muskelkater', 2: 'deutlicher Muskelkater', 3: 'etwas schwer', 4: 'fast locker', 5: 'ganz locker' } },
  mood: { title: 'Wie ist deine Stimmung?', values: { 1: 'sehr schlecht', 2: 'schlecht', 3: 'mittel', 4: 'gut', 5: 'sehr gut' } },
  stress: { title: 'Wie entspannt bist du?', values: { 1: 'sehr gestresst', 2: 'gestresst', 3: 'mittel', 4: 'entspannt', 5: 'ganz entspannt' } },
}
/** 452 → "7:32" */
export const fmtSleep = (min: number | null) => (min === null ? '–' : `${Math.floor(Math.round(min) / 60)}:${String(Math.round(min) % 60).padStart(2, '0')}`)
export const fmtScore = (v: number | null) => fmtNum(v, 1)
