import { expect, test, type Page } from '@playwright/test'

const iso = (d: Date) => d.toISOString().slice(0, 10)
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

/** A drawn screen with the columns of the 1080 software, slightly tilted. Synthetic numbers. */
async function screenPhoto(page: Page, table: boolean) {
  const url = await page.evaluate((withTable) => {
    const c = document.createElement('canvas')
    c.width = 1500
    c.height = 1100
    const x = c.getContext('2d')!
    x.fillStyle = '#111'
    x.fillRect(0, 0, 1500, 1100)
    x.translate(20, 60)
    x.rotate(0.02)
    const shade = x.createLinearGradient(0, 0, 1400, 0)
    shade.addColorStop(0, '#9a9c9e')
    shade.addColorStop(1, '#eceef0')
    x.fillStyle = shade
    x.fillRect(0, 0, 1440, 900)
    x.fillStyle = '#26282b'
    x.font = 'bold 34px Arial'
    x.fillText(withTable ? '20m Resisted Sprint' : 'Urlaubsfoto 2026', 100, 100)
    if (withTable) {
      const X = [80, 144, 205, 343, 481, 599, 693].map((u) => u * 1.8)
      x.font = 'bold 21px Arial'
      ;['SET', 'NO', 'DIST', 'TIME', 'TOP SPEED', 'LOAD', 'MODE'].forEach((h, i) => x.fillText(h, X[i], 210))
      x.font = '27px Arial'
      const rows = [['1', '20,00 m', '3,91 s', '6,42 m/s'], ['2', '20,00 m', '3,84 s', '6,55 m/s'], ['3', '20,0 (5,0) m', '3,86 (0,77) s', '6,53 m/s'], ['1', '20,00 m', '3,95 s', '6,38 m/s'], ['2', '20,00 m', '3,97 s', '6,31 m/s']]
      rows.forEach((r, i) => [...r, '10,0 kg', 'NFW'].forEach((t, k) => x.fillText(t, X[k + 1] - 6, 320 + i * 47 + (i > 2 ? 40 : 0))))
    }
    return c.toDataURL('image/jpeg', 0.85)
  }, table)
  return { name: 'bild.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(url.split(',')[1], 'base64') }
}

test('sprints: plan → photo → check → save → analysis → edit', async ({ page }, info) => {
  test.setTimeout(90_000)
  const hosts = new Set<string>()
  page.on('request', (r) => { if (r.url().startsWith('http')) hosts.add(new URL(r.url()).host) })
  await page.goto('/')
  await page.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
  await page.getByPlaceholder('Vor- und Nachname').fill('Test Athlet')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Erste Einheit' }).click()
  await expect(page.getByRole('heading', { name: 'Neue Einheit' })).toBeVisible()
  const plan = { format: 'ringbuch-plan', version: 1, plans: [{ name: 'Sprintplan', startDate: iso(new Date(Date.now() - 14 * 864e5)), endDate: iso(new Date(Date.now() + 14 * 864e5)), days: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, blocks: [{ title: 'Sprint', kind: 'note', text: '1080 · 2x3x20m + 5kg' }] })) }] }
  await page.goto('/#/plan')
  await page.locator('input[type=file]').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(plan)) })
  await page.getByRole('dialog').getByRole('button', { name: 'Importieren' }).click()
  await expect(page.getByText('Pläne importiert')).toBeVisible()

  await page.goto('/#/')
  await page.getByRole('button', { name: 'Sprints eintragen' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toContainText('Plan: 2×3×20 m mit 5 kg')
  await expect(dlg.getByLabel(/^Zeit Lauf/)).toHaveCount(6)
  await expect(dlg.getByLabel('Gewicht Lauf 1')).toHaveValue('5')

  const input = dlg.getByLabel('Bild der 1080-Auswertung wählen')
  await input.setInputFiles(await screenPhoto(page, false))
  await expect(dlg.getByText(/keine 1080-Tabelle erkannt/)).toBeVisible({ timeout: 40_000 })
  await expect(dlg.getByLabel(/^Zeit Lauf/)).toHaveCount(6)

  await input.setInputFiles(await screenPhoto(page, true))
  await expect(dlg.getByText(/5 Läufe gelesen/)).toBeVisible({ timeout: 40_000 })
  const values = await dlg.getByLabel(/^Zeit Lauf/).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))
  expect(values).toEqual(['3,91', '3,84', '3,86', '3,95', '3,97'])
  await expect(dlg.getByLabel('Top-Speed Lauf 2')).toHaveValue('6,55')
  await expect(dlg.getByLabel('Gewicht Lauf 5')).toHaveValue('10')
  await expect(dlg.getByText('Serie 2')).toBeVisible()
  await expect(dlg.getByText('Alle Läufe mit anderem Gewicht als im Plan.')).toBeVisible()
  // three digits are enough
  await dlg.getByLabel('Zeit Lauf 5').fill('399')
  await dlg.getByLabel('Notiz').click()
  await expect(dlg.getByLabel('Zeit Lauf 5')).toHaveValue('3,99')
  await noSideScroll(page)
  await page.screenshot({ path: info.outputPath('dialog.png') })
  await dlg.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('Sprints gespeichert')).toBeVisible()

  await expect(page.getByText('20 m · 10 kg').first()).toBeVisible()
  await expect(page.getByText('Höchstgeschwindigkeit im Verlauf')).toBeVisible()
  await expect(page.getByRole('listitem', { name: 'Lauf 2' }).first()).toContainText('6,55 m/s')
  await expect(page.getByRole('listitem', { name: 'Lauf 2' }).first()).toContainText('3,84 s')
  await expect(page.getByText('5 statt 6 Läufe · alle Läufe mit anderem Gewicht als geplant')).toBeVisible()
  await noSideScroll(page)
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Nächster Tag' }).click()
  await expect(page.getByText('Sprints kannst du ab dem Trainingstag eintragen.')).toBeVisible()
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click()
  await page.getByRole('button', { name: 'Sprints ansehen' }).click()
  await page.getByRole('button', { name: /^Sprints vom/ }).click()
  await page.getByRole('button', { name: 'Lauf 5 entfernen' }).click()
  await dlg.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('4 statt 6 Läufe', { exact: false })).toBeVisible()
  // the photo never leaves the device
  expect([...hosts]).toEqual(['localhost:4173'])
})

test('demo data: sprint page', async ({ page }, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Demo-Daten ansehen/ }).click()
  await expect(page.getByText('Hallo Demo-Athlet')).toBeVisible()
  await page.goto('/#/sprints')
  await page.getByRole('radio', { name: 'Zeit', exact: true }).click()
  await expect(page.getByText('Zeiten im Verlauf')).toBeVisible()
  await page.getByRole('radio', { name: 'Top-Speed' }).click()
  await noSideScroll(page)
  await page.screenshot({ path: info.outputPath('sprints.png') })
  await page.goto('/#/bloecke')
  await expect(page.getByText('Sprints im Block')).toBeVisible()
})
