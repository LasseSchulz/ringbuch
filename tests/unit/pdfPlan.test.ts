import { describe, expect, it } from 'vitest'
import { guessCategory, isoWeekMonday, normalizeTechnique, parsePlanPage, type PdfTextItem } from '@/services/pdfPlan/parse'

// Synthetic plan table in PDF coordinates (y grows upwards), modelled on an Excel export.
const B = 'bold'
const R = 'regular'
const colX = [52, 157, 261, 365, 470, 574, 679]
const days = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
function table(cols: Record<number, [string, string, number][]>, extra: PdfTextItem[] = []): PdfTextItem[] {
  const items: PdfTextItem[] = [
    { str: 'Max Mustermann (Verein)', x: 52, y: 532, width: 80, font: R },
    { str: 'KW: 48-53', x: 679, y: 532, width: 28, font: R },
    ...days.map((d, i) => ({ str: d, x: colX[i], y: 522, width: 25, font: B })),
    ...extra,
  ]
  for (const [col, lines] of Object.entries(cols)) for (const [str, font, y] of lines) items.push({ str, x: colX[Number(col)] + 20, y, width: 60, font })
  return items
}

const monday: [string, string, number][] = [
  ['Einlaufen', B, 513],
  ['Hürdenkoordination', B, 496],
  ['Stöße', B, 477],
  ['1x5 Stand + 7,26kg', R, 459],
  ['1x5 5/4-Gehend + 7,26kg', R, 450],
  ['4x5 + 6/4-Sprung+ 6,8kg', R, 441],
  ['Maximalkraft', B, 401],
  ['Reißen 4x3', R, 383],
  ['(1,2m/s - VL: 20%)', R, 374],
  ['Kniebeuge', R, 357],
  ['Ausheben', R, 348],
  ['je 4x8', R, 330],
  ['(0,70 m/s - VL: 30%)', R, 321],
  ['Sprünge', B, 297],
  ['Box-Jumps beidbeinig', R, 279],
  ['5x5', R, 270],
]
const wednesday: [string, string, number][] = [
  ['Hantelzirkel', B, 513],
  ['Bankdruck breit', R, 495],
  ['Frontkniebeuge', R, 486],
  ['je 3x12', R, 468],
  ['Sprint', B, 450],
  ['2x3x20m + 5kg', R, 432],
  ['(WP: 4\' / SP: 6\')', R, 423],
]

describe('PDF plan parser', () => {
  const p = parsePlanPage(table({ 0: monday, 2: wednesday, 6: [['frei', B, 380]] }), { fileName: 'Plan_2026_KW48-53.pdf', fallbackYear: 2025, fallbackStart: '2026-01-05' })!

  it('reads weeks and year (also across the year end)', () => {
    expect(p.name).toBe('KW 48–53/2026')
    expect(p.startDate).toBe('2026-11-23')
    expect(p.endDate).toBe('2027-01-03')
    expect(p.warnings).toEqual([])
  })
  it('never takes over the name line above the table', () => {
    expect(JSON.stringify(p)).not.toContain('Mustermann')
  })
  it('splits stacked titles into separate blocks', () => {
    expect(p.days[0].blocks.map((b) => [b.kind, b.title])).toEqual([
      ['note', 'Einlaufen'], ['note', 'Hürdenkoordination'], ['throw', 'Stöße'], ['strength', 'Maximalkraft'], ['note', 'Sprünge'],
    ])
  })
  it('recognises throw series and normalises technique names', () => {
    expect(p.days[0].blocks[2].throws).toEqual([
      { sets: 1, reps: 5, technique: 'Standstoß', shotWeightKg: 7.26 },
      { sets: 1, reps: 5, technique: '5/4-Gehen', shotWeightKg: 7.26 },
      { sets: 4, reps: 5, technique: '6/4-Sprung', shotWeightKg: 6.8 },
    ])
  })
  it('recognises exercises, shared sets ("je") and velocity targets', () => {
    expect(p.days[0].blocks[3].strength).toEqual([
      { exercise: 'Reißen', category: 'olympic', sets: 4, reps: 3, targetVelocityMps: 1.2, velocityLossPct: 20 },
      { exercise: 'Kniebeuge', category: 'squat', sets: 4, reps: 8, targetVelocityMps: 0.7, velocityLossPct: 30 },
      { exercise: 'Ausheben', category: 'hinge', sets: 4, reps: 8, targetVelocityMps: 0.7, velocityLossPct: 30 },
    ])
  })
  it('keeps everything else as text, nothing is dropped', () => {
    expect(p.days[0].blocks[4]).toEqual({ title: 'Sprünge', kind: 'note', text: 'Box-Jumps beidbeinig\n5x5' })
    expect(p.days[2].blocks[1]).toEqual({ title: 'Sprint', kind: 'note', text: '2x3x20m + 5kg\n(WP: 4\' / SP: 6\')' })
  })
  it('circuits without targets become strength blocks when titled as such', () => {
    expect(p.days[2].blocks[0].kind).toBe('strength')
    expect(p.days[2].blocks[0].strength?.map((s) => [s.exercise, s.sets, s.reps, s.targetVelocityMps])).toEqual([['Bankdruck breit', 3, 12, undefined], ['Frontkniebeuge', 3, 12, undefined]])
  })
  it('rest days stay empty', () => {
    expect(p.days[6].blocks).toEqual([])
    expect(p.days[1].blocks).toEqual([])
  })
  it('warns when no year in the file name and when weeks are missing', () => {
    const noYear = parsePlanPage(table({ 0: monday }), { fileName: 'plan.pdf', fallbackYear: 2027, fallbackStart: '2027-01-04' })!
    expect(noYear.startDate).toBe('2027-11-29')
    expect(noYear.warnings[0]).toMatch(/Jahr/)
    const noKw = parsePlanPage(table({ 0: monday }).filter((i) => !i.str.startsWith('KW')), { fileName: 'plan.pdf', fallbackYear: 2027, fallbackStart: '2027-01-04' })!
    expect(noKw.startDate).toBe('2027-01-04')
    expect(noKw.warnings[0]).toMatch(/Kalenderwochen/)
  })
  it('returns null for pages without a weekday table', () => {
    expect(parsePlanPage([{ str: 'Hallo', x: 1, y: 1, width: 10, font: R }], { fileName: 'x.pdf', fallbackYear: 2026, fallbackStart: '2026-01-05' })).toBeNull()
  })
})

describe('helpers', () => {
  it('ISO week Monday', () => {
    expect(isoWeekMonday(2026, 1)).toBe('2025-12-29')
    expect(isoWeekMonday(2026, 53)).toBe('2026-12-28')
    expect(isoWeekMonday(2027, 1)).toBe('2027-01-04')
  })
  it('technique and category guesses', () => {
    expect(normalizeTechnique('Stand')).toBe('Standstoß')
    expect(normalizeTechnique('5/4-Gehend')).toBe('5/4-Gehen')
    expect(normalizeTechnique('6/4-Stütz')).toBe('6/4-Stütz')
    expect(guessCategory('Bankzug')).toBe('pull')
    expect(guessCategory('Schwungdrücken')).toBe('press')
    expect(guessCategory('Reißkniebeuge')).toBe('squat')
    expect(guessCategory('Hantelsprünge')).toBe('other')
  })
})
