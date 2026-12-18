import type { AppSettings, LabeledOption } from '@/types/entities'
import { labelFor } from '@/i18n/labels'
import { fmtKg } from '@/utils/units'

export const activeOptions = (opts: LabeledOption[], keep?: string) => opts.filter((o) => !o.archived || o.key === keep)

export function weightOptions(settings: AppSettings, keep?: number) {
  const ws = [...new Set([...settings.shotWeightsG, ...(keep ? [keep] : [])])].sort((a, b) => a - b)
  return ws.map((w) => ({ value: w, label: fmtKg(w) }))
}

export const techLabel = (s: AppSettings, k: string) => labelFor(s.techniques, k)
export const typeLabel = (s: AppSettings, k: string) => labelFor(s.sessionTypes, k)
export const tagLabel = (s: AppSettings, k: string) => labelFor(s.techniqueTags, k)

/** Technique and recovery sessions are usually only counted; everything else is measured. */
export const defaultWithDistance = (type: string) => type !== 'technique' && type !== 'regeneration'

/** Stable categorical colour slot per shot weight (follows the entity, not its rank). */
export function weightColor(settings: AppSettings, g: number): string {
  const all = [...new Set([...settings.shotWeightsG, g])].sort((a, b) => a - b)
  const idx = all.indexOf(g)
  return `var(--series-${(idx % 8) + 1})`
}
