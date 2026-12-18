import { expect, test, type Page } from '@playwright/test'
import { jumpReportPages, specialSheet, textPdf, xlsx } from '../helpers'

async function onboard(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
  await page.getByPlaceholder('Vor- und Nachname').fill('Test Athlet')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Erste Einheit' }).click()
  await expect(page.getByRole('heading', { name: 'Neue Einheit' })).toBeVisible()
}

const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

test('technique session: focus points, counted throws, switch to distances', async ({ page }) => {
  await onboard(page)
  await page.getByRole('radio', { name: 'Techniktraining' }).click()
  await expect(page.getByRole('radio', { name: 'Nur zählen' })).toHaveAttribute('aria-checked', 'true')
  await page.getByLabel('Eigener Schwerpunkt').fill('Linkes Bein fest')
  await page.getByRole('button', { name: 'Hinzufügen' }).click()
  await expect(page.getByRole('button', { name: 'Linkes Bein fest' })).toHaveAttribute('aria-pressed', 'true')
  await noSideScroll(page)
  await page.getByRole('button', { name: /Einheit starten/ }).click()

  await expect(page.getByRole('button', { name: 'Linkes Bein fest' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Ziffernblock' })).toHaveCount(0)
  await page.getByRole('button', { name: '1 Stoß', exact: true }).click()
  await expect(page.getByLabel('Gezählte Stöße')).toHaveText('1')
  await page.getByRole('button', { name: 'Serie mit 5 Stößen' }).click()
  await expect(page.getByLabel('Gezählte Stöße')).toHaveText('6')
  await page.getByRole('button', { name: 'Letzten rückgängig' }).click()
  await expect(page.getByLabel('Gezählte Stöße')).toHaveText('5')
  await noSideScroll(page)

  // measuring a few throws in the same session
  await page.getByRole('button', { name: 'Weiten eintragen' }).click()
  for (const k of ['1', '8', 'Komma', '2']) await page.getByRole('group', { name: 'Ziffernblock' }).getByRole('button', { name: k, exact: true }).click()
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByRole('region', { name: 'Statistik' })).toContainText('18,20')

  // session type can still be changed at the end
  await page.getByRole('button', { name: 'Beenden' }).click()
  await page.getByRole('dialog').getByRole('radio', { name: 'Weitenstoßen' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Abschließen' }).click()
  await expect(page.getByRole('heading', { name: 'Weitenstoßen' })).toBeVisible()
  await expect(page.getByText('Linkes Bein fest').first()).toBeVisible()
})

test('jump tests: manual drop jump and report import', async ({ page }) => {
  await onboard(page)
  await page.goto('/#/sprungtests')
  await page.getByRole('button', { name: 'Neuer Test' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('radio', { name: 'Drop Jump' }).click()
  await dlg.getByLabel('Kastenhöhe (cm)').fill('30')
  await dlg.getByLabel('Höhe Versuch 1').fill('40')
  await dlg.getByLabel('Kontaktzeit Versuch 1').fill('200')
  await expect(dlg).toContainText('RKI 2,00')
  await dlg.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('Sprungtest gespeichert')).toBeVisible()

  await page.getByLabel('Sprungtest-PDF wählen').setInputFiles({ name: 'bericht.pdf', mimeType: 'application/pdf', buffer: textPdf(jumpReportPages()) })
  await expect(dlg).toContainText('Squat Jump', { timeout: 20000 })
  await expect(dlg).toContainText('1. ohne Messwert')
  await expect(dlg).toContainText('36,0 cm · 160 ms · RKI 2,25')
  await dlg.getByRole('button', { name: 'Übernehmen' }).click()
  await expect(page.getByText('Sprungtests übernommen')).toBeVisible()
  await page.getByRole('radio', { name: 'Squat Jump' }).click()
  await expect(page.getByText('02.02.2026 · laut Bericht')).toBeVisible()
  await page.getByRole('radio', { name: 'Drop Jump 30 cm' }).click()
  await expect(page.getByText('-0,25').first()).toBeVisible()
  await noSideScroll(page)
})

test('special strength Excel fills the weekly plan', async ({ page }) => {
  await onboard(page)
  await page.goto('/#/plan')
  await expect(page.getByRole('heading', { name: 'Trainingsplan' })).toBeVisible()
  const input = page.getByLabel('Plan-PDF oder Plandatei wählen')
  const day = (weekday: number) => ({ weekday, blocks: [{ title: 'Spezielle Kraft', kind: 'note', text: 'Rotationsprogramm' }] })
  const plan = { format: 'ringbuch-plan', version: 1, plans: [{ name: 'Phase A', startDate: '2026-10-12', endDate: '2026-11-22', days: [day(2), day(5)] }] }
  await input.setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(plan)) })
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('button', { name: 'Importieren', exact: true }).click()
  await expect(page.getByText('Pläne importiert')).toBeVisible()
  await input.setInputFiles({ name: 'rot.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xlsx([specialSheet('KW 42-47')]) })
  await expect(dlg).toContainText('Dienstag · Tag 1')
  await expect(dlg).toContainText('Freitag · Tag 2')
  await expect(dlg).toContainText('Side Bends 2×6–8 pro Seite')
  await dlg.getByRole('button', { name: 'Übernehmen' }).click()
  await expect(page.getByText('Spezielle Kraft übernommen')).toBeVisible()
  await page.getByRole('link', { name: /Phase A/ }).last().click()
  await page.getByRole('tab', { name: /Di/ }).click()
  await expect(page.getByText('Wdh. laut Plan: 6–8 · Schwer · Langsam & lang')).toBeVisible()
})
