import type { SprintTarget } from '@/types/entities'
import { fmtKg, fmtMps, fmtNum } from '@/utils/units'

/** 3770 → "3,77" */
export const fmtSec = (ms: number | null | undefined) => fmtNum(ms == null ? null : ms / 1000, 2)
export const fmtSpeed = (v: number | null) => (v === null ? '–' : `${fmtMps(v)} m/s`)
const metres = (cm: number) => (cm / 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })

export const fmtSprint = (r: { distanceCm: number; loadG: number | null }) => `${metres(r.distanceCm)} m · ${r.loadG === null ? 'Gewicht offen' : r.loadG === 0 ? 'ohne Widerstand' : fmtKg(r.loadG)}`
export const fmtTarget = (t: SprintTarget) => `${t.sets > 1 ? `${t.sets}×` : ''}${t.reps}×${metres(t.distanceCm)} m${t.loadG ? ` mit ${fmtKg(t.loadG)}` : ''}${t.timeMs ? `, Ziel ${fmtSec(t.timeMs)} s` : ''}`
