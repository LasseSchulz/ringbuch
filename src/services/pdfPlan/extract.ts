/**
 * Reads the text (with positions) of a PDF in the browser with Mozilla pdf.js.
 * Everything happens on the device – the file is never uploaded anywhere.
 * pdf.js is loaded on demand so it does not slow down app start.
 */
import type { PdfTextItem } from './parse'

export async function extractPdfPages(file: File): Promise<PdfTextItem[][]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0 })
  const doc = await task.promise
  try {
    const pages: PdfTextItem[][] = []
    for (let p = 1; p <= Math.min(doc.numPages, 20); p++) {
      const page = await doc.getPage(p)
      const tc = await page.getTextContent()
      const items: PdfTextItem[] = []
      for (const it of tc.items) {
        if (!('str' in it) || !it.str.trim()) continue
        items.push({ str: it.str, x: it.transform[4], y: it.transform[5], width: it.width, font: it.fontName })
      }
      pages.push(items)
    }
    return pages
  } finally {
    await task.destroy()
  }
}
