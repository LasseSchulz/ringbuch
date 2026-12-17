/**
 * CSV writer for German Excel: semicolon separated, UTF-8 BOM, decimal comma handled by the caller.
 * Cells that a spreadsheet would evaluate as formula (=, +, -, @, tab, CR) are prefixed with an
 * apostrophe to block CSV/formula injection. Plain negative numbers are left untouched.
 */
export type CsvCell = string | number | boolean | null | undefined

const FORMULA_START = /^[=+\-@\t\r]/
const NUMERIC = /^-?\d+([.,]\d+)?$/

export function escapeCsvCell(value: CsvCell, sep = ';'): string {
  if (value === null || value === undefined) return ''
  let s = typeof value === 'number' ? String(value).replace('.', ',') : String(value)
  if (typeof value === 'string' && FORMULA_START.test(s) && !NUMERIC.test(s)) s = `'${s}`
  if (s.includes(sep) || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    s = `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export function toCsv(headers: string[], rows: CsvCell[][], sep = ';'): string {
  const lines = [headers, ...rows].map((r) => r.map((c) => escapeCsvCell(c, sep)).join(sep))
  return '﻿' + lines.join('\r\n') + '\r\n'
}

export function downloadText(filename: string, content: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
