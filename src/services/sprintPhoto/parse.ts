/**
 * Reads the result table of the 1080 Sprint software (SET · NO · DIST · TIME · TOP SPEED · LOAD) from recognised words.
 * Layout known from a photo of the athlete. Several recognition passes vote on every cell; what they
 * do not agree on, or what is physically impossible, is marked for checking instead of being guessed.
 */
export interface OcrWord {
  text: string
  x0: number
  y0: number
  x1: number
  y1: number
}

export type SprintColumn = 'no' | 'dist' | 'time' | 'speed' | 'load'

export interface ParsedRun {
  set: number
  distanceCm: number | null
  timeMs: number | null
  topSpeedMps: number | null
  loadG: number | null
  /** Second value in brackets, e.g. "20,0 (5,0) m · 3,77 (0,74) s". */
  splitDistanceCm: number | null
  splitTimeMs: number | null
  /** Cells the user has to check. */
  check: SprintColumn[]
}

/** Position of the table in the source image: x = a + b·u, y = c + slope·(x − a) + b·v (u, v in layout units). */
export interface Grid {
  a: number
  b: number
  c: number
  slope: number
}

// left edges of the headings in the 1080 software; only the proportions matter
const REF: Record<string, number> = { SET: 80, NO: 144, DIST: 205, TIME: 343, TOP: 481, SPEED: 514, LOAD: 599, MODE: 693 }
export const COLUMNS: Record<SprintColumn, [number, number]> = { no: [128, 180], dist: [190, 325], time: [328, 465], speed: [466, 583], load: [584, 672] }
const STRONG = ['DIST', 'TIME', 'SPEED', 'LOAD']

function distance1(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
}

function headingOf(text: string): string | null {
  const t = text.toUpperCase().replace(/[^A-Z0]/g, '').replace(/0/g, 'O')
  if (t in REF) return t
  if (t === 'TOPSPEED') return 'TOP'
  return STRONG.find((h) => t.length >= 3 && distance1(t, h)) ?? null
}

/** Least squares y = p + q·x */
function fit(pts: [number, number][]): { p: number; q: number } | null {
  const n = pts.length
  const mx = pts.reduce((s, p) => s + p[0], 0) / n
  const my = pts.reduce((s, p) => s + p[1], 0) / n
  const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0)
  if (n < 2 || sxx === 0) return null
  const q = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx
  return { p: my - q * mx, q }
}

/** Finds the heading row. null = this is not the table. */
export function findGrid(words: OcrWord[]): Grid | null {
  const heads = words.flatMap((w) => {
    const h = headingOf(w.text)
    return h ? [{ h, x: w.x0, y: (w.y0 + w.y1) / 2, height: w.y1 - w.y0 }] : []
  })
  let best: { grid: Grid; n: number } | null = null
  for (const s of heads.filter((x) => STRONG.includes(x.h))) {
    // same line: allow about 6° tilt
    const line = new Map<string, (typeof heads)[number]>()
    for (const o of heads) {
      if (Math.abs(o.y - s.y) > s.height * 0.7 + Math.abs(o.x - s.x) * 0.1) continue
      const cur = line.get(o.h)
      if (!cur || Math.abs(o.y - s.y) < Math.abs(cur.y - s.y)) line.set(o.h, o)
    }
    let pts = [...line.values()]
    if (pts.filter((p) => STRONG.includes(p.h)).length < 2) continue
    let fx = fit(pts.map((p) => [REF[p.h], p.x]))
    // drop a word that only looks like a heading
    if (fx && pts.length > 3) {
      const f = fx
      const off = (p: (typeof pts)[number]) => Math.abs(p.x - (f.p + f.q * REF[p.h])) / f.q
      const worst = [...pts].sort((a, b) => off(b) - off(a))[0]
      if (off(worst) > 14) {
        pts = pts.filter((p) => p !== worst)
        fx = fit(pts.map((p) => [REF[p.h], p.x]))
      }
    }
    const fy = fit(pts.map((p) => [p.x, p.y]))
    if (!fx || !fy || fx.q <= 0 || Math.abs(fy.q) > 0.15) continue
    const f = fx
    if (pts.some((p) => Math.abs(p.x - (f.p + f.q * REF[p.h])) / f.q > 16)) continue
    if (!best || pts.length > best.n) best = { grid: { a: fx.p, b: fx.q, c: fy.p + fy.q * fx.p, slope: fy.q }, n: pts.length }
  }
  return best?.grid ?? null
}

export const toLayout = (g: Grid, x: number, y: number) => ({ u: (x - g.a) / g.b, v: (y - g.c - g.slope * (x - g.a)) / g.b })
export const fromLayout = (g: Grid, u: number, v: number) => {
  const x = g.a + g.b * u
  return { x, y: g.c + g.slope * (x - g.a) + g.b * v }
}

interface Reading {
  value: number
  /** Value in brackets. */
  split: number | null
  /** 2 = decimal separator was read, 1 = it was missing and had to be added. */
  weight: number
}

/** "372" with 2 decimals → 3.72; the software always shows a fixed number of decimals. */
function decimal(s: string, decimals: number): { value: number; weight: number } | null {
  const m = s.match(/(\d{1,2})\s?[.,]\s?(\d+)/)
  if (m) return m[2].length === decimals ? { value: Number(`${m[1]}.${m[2]}`), weight: 2 } : null
  const d = s.match(/\d+/)?.[0]
  if (!d || d.length <= decimals || d.length > decimals + 2) return null
  return { value: Number(`${d.slice(0, -decimals)}.${d.slice(-decimals)}`), weight: 1 }
}

const LIMITS: Record<Exclude<SprintColumn, 'no'>, [number, number]> = { dist: [3, 100], time: [0.5, 30], speed: [1, 13], load: [0, 60] }

export function readCell(text: string, col: SprintColumn): Reading | null {
  const t = text.replace(/[Oo](?=[\d.,)]|$)/g, '0').replace(/(?<=[\d(])[lI|](?=[\d.,])/g, '1')
  if (col === 'no') {
    const d = t.match(/^\D*(\d{1,2})\D*$/)?.[1]
    return d && Number(d) > 0 ? { value: Number(d), split: null, weight: 2 } : null
  }
  const [main, rest] = t.split(/[({[]/, 2)
  const hasSplit = rest !== undefined && /\d/.test(rest)
  const r = decimal(main, col === 'load' ? 1 : col === 'dist' ? (hasSplit ? 1 : 2) : 2)
  if (!r || r.value < LIMITS[col][0] || r.value > LIMITS[col][1]) return null
  const split = hasSplit && (col === 'dist' || col === 'time') ? decimal(rest, col === 'dist' ? 1 : 2) : null
  return { value: r.value, split: split && split.value < r.value ? split.value : null, weight: r.weight }
}

export interface LayoutWord {
  text: string
  /** Horizontal range and vertical centre in layout units. */
  u0: number
  u1: number
  v: number
  pass: number
}

const columnOf = (w: LayoutWord): SprintColumn | null => {
  const at = w.u0 + Math.min(6, (w.u1 - w.u0) / 2)
  return (Object.keys(COLUMNS) as SprintColumn[]).find((c) => at >= COLUMNS[c][0] && at < COLUMNS[c][1]) ?? null
}

/** Vertical centres of the table rows. */
export function findRows(words: LayoutWord[]): number[] {
  const cells = words.filter((w) => w.v > 22 && /\d/.test(w.text) && ['dist', 'time', 'speed', 'load'].includes(columnOf(w) ?? '')).sort((a, b) => a.v - b.v)
  const rows: LayoutWord[][] = []
  for (const w of cells) {
    const r = rows[rows.length - 1]
    if (r && w.v - r.reduce((s, x) => s + x.v, 0) / r.length < 11) r.push(w)
    else rows.push([w])
  }
  return rows.filter((r) => new Set(r.map(columnOf)).size >= 2).map((r) => r.reduce((s, x) => s + x.v, 0) / r.length)
}

function vote<T extends number>(values: { value: T; weight: number }[]): { value: T; sure: boolean } | null {
  const sum = new Map<T, number>()
  for (const r of values) sum.set(r.value, (sum.get(r.value) ?? 0) + r.weight)
  const ranked = [...sum.entries()].sort((a, b) => b[1] - a[1])
  if (!ranked.length) return null
  return { value: ranked[0][0], sure: ranked[0][1] >= 3 && ranked[0][1] >= 2 * (ranked[1]?.[1] ?? 0) }
}

const times = (v: number | null, f: number) => (v === null ? null : Math.round(v * f))

export function parseRuns(words: LayoutWord[], rows: number[], poor = false): ParsedRun[] {
  const runs: (ParsedRun & { no: number | null })[] = []
  const passes = [...new Set(words.map((w) => w.pass))]
  for (const v of rows) {
    const cell = (col: SprintColumn) =>
      passes.flatMap((p) => {
        const text = words.filter((w) => w.pass === p && Math.abs(w.v - v) < 11 && columnOf(w) === col).sort((a, b) => a.u0 - b.u0).map((w) => w.text).join(' ')
        const r = text ? readCell(text, col) : null
        return r ? [r] : []
      })
    const check: SprintColumn[] = []
    const pick = (col: SprintColumn) => {
      const all = cell(col)
      const r = vote(all)
      if (!r?.sure && col !== 'no') check.push(col)
      const split = r && vote(all.filter((x) => x.value === r.value && x.split !== null).map((x) => ({ value: x.split!, weight: x.weight })))
      return { value: r?.value ?? null, split: split?.value ?? null }
    }
    const [no, dist, time, speed, load] = (['no', 'dist', 'time', 'speed', 'load'] as const).map(pick)
    if (dist.value === null && time.value === null) continue
    // The fastest moment can never be slower than the average of the whole run.
    if (dist.value !== null && time.value !== null) {
      const avg = dist.value / time.value
      if (avg > 12 || avg < 1) check.push('time')
      else if (speed.value !== null && speed.value < avg * 0.98) check.push('time', 'speed')
    }
    const both = dist.split !== null && time.split !== null
    runs.push({
      no: no.value, set: 1, distanceCm: times(dist.value, 100), timeMs: times(time.value, 1000), topSpeedMps: speed.value, loadG: times(load.value, 1000),
      splitDistanceCm: both ? times(dist.split, 100) : null, splitTimeMs: both ? times(time.split, 1000) : null, check: [...new Set(check)],
    })
  }
  // A blurred photo: do not trust the cells that happen to agree either.
  const unsure = runs.reduce((n, r) => n + r.check.length, 0)
  if (poor || unsure > runs.length) for (const r of runs) r.check = ['dist', 'time', 'speed', 'load']
  let set = 1
  return runs.map(({ no, ...r }, i) => {
    const before = runs[i - 1]?.no ?? null
    // numbering starts again: next set
    if (i > 0 && no === 1 && before !== null && before > 1) set++
    return { ...r, set }
  })
}
