/** Photo of the 1080 Sprint results → runs. Everything happens on the device, the photo is neither sent nor stored. */
import type { Worker } from 'tesseract.js'
import { cut, flatten, toGray, viewToSource, type Gray, type View } from './image'
import { COLUMNS, findGrid, findRows, fromLayout, parseRuns, toLayout, type Grid, type LayoutWord, type OcrWord, type ParsedRun, type SprintColumn } from './parse'

const MAX_SIDE = 4200
const DIGITS = '0123456789,.()'

let worker: Promise<Worker> | null = null
async function startWorker(): Promise<Worker> {
  const [{ createWorker, OEM }, workerUrl, coreUrl, langUrl] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
    import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'),
  ])
  const abs = (u: string) => new URL(u, document.baseURI).href
  // The library appends "/eng.traineddata.gz" to langPath; behind a "?" our own hashed file name stays valid.
  return createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: abs(workerUrl.default), corePath: abs(coreUrl.default), langPath: `${abs(langUrl.default)}?`, workerBlobURL: false, cacheMethod: 'none',
  })
}

async function loadGray(file: Blob): Promise<Gray> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k)
    c.height = Math.round(img.naturalHeight * k)
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Bild konnte nicht geöffnet werden')
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const g = toGray(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)
    c.width = c.height = 0 // iOS frees canvas memory late otherwise
    return g
  } catch (e) {
    throw new Error('Das Bild konnte nicht geöffnet werden. Nimm ein JPG oder PNG.', { cause: e })
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function toBlob(g: Gray): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = g.w
  c.height = g.h
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(g.w, g.h)
  for (let i = 0, p = 0; i < g.data.length; i++, p += 4) {
    img.data[p] = img.data[p + 1] = img.data[p + 2] = g.data[i]
    img.data[p + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
  c.width = c.height = 0
  if (!b) throw new Error('Bild konnte nicht verarbeitet werden')
  return b
}

/** Words with positions in the source image. */
async function recognize(w: Worker, src: Gray, view: View, mode: string, whitelist = ''): Promise<OcrWord[]> {
  await w.setParameters({ tessedit_pageseg_mode: mode as never, tessedit_char_whitelist: whitelist })
  const img = flatten(cut(src, view), Math.round(24 * Math.max(1, view.scale)))
  const { data } = await w.recognize(await toBlob(img), {}, { blocks: true, text: false })
  return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words))).map((x) => {
    const a = viewToSource(view, x.bbox.x0, x.bbox.y0)
    const b = viewToSource(view, x.bbox.x1, x.bbox.y1)
    return { text: x.text, x0: a.x, y0: a.y, x1: b.x, y1: b.y }
  })
}

const toLayoutWords = (g: Grid, words: OcrWord[], pass: number): LayoutWord[] =>
  words.map((w) => {
    const y = (w.y0 + w.y1) / 2
    return { text: w.text, u0: toLayout(g, w.x0, y).u, u1: toLayout(g, w.x1, y).u, v: toLayout(g, (w.x0 + w.x1) / 2, y).v, pass }
  })

/** Part of the table as a view with a fixed text size. */
function tableView(g: Grid, u0: number, u1: number, v0: number, v1: number, pxPerUnit: number): View {
  const p = fromLayout(g, u0, v0)
  return { x: p.x, y: p.y, w: (u1 - u0) * g.b, h: (v1 - v0) * g.b, scale: pxPerUnit / g.b, slope: g.slope }
}

export async function readSprintPhoto(file: Blob, onProgress: (share: number) => void = () => undefined): Promise<ParsedRun[]> {
  const src = await loadGray(file)
  worker ??= startWorker().catch((e) => {
    worker = null
    throw new Error('Die Texterkennung konnte nicht geladen werden. Beim ersten Mal braucht sie Internet.', { cause: e })
  })
  const w = await worker
  onProgress(0.2)

  // 1. find the heading of the table, at different sizes because the distance to the screen varies
  let grid: Grid | null = null
  for (const width of [1900, 2800, 1300]) {
    const full: View = { x: 0, y: 0, w: src.w, h: src.h, scale: width / src.w, slope: 0 }
    grid = findGrid(await recognize(w, src, full, '11')) ?? findGrid(await recognize(w, src, full, '6'))
    if (grid) break
  }
  onProgress(0.45)
  if (!grid) return []

  // 2. read the table straightened and large, in several ways
  const bottom = Math.min(700, (src.h - grid.c) / grid.b)
  const words: LayoutWord[] = []
  let pass = 0
  const passes: [number, string][] = [[2.6, '6'], [3, '4'], [2.2, '11'], [3, '11']]
  for (const [px, mode] of passes) {
    words.push(...toLayoutWords(grid, await recognize(w, src, tableView(grid, 60, 680, -18, bottom, px), mode), pass++))
    onProgress(0.45 + 0.07 * pass)
  }
  const rows = findRows(words).slice(0, 40)

  // 3. every cell on its own, digits only
  for (const [i, v] of rows.entries()) {
    for (const col of Object.keys(COLUMNS) as SprintColumn[]) {
      const [u0, u1] = COLUMNS[col]
      const cell = await recognize(w, src, tableView(grid, u0 - 4, u1 - 2, v - 12, v + 12, 3.2), '7', DIGITS)
      const text = cell.map((x) => x.text).join(' ')
      if (text) words.push({ text, u0: u0 + 2, u1: u0 + 12, v, pass })
    }
    onProgress(0.73 + (0.27 * (i + 1)) / rows.length)
  }
  // b = source pixels per layout unit; below that the digits are only a few pixels wide
  return parseRuns(words, rows, grid.b < 0.62)
}

/** Frees the memory of the text recognition. */
export async function stopSprintPhoto(): Promise<void> {
  const w = worker
  worker = null
  await (await w?.catch(() => null))?.terminate()
}
