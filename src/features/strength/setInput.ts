import { parseDecimal } from '@/utils/units'

export interface SetFields {
  kg: string
  reps: string
  vel: string
  vl: string
}

export type SetFieldErrors = Partial<Record<keyof SetFields, string>>

export interface ParsedSet {
  loadG: number
  reps: number
  meanVelocityMps: number | null
  velocityLossPct: number | null
}

/** Validates the text fields of a set entry. Velocity and velocity loss are optional. */
export function parseSetFields(f: SetFields): { ok: true; value: ParsedSet; errors: SetFieldErrors } | { ok: false; errors: SetFieldErrors } {
  const errors: SetFieldErrors = {}
  const kg = parseDecimal(f.kg)
  if (kg === null) errors.kg = 'Gewicht fehlt'
  else if (kg === undefined || kg > 500) errors.kg = 'Gewicht 0–500 kg'
  const reps = Number(f.reps)
  if (f.reps.trim() === '') errors.reps = 'Wdh. fehlt'
  else if (!Number.isInteger(reps) || reps < 1 || reps > 100) errors.reps = '1–100'
  const vel = parseDecimal(f.vel)
  if (vel === undefined || (vel !== null && (vel <= 0 || vel > 5))) errors.vel = '0,01–5,00 m/s'
  const vl = parseDecimal(f.vl)
  if (vl === undefined || (vl !== null && vl > 100)) errors.vl = '0–100 %'
  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return {
    ok: true,
    errors,
    value: {
      loadG: Math.round((kg as number) * 1000),
      reps,
      meanVelocityMps: vel === null ? null : Math.round((vel as number) * 100) / 100,
      velocityLossPct: vl === null ? null : Math.round((vl as number) * 10) / 10,
    },
  }
}
