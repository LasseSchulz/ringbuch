import { summarizeReps } from '@/analytics/strength'
import { parseDecimal } from '@/utils/units'

/** reps = velocity of every repetition, mean = only the set mean, off = no sensor */
export type VelocityMode = 'reps' | 'mean' | 'off'

export interface SetFields {
  kg: string
  reps: string
  /** Default 'mean' (fields vel and vl). */
  mode?: VelocityMode
  repVels?: string[]
  vel: string
  vl: string
}

export type SetFieldErrors = Partial<Record<'kg' | 'reps' | 'vel' | 'vl' | 'repVels', string>>

export interface ParsedSet {
  loadG: number
  reps: number
  repVelocitiesMps: (number | null)[] | null
  meanVelocityMps: number | null
  velocityLossPct: number | null
}

/**
 * Formats one velocity box while typing. The sensor shows two decimals, so three digits are enough:
 * "072" → "0,72". `done` tells the form to jump to the next box.
 */
export function typeVelocity(raw: string): { text: string; done: boolean } {
  const s = raw.replace(/\./g, ',').replace(/[^\d,]/g, '')
  if (/^\d{3}$/.test(s)) return { text: `${s[0]},${s.slice(1)}`, done: true }
  if (/^,\d*$/.test(s)) return { text: `0${s.slice(0, 3)}`, done: s.length >= 3 }
  const m = s.match(/^(\d),(\d{0,2})/)
  if (m) return { text: m[0], done: m[2].length === 2 }
  return { text: s.slice(0, 2), done: false }
}

const badVelocity = (v: number | null | undefined) => v === undefined || (v !== null && (v <= 0 || v > 5))

/**
 * Velocities of the first `count` boxes; empty boxes are null ("not captured"). undefined = invalid entry.
 * Digits without a comma are an unfinished entry ("04" on the way to 0,42) and never read as 4 m/s.
 */
export function parseRepVelocities(texts: string[], count: number): (number | null)[] | undefined {
  const vs = Array.from({ length: count }, (_, i) => {
    const t = (texts[i] ?? '').trim()
    return t !== '' && !/[.,]\d/.test(t) ? undefined : parseDecimal(t)
  })
  return vs.some(badVelocity) ? undefined : (vs as (number | null)[])
}

/** Validates the text fields of a set entry. All velocity values are optional. */
export function parseSetFields(f: SetFields): { ok: true; value: ParsedSet; errors: SetFieldErrors } | { ok: false; errors: SetFieldErrors } {
  const mode = f.mode ?? 'mean'
  const errors: SetFieldErrors = {}
  const kg = parseDecimal(f.kg)
  if (kg === null) errors.kg = 'Gewicht fehlt'
  else if (kg === undefined || kg > 500) errors.kg = 'Gewicht 0–500 kg'
  const reps = Number(f.reps)
  if (f.reps.trim() === '') errors.reps = 'Wdh. fehlt'
  else if (!Number.isInteger(reps) || reps < 1 || reps > 100) errors.reps = '1–100'

  let repVs: (number | null)[] | null = null
  let mean: number | null = null
  let loss: number | null = null
  if (mode === 'reps' && !errors.reps) {
    const vs = parseRepVelocities(f.repVels ?? [], reps)
    if (!vs) errors.repVels = 'Wert unvollständig: 3 Ziffern tippen, z. B. 072 für 0,72'
    else if (vs.some((v) => v !== null)) {
      const s = summarizeReps(vs)
      repVs = vs
      mean = s.mean
      loss = s.lossPct
    }
  } else if (mode === 'mean') {
    const vel = parseDecimal(f.vel)
    if (badVelocity(vel)) errors.vel = '0,01–5,00 m/s'
    const vl = parseDecimal(f.vl)
    if (vl === undefined || (vl !== null && vl > 100)) errors.vl = '0–100 %'
    mean = vel == null ? null : Math.round(vel * 100) / 100
    loss = vl == null ? null : Math.round(vl * 10) / 10
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return { ok: true, errors, value: { loadG: Math.round((kg as number) * 1000), reps, repVelocitiesMps: repVs, meanVelocityMps: mean, velocityLossPct: loss } }
}
