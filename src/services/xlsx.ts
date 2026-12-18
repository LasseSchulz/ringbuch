/**
 * Minimal read-only .xlsx reader (cell texts only, no formulas or formats) without dependencies.
 * Uses the browser's DecompressionStream; the file never leaves the device.
 */
export interface Sheet {
  name: string
  /** Cells by reference, e.g. { A1: 'Übung' }. Empty cells are missing. */
  cells: Record<string, string>
}

const MAX_ENTRY_BYTES = 20_000_000

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_ENTRY_BYTES) throw new Error('Die Excel-Datei ist zu groß.')
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, string>> {
  const v = new DataView(buf)
  let end = buf.byteLength - 22
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('Das ist keine gültige Excel-Datei (.xlsx).')
  const utf8 = new TextDecoder()
  const out = new Map<string, string>()
  let p = v.getUint32(end + 16, true)
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true)
    const size = v.getUint32(p + 20, true)
    const nameLen = v.getUint16(p + 28, true)
    const local = v.getUint32(p + 42, true)
    const name = utf8.decode(new Uint8Array(buf, p + 46, nameLen))
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
    if (!want(name)) continue
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
    const raw = new Uint8Array(buf, start, size)
    out.set(name, utf8.decode(method === 0 ? raw : await inflate(raw)))
  }
  return out
}

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const attr = (tag: string, name: string) => decode(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '')
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('')

export async function readXlsx(buf: ArrayBuffer): Promise<Sheet[]> {
  const files = await unzip(buf, (n) => /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n))
  const wb = files.get('xl/workbook.xml')
  if (!wb) throw new Error('Das ist keine gültige Excel-Datei (.xlsx).')
  const shared = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]))
  const rels = new Map([...(files.get('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\s[^>]*>/g)].map((m) => [attr(m[0], 'Id'), attr(m[0], 'Target')]))
  return [...wb.matchAll(/<sheet\s[^>]*>/g)].map((m) => {
    const target = (rels.get(attr(m[0], 'r:id')) ?? '').replace(/^\/?(xl\/)?/, 'xl/')
    const cells: Record<string, string> = {}
    for (const c of (files.get(target) ?? '').matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = ` ${c[1]}`
      const body = c[2] ?? ''
      const val = body.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      const text = attr(tag, 't') === 's' ? shared[Number(val)] : attr(tag, 't') === 'inlineStr' ? texts(body) : val !== undefined ? decode(val) : ''
      if (text?.trim()) cells[attr(tag, 'r')] = text.trim()
    }
    return { name: attr(m[0], 'name'), cells }
  })
}
