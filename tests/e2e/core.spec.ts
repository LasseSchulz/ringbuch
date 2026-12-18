import { expect, test, type Page } from '@playwright/test'

async function onboard(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
  await page.getByPlaceholder('Vor- und Nachname').fill('Test Athlet')
  await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Erste Einheit' }).click()
  await expect(page.getByRole('heading', { name: 'Neue Einheit' })).toBeVisible()
}

async function tap(page: Page, keys: string) {
  for (const k of keys) {
    await page.getByRole('group', { name: 'Ziffernblock' }).getByRole('button', { name: k === ',' ? 'Komma' : k, exact: true }).click()
  }
}

test('onboarding → live mode → reference calculation → finish → dashboard', async ({ page }) => {
  await onboard(page)
  await page.getByRole('button', { name: /Einheit starten/ }).click()
  await expect(page).toHaveURL(/#\/live\//)

  for (const d of ['17,80', '18,20', '18,45', '18,10']) {
    await tap(page, d)
    await page.getByRole('button', { name: 'Speichern' }).click()
    await expect(page.getByLabel('Eingegebene Weite')).toHaveText('0,00')
  }
  await tap(page, '19,00')
  await page.getByRole('button', { name: 'Ungültig' }).click()
  await page.getByRole('radio', { name: 'Übergetreten' }).click()

  const stats = page.getByRole('region', { name: 'Statistik' })
  await expect(stats).toContainText('4/5 gültig · 80 %')
  await expect(stats).toContainText('18,45')
  await expect(stats).toContainText('18,25') // top-3 average

  // double tap protection: same value within the window is rejected
  await tap(page, '17,00')
  await page.getByRole('button', { name: 'Speichern' }).click()
  await tap(page, '17,00')
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('Identischer Versuch wurde gerade schon gespeichert.')).toBeVisible()

  // undo the last attempt
  await page.getByRole('button', { name: 'Letzten rückgängig' }).click()
  await expect(stats).toContainText('4/5 gültig')

  // resume after reload
  await page.reload()
  await expect(stats).toContainText('4/5 gültig · 80 %')

  await page.getByRole('button', { name: 'Beenden' }).click()
  await page.getByRole('radio', { name: /^7 –/ }).click()
  await page.getByRole('button', { name: 'Abschließen' }).click()
  await expect(page).toHaveURL(/#\/training\//)
  await expect(page.getByText('18,25').first()).toBeVisible()

  await page.goto('/#/')
  await expect(page.getByText('Performance Overview')).toBeVisible()
  await expect(page.getByText('Trainingsbest Saison')).toBeVisible()
})

test('keyboard entry with decimal point and Enter', async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'physical keyboard only on desktop')
  await onboard(page)
  await page.getByRole('button', { name: /Einheit starten/ }).click()
  await expect(page.getByText('Versuch 1')).toBeVisible()
  await page.keyboard.type('18.42')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Versuch 2')).toBeVisible()
  await page.keyboard.type('17,9')
  await page.keyboard.press('Shift+Enter')
  const stats = page.getByRole('region', { name: 'Statistik' })
  await expect(stats).toContainText('1/2 gültig · 50 %')
  await expect(stats).toContainText('18,42')
})

test('backup download and app works offline', async ({ page, context }) => {
  await onboard(page)
  await page.goto('/#/daten')
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Backup erstellen' }).click()
  const file = await dl
  expect(file.suggestedFilename()).toMatch(/^ringbuch-backup-.*\.json$/)
  await expect(page.getByText(/Letztes Backup:/)).toBeVisible()

  // offline after service worker is active
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Datenverwaltung' })).toBeVisible()
  await context.setOffline(false)
})
