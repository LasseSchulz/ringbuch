/**
 * PDF → plan file. Reads the PDFs on the device, recognises weekday tables and returns a
 * "ringbuch-plan" object that goes through the same preview/validation as a JSON plan file.
 */
import { PLAN_FILE_FORMAT } from '@/services/planFile'
import { extractPdfPages } from './extract'
import { parsePlanPage, type ParsedPlan } from './parse'

export interface PdfPlanResult {
  file: { format: typeof PLAN_FILE_FORMAT; version: 1; plans: Omit<ParsedPlan, 'warnings'>[] } | null
  /** Per PDF: what was found, shown in the preview. */
  notes: { fileName: string; plans: number; warnings: string[] }[]
}

export const MAX_PDF_BYTES = 10_000_000

export async function readPlansFromPdfs(files: File[], today: string): Promise<PdfPlanResult> {
  const plans: Omit<ParsedPlan, 'warnings'>[] = []
  const notes: PdfPlanResult['notes'] = []
  for (const f of files) {
    if (f.size > MAX_PDF_BYTES) {
      notes.push({ fileName: f.name, plans: 0, warnings: ['Datei ist zu groß (max. 10 MB).'] })
      continue
    }
    let pages
    try {
      pages = await extractPdfPages(f)
    } catch {
      notes.push({ fileName: f.name, plans: 0, warnings: ['PDF konnte nicht gelesen werden (beschädigt oder passwortgeschützt).'] })
      continue
    }
    const warnings: string[] = []
    let found = 0
    pages.forEach((items, i) => {
      const parsed = parsePlanPage(items, {
        fileName: f.name,
        fallbackYear: Number(today.slice(0, 4)),
        fallbackStart: today,
      })
      if (!parsed) return
      const { warnings: w, ...plan } = parsed
      if (pages.length > 1 && found > 0) plan.name = `${plan.name} (S. ${i + 1})`
      plans.push(plan)
      warnings.push(...w)
      found++
    })
    if (found === 0) {
      const scanned = pages.every((p) => p.length === 0)
      warnings.push(
        scanned
          ? 'Kein Text gefunden – vermutlich ein Scan/Foto. Nur PDFs mit Text (z. B. aus Excel/Word exportiert) lassen sich auslesen.'
          : 'Keine Wochentabelle (Montag … Sonntag) erkannt.',
      )
    }
    notes.push({ fileName: f.name, plans: found, warnings: [...new Set(warnings)] })
  }
  return { file: plans.length ? { format: PLAN_FILE_FORMAT, version: 1, plans } : null, notes }
}
