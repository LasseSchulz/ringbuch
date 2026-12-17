/**
 * Recognises a weekly training plan laid out as a table (columns Montag … Sonntag) in a PDF.
 *
 * Expected layout (typical coach plans exported from Excel):
 * - a header row with the weekday names, optionally "KW: 42-47" somewhere above it
 * - in each day column: bold block titles ("Stöße", "Maximalkraft", …) followed by regular lines
 *
 * Recognised lines (everything else is kept as free text of its block, nothing is dropped):
 * - throws:    "1x5 Stand + 7,26kg", "4x5 + 6/4-Sprung+ 6,8kg"
 * - strength:  "Reißen 4x3", "Kniebeuge" + "je 4x8", targets "(0,70 m/s - VL: 30%)"
 *
 * The result is a draft; the user checks it in a preview before anything is saved.
 * Pure function – no PDF library here (see extract.ts), so it is unit-testable.
 */
import type { PlanFile } from '@/services/planFile'
import type { ExerciseCategory } from '@/types/entities'

export interface PdfTextItem {
  str: string
  x: number
  y: number
  width: number
  /** Font id from the PDF; used to tell bold titles from body text. */
  font: string
}

type FileBlock = PlanFile['plans'][number]['days'][number]['blocks'][number]
export type ParsedPlan = PlanFile['plans'][number] & { warnings: string[] }

const WEEKDAYS = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag']

const num = (s: string) => Number(s.replace(',', '.'))

/** Spelling variants in coach plans → technique labels used in the app. */
const TECHNIQUE_ALIASES: Record<string, string> = {
  stand: 'Standstoß',
  standstoß: 'Standstoß',
  'aus dem stand': 'Standstoß',
  angleiten: 'Angleiten',
  drehstoß: 'Drehstoß',
  drehung: 'Drehstoß',
}

export function normalizeTechnique(raw: string): string {
  const t = raw.trim().replace(/\s+/g, ' ')
  const alias = TECHNIQUE_ALIASES[t.toLocaleLowerCase('de-DE')]
  if (alias) return alias
  // "5/4-Gehend" and "5/4-Gehen" are the same drill
  return t.replace(/(\d\/\d-Gehen)d\b/i, '$1')
}

export function guessCategory(name: string): ExerciseCategory {
  const n = name.toLocaleLowerCase('de-DE')
  if (/zug|rudern|klimmzug/.test(n)) return 'pull'
  if (/reiß|reiss|umsetz|stoßen|anreiß/.test(n) && !/kniebeuge/.test(n)) return 'olympic'
  if (/kniebeuge|hocke|squat|ausfallschritt/.test(n)) return 'squat'
  if (/ausheben|kreuzheben|hip|rumän/.test(n)) return 'hinge'
  if (/drück|druck|bank|presse|press/.test(n)) return 'press'
  return 'other'
}

const THROW_RE = /^(\d+)\s*x\s*(\d+)\s*\+?\s*(.*?)\s*\+\s*(\d+(?:[.,]\d+)?)\s*kg$/i
const EX_SETS_RE = /^(.*\D)\s+(\d+)\s*x\s*(\d+)$/i
const JE_RE = /^je\s+(\d+)\s*x\s*(\d+)$/i
const TARGET_RE = /^\(?\s*(\d+(?:[.,]\d+)?)\s*m\/s\s*(?:[-–]\s*VL\s*:?\s*(\d+(?:[.,]\d+)?)\s*%)?\s*\)?$/i

interface Line {
  text: string
  bold: boolean
  y: number
}

type StrengthRow = NonNullable<FileBlock['strength']>[number]

function strengthFrom(lines: string[]): { items: StrengthRow[]; rest: string[]; targets: number } {
  const items: StrengthRow[] = []
  const rest: string[] = []
  let group: StrengthRow[] = []
  let pending: string[] = []
  let targets = 0
  const mk = (exercise: string, sets: number, reps: number): StrengthRow => ({ exercise: exercise.trim(), category: guessCategory(exercise), sets, reps })
  for (const line of lines) {
    let m: RegExpMatchArray | null
    if ((m = line.match(JE_RE))) {
      if (pending.length === 0) rest.push(line)
      for (const p of pending) {
        const it = mk(p, Number(m[1]), Number(m[2]))
        items.push(it)
        group.push(it)
      }
      pending = []
    } else if ((m = line.match(TARGET_RE))) {
      targets++
      if (group.length === 0) rest.push(line)
      for (const it of group) {
        it.targetVelocityMps = num(m[1])
        if (m[2]) it.velocityLossPct = num(m[2])
      }
      group = []
    } else if ((m = line.match(EX_SETS_RE)) && /[a-zäöüß]/i.test(m[1])) {
      rest.push(...pending)
      pending = []
      const it = mk(m[1], Number(m[2]), Number(m[3]))
      items.push(it)
      group.push(it)
    } else if (!/\d/.test(line) && line.length <= 40) {
      pending.push(line)
    } else {
      rest.push(line)
    }
  }
  rest.push(...pending)
  return { items, rest, targets }
}

function buildBlock(rawTitle: string, lines: string[]): FileBlock | null {
  const title = rawTitle.slice(0, 80)
  const b = buildBlockInner(title, lines)
  if (b?.text && b.text.length > 1000) b.text = b.text.slice(0, 1000)
  return b
}

function buildBlockInner(title: string, lines: string[]): FileBlock | null {
  if (/^frei$/i.test(title) && lines.length === 0) return null
  if (/st(ö|oe)(ß|ss)e/i.test(title)) {
    const throws: NonNullable<FileBlock['throws']> = []
    const rest: string[] = []
    for (const l of lines) {
      const m = l.match(THROW_RE)
      if (m && m[3].trim()) throws.push({ sets: Number(m[1]), reps: Number(m[2]), technique: normalizeTechnique(m[3]), shotWeightKg: num(m[4]) })
      else rest.push(l)
    }
    if (throws.length) return { title, kind: 'throw', throws, text: rest.join('\n') || null }
  }
  const s = strengthFrom(lines)
  if (s.items.length && (s.targets > 0 || /kraft|hantel/i.test(title))) {
    return { title, kind: 'strength', strength: s.items, text: s.rest.join('\n') || null }
  }
  return { title, kind: 'note', text: lines.join('\n') || null }
}

/** Monday of ISO week `week` in ISO year `year` as YYYY-MM-DD. */
export function isoWeekMonday(year: number, week: number): string {
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const dow = jan4.getUTCDay() || 7
  const monday = new Date(jan4.getTime() + ((1 - dow) + (week - 1) * 7) * 86400000)
  return monday.toISOString().slice(0, 10)
}

function addDays(d: string, n: number): string {
  return new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10)
}

/**
 * Parses the text items of one PDF page. Returns null when no weekday table is found.
 * `fallbackYear` is used when the file name contains no year.
 */
export function parsePlanPage(items: PdfTextItem[], opts: { fileName: string; fallbackYear: number; fallbackStart: string }): ParsedPlan | null {
  const clean = items.map((i) => ({ ...i, str: i.str.replace(/\s+/g, ' ').trim() })).filter((i) => i.str)
  // header row: the weekday names
  const headers = WEEKDAYS.map((d) => clean.filter((i) => i.str.toLocaleLowerCase('de-DE') === d).sort((a, b) => b.y - a.y)[0])
  if (headers.filter(Boolean).length < 5) return null
  const present = headers.map((h, i) => (h ? { i, x: h.x, y: h.y, font: h.font } : null)).filter((h): h is NonNullable<typeof h> => !!h)
  const headerY = Math.max(...present.map((h) => h.y))
  const boldFont = mostCommon(present.map((h) => h.font))
  const warnings: string[] = []

  // week range + year
  const kw = clean.map((i) => i.str.match(/KW\s*:?\s*(\d{1,2})\s*[-–]\s*(\d{1,2})/i)).find(Boolean)
  const yearInName = opts.fileName.match(/(20\d\d)/)
  const year = yearInName ? Number(yearInName[1]) : opts.fallbackYear
  let startDate = opts.fallbackStart
  let endDate = addDays(opts.fallbackStart, 41)
  let name = opts.fileName.replace(/\.pdf$/i, '')
  if (kw) {
    const a = Number(kw[1])
    const b = Number(kw[2])
    startDate = isoWeekMonday(year, a)
    endDate = addDays(isoWeekMonday(b < a ? year + 1 : year, b), 6)
    name = `KW ${a}–${b}/${year}`
    if (!yearInName) warnings.push(`Jahr nicht im Dateinamen gefunden – ${year} angenommen. Bitte prüfen.`)
  } else {
    warnings.push('Keine Kalenderwochen („KW: …“) gefunden – Zeitraum bitte selbst eintragen.')
  }

  // assign body items to day columns
  const bounds = present.map((h, k) => ({ weekday: h.i + 1, from: h.x - 4, to: k + 1 < present.length ? present[k + 1].x - 4 : Infinity }))
  const body = clean.filter((i) => i.y < headerY - 2)
  const days: ParsedPlan['days'] = []
  for (const col of bounds) {
    const its = body.filter((i) => {
      const cx = i.x + i.width / 2
      return cx >= col.from && cx < col.to
    })
    // merge items on the same baseline into lines (top to bottom)
    its.sort((a, b) => b.y - a.y || a.x - b.x)
    const lines: Line[] = []
    let lastY = Infinity
    for (const it of its) {
      if (Math.abs(it.y - lastY) <= 2 && lines.length) {
        const l = lines[lines.length - 1]
        l.text = `${l.text} ${it.str}`
        l.bold = l.bold && it.font === boldFont
      } else {
        lines.push({ text: it.str, bold: it.font === boldFont, y: it.y })
        lastY = it.y
      }
    }
    // split into blocks at bold titles (consecutive bold lines form one title)
    const blocks: FileBlock[] = []
    let title: string | null = null
    let bodyLines: string[] = []
    const flush = () => {
      if (title !== null) {
        const b = buildBlock(title, bodyLines)
        if (b) blocks.push(b)
      } else if (bodyLines.length && !(bodyLines.length === 1 && /^frei$/i.test(bodyLines[0]))) {
        blocks.push({ title: 'Notiz', kind: 'note', text: bodyLines.join('\n') })
      }
      title = null
      bodyLines = []
    }
    // A bold line directly below another (normal line spacing) continues a wrapped title;
    // a larger gap means a new table cell, i.e. a new block.
    const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b)
    const lineGap = gaps.find((g) => g >= 3) ?? 10
    let prevBold = false
    let prevY = Infinity
    for (const l of lines) {
      if (l.bold) {
        if (prevBold && title !== null && bodyLines.length === 0 && prevY - l.y <= lineGap * 1.3) title = `${title} ${l.text}`
        else {
          flush()
          title = l.text
        }
      } else bodyLines.push(l.text)
      prevBold = l.bold
      prevY = l.y
    }
    flush()
    days.push({ weekday: col.weekday, blocks })
  }
  if (days.every((d) => d.blocks.length === 0)) return null
  if (boldFont === undefined || new Set(clean.map((i) => i.font)).size < 2) {
    warnings.push('Überschriften ließen sich nicht sicher erkennen – Blöcke bitte prüfen.')
  }
  return { name, startDate, endDate, notes: `Aus PDF importiert: ${opts.fileName}`, days, warnings }
}

function mostCommon<T>(xs: T[]): T | undefined {
  const m = new Map<T, number>()
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}
