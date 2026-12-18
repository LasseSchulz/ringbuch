/** Builders for synthetic test files. No real athlete data. */
import { deflateRawSync } from 'node:zlib'

/** Minimal zip with deflated entries, enough for the .xlsx reader. */
function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = []
  const dir: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name)
    const raw = Buffer.from(text)
    const data = deflateRawSync(raw)
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0)
    h.writeUInt16LE(8, 8)
    h.writeUInt32LE(data.length, 18)
    h.writeUInt32LE(raw.length, 22)
    h.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(8, 10)
    c.writeUInt32LE(data.length, 20)
    c.writeUInt32LE(raw.length, 24)
    c.writeUInt16LE(n.length, 28)
    c.writeUInt32LE(offset, 42)
    parts.push(h, n, data)
    dir.push(c, n)
    offset += 30 + n.length + data.length
  }
  const d = Buffer.concat(dir)
  const e = Buffer.alloc(22)
  e.writeUInt32LE(0x06054b50, 0)
  e.writeUInt16LE(Object.keys(files).length, 8)
  e.writeUInt16LE(Object.keys(files).length, 10)
  e.writeUInt32LE(d.length, 12)
  e.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, d, e])
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

export function xlsx(sheets: { name: string; cells: Record<string, string> }[]): Buffer {
  const strings = [...new Set(sheets.flatMap((s) => Object.values(s.cells)))]
  const files: Record<string, string> = {
    'xl/workbook.xml': `<workbook><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
    'xl/sharedStrings.xml': `<sst>${strings.map((s) => `<si><r><t xml:space="preserve">${esc(s)}</t></r></si>`).join('')}</sst>`,
  }
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet><sheetData><row>${Object.entries(s.cells).map(([ref, v]) => `<c r="${ref}" s="1" t="s"><v>${strings.indexOf(v)}</v></c>`).join('')}<c r="Z99" s="1"/></row></sheetData></worksheet>`
  })
  return zip(files)
}

export const specialSheet = (name: string) => ({
  name,
  cells: {
    A1: 'Rotationsprogramm', A3: 'Tag 1', E3: 'Tag 2',
    A4: 'Übung', B4: 'Sätze / Wdh.', C4: 'Gewicht', D4: 'Notizen', E4: 'Übung', F4: 'Sätze / Wdh.', G4: 'Gewicht', H4: 'Notizen',
    A5: 'Kabelrotation', B5: '3x 6-8', C5: 'Schwer', D5: 'Langsam & lang', E5: 'Landmine Press', F5: '3x 5/Seite', G5: 'Mittel',
    A7: 'Ergänzende Übungen:', A8: 'Side Bends', B8: '2x 6-8 pro Seite', E10: 'Nicht zu viel machen!',
  },
})

/** Minimal text PDF, A4 portrait, Helvetica. One list of [x, y, text] per page. */
export function textPdf(pages: [number, number, string][][]): Buffer {
  const objs: Buffer[] = []
  const add = (s: string | Buffer) => objs.push(typeof s === 'string' ? Buffer.from(s, 'latin1') : s)
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add(`<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`)
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  pages.forEach((items, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`)
    // "—" is 0x97 in WinAnsi
    const body = Buffer.from(items.map(([x, y, s]) => `BT /F1 8 Tf ${x} ${y} Td (${s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/—/g, '\x97')}) Tj ET`).join('\n'), 'latin1')
    add(Buffer.concat([Buffer.from(`<< /Length ${body.length} >>\nstream\n`), body, Buffer.from('\nendstream')]))
  })
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n')]
  const offsets: number[] = []
  let len = parts[0].length
  objs.forEach((o, i) => {
    offsets.push(len)
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')])
    parts.push(b)
    len += b.length
  })
  parts.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${len}\n%%EOF\n`))
  return Buffer.concat(parts)
}

/** Same layout as a training-science jump report, invented values. */
export const jumpReportPages = (): [number, number, string][][] => [
  [
    [135, 763, 'Testtag 05.10.2026'],
    [28, 700, 'Alle Sprünge am Testtag'],
    [28, 670, 'SJ'], [54, 670, '3 Sprunge'],
    [32, 640, '#'], [82, 640, 'UHRZEIT'], [155, 648, 'FLUGHÖHE (FLUGZEIT)'], [221, 640, 'cm'], [374, 648, 'MAXIMALKRAFT'], [423, 640, 'N'],
    [32, 620, '1'], [71, 620, '10:00:01'], [221, 620, '—'], [408, 620, '2.100'],
    [32, 600, '2'], [71, 600, '10:00:30'], [214, 600, '41,5'], [406, 600, '2.150'],
    [32, 580, '3'], [71, 580, '10:01:00'], [214, 580, '43,0'], [406, 580, '2.200'],
    [32, 560, 'Bestwert'], [214, 560, '43,0'], [406, 560, '2.200'],
    [28, 500, 'DJ'], [50, 500, '30 cm Kasten'], [132, 500, '2 Sprunge'],
    [32, 470, '#'], [72, 470, 'UHRZEIT'], [140, 470, 'KONTAKTZEIT'], [180, 470, 'ms'], [230, 478, 'FLUGHÖHE (FLUGZEIT)'], [320, 470, 'RKI'], [374, 470, 'MAXIMALKRAFT'],
    [32, 450, '1'], [70, 450, '10:05:00'], [169, 450, '200'], [284, 450, '40,0'], [324, 450, '2,00'], [407, 450, '5.000'],
    [32, 430, '2'], [70, 430, '10:06:00'], [169, 430, '160'], [284, 430, '36,0'], [324, 430, '2,25'], [407, 430, '5.100'],
  ],
  [
    [28, 800, 'Einordnung im Verlauf'],
    [28, 770, 'SJ'], [54, 770, '4 frühere Testtage im Vergleich'],
    [32, 740, 'Flughöhe'], [118, 740, '43,0'], [161, 740, '47,0'], [189, 740, '-8,5 %'],
    [32, 728, '(Flugzeit)'], [114, 729, 'Ø 42,3'], [150, 729, '02.02.26'],
  ],
]
