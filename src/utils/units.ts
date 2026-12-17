/**
 * Unit conversion, parsing and formatting. Storage units: centimetres and grams (integers).
 */

export const MIN_DISTANCE_CM = 50
export const MAX_DISTANCE_CM = 3000

export type ParseResult = { ok: true; cm: number } | { ok: false; error: string }

/**
 * Parses a distance typed by the athlete. Accepts "18,42", "18.42", "18,4", "18" and an optional "m".
 * Rounds to whole centimetres. Rejects more than 2 decimals, thousand separators and implausible values.
 */
export function parseDistance(input: string): ParseResult {
  const s = input.trim().replace(/\s+/g, '').replace(/m$/i, '')
  if (s === '') return { ok: false, error: 'Bitte eine Weite eingeben.' }
  if (!/^\d{1,2}([.,]\d{1,2})?$/.test(s)) return { ok: false, error: 'Format: z. B. 18,42' }
  const [whole, frac = ''] = s.split(/[.,]/)
  const cm = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  if (cm < MIN_DISTANCE_CM || cm > MAX_DISTANCE_CM) {
    return { ok: false, error: `Weite muss zwischen ${MIN_DISTANCE_CM / 100} und ${MAX_DISTANCE_CM / 100} m liegen.` }
  }
  return { ok: true, cm }
}

const nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const nf1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const nfW = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 })

/** 1842 → "18,42". Accepts fractional cm (averages) and rounds to 2 decimals in metres. */
export function fmtM(cm: number | null | undefined): string {
  if (cm === null || cm === undefined || !Number.isFinite(cm)) return '–'
  return nf2.format(cm / 100)
}

export function fmtMUnit(cm: number | null | undefined): string {
  const s = fmtM(cm)
  return s === '–' ? s : `${s} m`
}

/** Signed difference in cm, e.g. "+24 cm". */
export function fmtDeltaCm(cm: number | null | undefined): string {
  if (cm === null || cm === undefined || !Number.isFinite(cm)) return '–'
  const r = Math.round(cm)
  return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r)} cm`
}

/** 7260 → "7,26 kg", 8000 → "8 kg". */
export function fmtKg(g: number): string {
  return `${nfW.format(g / 1000)} kg`
}

export function parseKg(input: string): number | null {
  const s = input.trim().replace(',', '.').replace(/kg$/i, '').trim()
  if (!/^\d{1,2}(\.\d{1,3})?$/.test(s)) return null
  const g = Math.round(Number(s) * 1000)
  return g >= 1000 && g <= 30000 ? g : null
}

export function fmtPct(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–'
  return `${(digits === 1 ? nf1 : digits === 2 ? nf2 : nf0).format(v)} %`
}

export function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–'
  return (digits === 1 ? nf1 : digits === 2 ? nf2 : nf0).format(v)
}
