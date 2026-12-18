import { expect, test, type Page } from '@playwright/test'

/** iPhone with Dynamic Island, installed as home-screen app: the page extends below the status bar. */
const TOP = 59
const BOTTOM = 34

async function emulateNotch(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: TOP, topMax: TOP, bottom: BOTTOM, bottomMax: BOTTOM, left: 0, right: 0 } })
}

async function expectBelowStatusBar(page: Page, names: (string | RegExp)[]) {
  for (const name of names) {
    const box = await page.getByRole('button', { name, exact: true }).first().boundingBox()
    expect(box, String(name)).not.toBeNull()
    expect(box!.y, String(name)).toBeGreaterThanOrEqual(TOP)
  }
}

test('live screens keep their controls out of the iPhone status bar', async ({ page }) => {
  await emulateNotch(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
  await page.getByPlaceholder('Vor- und Nachname').fill('Test Athlet')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Erste Einheit' }).click()
  await expect(page.getByRole('heading', { name: 'Neue Einheit' })).toBeVisible()

  // throwing
  await page.getByRole('button', { name: /starten/i }).click()
  const minimize = page.getByRole('button', { name: /Live-Modus minimieren/ })
  await expect(minimize).toBeVisible()
  await expectBelowStatusBar(page, [/Live-Modus minimieren/, 'Beenden'])
  await minimize.click()
  await expect(minimize).toBeHidden()

  // weight room
  await page.goto('/#/kraft')
  await page.getByRole('button', { name: /Krafteinheit|starten/i }).first().click()
  await expect(minimize).toBeVisible()
  await expectBelowStatusBar(page, [/Live-Modus minimieren/, 'Beenden'])
  await page.screenshot({ path: test.info().outputPath('kraft-live.png') })
  await page.getByRole('button', { name: 'Beenden' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expectBelowStatusBar(page, ['Schließen'])
  await page.getByRole('button', { name: 'Schließen', exact: true }).click()
  await minimize.click()
  await expect(minimize).toBeHidden()
})
