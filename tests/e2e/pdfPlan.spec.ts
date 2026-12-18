import { expect, test } from '@playwright/test'

/**
 * Builds a minimal text PDF (landscape A4, Helvetica + Helvetica-Bold, WinAnsi) with a weekly
 * plan table like a coach's Excel export. Synthetic content, no real athlete data.
 */
function planPdf(): Buffer {
  const days = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
  const t: [number, number, boolean, string][] = [[52, 532, false, 'Test Athlet'], [679, 532, false, 'KW: 2-7']]
  days.forEach((d, i) => t.push([52 + i * 104, 522, true, d]))
  const col = (x: number, lines: [boolean, string][]) => lines.forEach(([b, s], i) => t.push([x, 500 - i * 12, b, s]))
  col(60, [[true, 'Stöße'], [false, '2x5 Stand + 7,26kg'], [false, '4x5 + 6/4-Sprung+ 6kg'], [true, 'Maximalkraft'], [false, 'Reißen 4x3'], [false, '(1,2m/s - VL: 20%)'], [true, 'Sprünge'], [false, 'Hürdensprünge 5x5']])
  col(270, [[true, 'Sprint'], [false, '4x20m + 5kg']])
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => '\\' + c)
  const stream = t.map(([x, y, b, s]) => `BT /${b ? 'F2' : 'F1'} 7 Tf ${x} ${y} Td (${esc(s)}) Tj ET`).join('\n')
  const content = Buffer.from(stream, 'latin1')
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ]
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n')]
  const offsets: number[] = []
  let len = parts[0].length
  const push = (b: Buffer) => { parts.push(b); len += b.length }
  objs.forEach((o, i) => { offsets.push(len); push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1')) })
  offsets.push(len)
  push(Buffer.concat([Buffer.from(`6 0 obj\n<< /Length ${content.length} >>\nstream\n`), content, Buffer.from('\nendstream\nendobj\n')]))
  const xref = len
  push(Buffer.from(`xref\n0 7\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`))
  return Buffer.concat(parts)
}

test('trainer plan as PDF → recognised preview → import → editor', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
  await page.getByPlaceholder('Vor- und Nachname').fill('Test Athlet')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Erste Einheit' }).click()
  await expect(page.getByRole('heading', { name: 'Neue Einheit' })).toBeVisible()
  await page.goto('/#/plan')
  await expect(page.getByRole('heading', { name: 'Trainingsplan' })).toBeVisible()
  await page.getByLabel('Plan-PDF oder Plandatei wählen').setInputFiles({ name: 'Plan_2027_KW2-7.pdf', mimeType: 'application/pdf', buffer: planPdf() })
  const dlg = page.getByRole('dialog')
  await expect(dlg).toContainText('Plan aus PDF importieren', { timeout: 20000 })
  await expect(dlg).toContainText('1 Plan erkannt')
  await expect(dlg).toContainText('KW 2–7/2027 · 11.01.2027 – 21.02.2027')
  await expect(dlg).toContainText('Stöße (2 Serien) · Maximalkraft (1 Übung) · Sprünge')
  await expect(dlg).toContainText('Neue Technikvarianten: 6/4-Sprung')
  await dlg.getByRole('button', { name: 'Importieren', exact: true }).click()
  await expect(page.getByText('Pläne importiert')).toBeVisible()
  await page.getByRole('link', { name: /^KW 2–7\/2027/ }).first().click()
  await expect(page.getByLabel('Name')).toHaveValue('KW 2–7/2027')
  await expect(page.locator('main')).toContainText('Hürdensprünge 5x5')
})
