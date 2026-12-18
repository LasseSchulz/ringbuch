/**
 * Recognises a jump diagnostics report (training-science PDF of an Olympic training centre).
 *
 * Used parts of the layout:
 * - "Testtag 02.11.2026"
 * - per jump type a heading "CMJ mit Armeinsatz 5 Sprunge" and a table whose rows start with
 *   attempt number and time; columns are taken from the header row
 * - the comparison table per jump type ("… frühere Testtage im Vergleich") for personal bests
 *
 * Pure function on positioned text (see pdfPlan/extract.ts). Names and other personal details are not read.
 */
import type { JumpAttempt, JumpMetric, JumpReportBest, JumpType } from '@/types/entities'
import type { PdfTextItem } from './pdfPlan/parse'

export interface ParsedJumpTest {
  localDate: string
  type: JumpType
  boxHeightCm: number | null
  attempts: JumpAttempt[]
  reportBests: JumpReportBest[]
}

export interface JumpReport {
  tests: ParsedJumpTest[]
  warnings: string[]
}

interface Line {
  y: number
  items: PdfTextItem[]
  text: string
}

function toLines(items: PdfTextItem[]): Line[] {
  const lines: Line[] = []
  for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const l = lines[lines.length - 1]
    if (l && Math.abs(l.y - it.y) <= 1) l.items.push(it)
    else lines.push({ y: it.y, items: [it], text: '' })
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x)
    l.text = l.items.map((i) => i.str.trim()).join(' ')
  }
  return lines
}

/** "2.801" → 2801, "63,0" → 63, "—" → null, anything else → undefined */
function num(s: string): number | null | undefined {
  const t = s.trim()
  if (/^[—–-]$/.test(t)) return null
  return /^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : undefined
}

function date(s: string): string | null {
  const m = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/)
  return m ? `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null
}

const HEADING = /^(CMJ|SJ|DJ)\b(.*?)(\d+)\s+(Spr[uü]nge?|fr[uü]here Testtage im Vergleich)/i

function heading(text: string): { type: JumpType; box: number | null; kind: 'attempts' | 'history' } | 'unsupported' | null {
  const m = text.match(HEADING)
  if (!m) return null
  const variant = m[2]
  // single-leg variants are different tests and must not be mixed in
  if (/einbeinig|links|rechts/i.test(variant)) return 'unsupported'
  const base = m[1].toUpperCase()
  const box = base === 'DJ' ? variant.match(/(\d+(?:,\d+)?)\s*cm/i) : null
  return {
    type: base === 'CMJ' ? (/mit\s+Arm/i.test(variant) ? 'CMJ_ARMS' : 'CMJ') : (base as 'SJ' | 'DJ'),
    box: box ? Number(box[1].replace(',', '.')) : null,
    kind: /^Spr/i.test(m[4]) ? 'attempts' : 'history',
  }
}

type Col = 'heightCm' | 'contactMs' | 'rsi' | 'heightImpulseCm' | 'maxForceN' | 'relForcePct'

function columnOf(label: string): Col | 'ignore' | null {
  const s = label.replace(/\s+/g, ' ').toUpperCase()
  if (s.includes('KONTAKTZEIT')) return 'contactMs'
  if (s.includes('FLUGZEIT')) return 'heightCm'
  if (s.includes('IMPULS')) return 'heightImpulseCm'
  if (s.includes('RELATIVE')) return 'relForcePct'
  if (s.includes('MAXIMALKRAFT')) return 'maxForceN'
  if (s === 'RKI') return 'rsi'
  if (s.startsWith('RKIMOD')) return 'ignore'
  return null
}

/** Returns null when the PDF is not such a report. */
export function parseJumpReport(pages: PdfTextItem[][]): JumpReport | null {
  const lines = pages.flatMap(toLines)
  const day = lines.map((l) => l.text.match(/Testtag\s+(\d{1,2}\.\d{1,2}\.\d{4})/)).find(Boolean)
  const localDate = day ? date(day[1]) : null
  if (!localDate || !lines.some((l) => heading(l.text))) return null

  const tests: ParsedJumpTest[] = []
  const warnings: string[] = []
  let cur: ReturnType<typeof heading> = null
  let cols: { col: Col | 'ignore'; x: number }[] = []
  const testFor = (h: { type: JumpType; box: number | null }) => tests.find((t) => t.type === h.type && t.boxHeightCm === h.box)

  lines.forEach((l, i) => {
    const h = heading(l.text)
    if (h) {
      cur = h
      cols = []
      if (h === 'unsupported') warnings.push(`„${l.text}“ wurde übersprungen (einbeinige Sprünge werden noch nicht unterstützt).`)
      else if (h.kind === 'attempts' && !testFor(h)) tests.push({ localDate, type: h.type, boxHeightCm: h.box, attempts: [], reportBests: [] })
      return
    }
    if (!cur || cur === 'unsupported') return
    const test = testFor(cur)
    if (!test) return

    if (cur.kind === 'attempts') {
      for (const it of l.items) {
        const col = columnOf(it.str)
        if (col) cols.push({ col, x: it.x })
      }
      if (!/^\d+\s+\d{1,2}:\d{2}:\d{2}/.test(l.text) || cols.length === 0) return
      const order = [...cols].sort((a, b) => a.x - b.x)
      const values = l.items.slice(2).map((it) => num(it.str)).filter((v) => v !== undefined)
      if (values.length !== order.length) {
        warnings.push(`Versuch ${l.items[0].str} (${cur.type}) konnte nicht sicher gelesen werden und fehlt.`)
        return
      }
      const a: JumpAttempt = { heightCm: null, contactMs: null, rsi: null, heightImpulseCm: null, maxForceN: null, relForcePct: null, flagged: /[⚠!]/.test(l.text) }
      order.forEach((c, k) => {
        if (c.col !== 'ignore') a[c.col] = values[k]
      })
      test.attempts.push(a)
      return
    }

    // comparison table: first line "Flughöhe 65,0 71,0 …", a following line carries the date of the best
    const label = l.items[0]?.str.trim()
    const metric: JumpMetric | null =
      label === 'Kontaktzeit' ? 'contact' : label === 'RKI' ? 'rsi' : /^Flugh/.test(label ?? '') && lines.slice(i + 1, i + 4).some((n) => n.y > l.y - 14 && /Flugzeit/.test(n.text)) ? 'height' : null
    if (!metric || test.reportBests.some((b) => b.metric === metric)) return
    const value = num(l.items[2]?.str ?? '')
    const pbX = l.items[2]?.x
    const d = lines.slice(i + 1, i + 4).flatMap((n) => (n.y > l.y - 14 ? n.items : [])).find((it) => /^\d{2}\.\d{2}\.\d{2}$/.test(it.str.trim()) && Math.abs(it.x - pbX) < 25)
    const on = d ? date(d.str) : null
    if (value !== null && value !== undefined && on) test.reportBests.push({ metric, value, localDate: on })
  })
  const found = tests.filter((t) => t.attempts.some((a) => a.heightCm !== null))
  return { tests: found, warnings }
}
