import { addDays, startOfIsoWeek } from '@/utils/dates'

export type RangePreset = '7d' | '30d' | '90d' | '6m' | 'season' | '1y' | 'all' | 'custom'

export const RANGE_LABELS: Record<RangePreset, string> = {
  '7d': '7 Tage', '30d': '30 Tage', '90d': '90 Tage', '6m': '6 Monate', season: 'Saison', '1y': '1 Jahr', all: 'Gesamt', custom: 'Zeitraum',
}

export interface DateRange {
  from: string | null
  to: string | null
}

export function resolveRange(preset: RangePreset, today: string, season: { startDate: string; endDate: string } | null, custom: DateRange): DateRange {
  switch (preset) {
    case '7d': return { from: addDays(today, -6), to: today }
    case '30d': return { from: addDays(today, -29), to: today }
    case '90d': return { from: addDays(today, -89), to: today }
    case '6m': return { from: addDays(today, -182), to: today }
    case '1y': return { from: addDays(today, -364), to: today }
    case 'season': return season ? { from: season.startDate, to: season.endDate } : { from: null, to: null }
    case 'custom': return custom
    case 'all': return { from: null, to: null }
  }
}

/** Monday dates of all ISO weeks from `from` to `to` (inclusive). */
export function weekStartsBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let w = startOfIsoWeek(from); w <= to; w = addDays(w, 7)) out.push(w)
  return out
}
