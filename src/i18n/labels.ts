import type { LabeledOption } from '@/types/entities'

/**
 * UI strings live in src/i18n. German is the only language for now; the structure (keys, label lookup)
 * is prepared for adding English later.
 */
export function labelFor(options: LabeledOption[], key: string): string {
  return options.find((o) => o.key === key)?.label ?? key
}

export const ENV_LABEL = { indoor: 'Halle', outdoor: 'Freiluft' } as const
export const STATUS_LABEL = { valid: 'Gültig', foul: 'Ungültig', skipped: 'Ausgelassen' } as const
export const CONTEXT_LABEL = { training: 'Training', competition: 'Wettkampf' } as const

export const FEEL_LABEL: Record<number, string> = { 1: 'Sehr schlecht', 2: 'Schlecht', 3: 'Okay', 4: 'Gut', 5: 'Sehr gut' }
export const QUALITY_LABEL = FEEL_LABEL
export const RPE_LABEL: Record<number, string> = {
  0: 'Ruhe', 1: 'Sehr leicht', 2: 'Leicht', 3: 'Moderat', 4: 'Etwas hart', 5: 'Hart', 6: 'Hart', 7: 'Sehr hart', 8: 'Sehr hart', 9: 'Extrem hart', 10: 'Maximal',
}
