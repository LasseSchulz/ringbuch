import { expect, test, type Page } from '@playwright/test'

async function onboard(page: Page, name = 'Test Athlet') {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
  await page.getByPlaceholder('Vor- und Nachname').fill(name)
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Erste Einheit' }).click()
  await expect(page.getByRole('heading', { name: 'Neue Einheit' })).toBeVisible()
}
async function signIn(page: Page, email: string, password = 'test-passwort') {
  await page.getByLabel('E-Mail').fill(email)
  await page.getByLabel('Passwort').fill(password)
  await page.getByRole('button', { name: 'Anmelden und abgleichen' }).click()
}
async function jump(page: Page, height: string) {
  await page.goto('/#/sprungtests')
  await page.getByRole('button', { name: 'Neuer Test' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Höhe Versuch 1').fill(height)
  await dlg.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('Sprungtest gespeichert')).toBeVisible()
}
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

test('two devices: sign in, transfer, offline changes, delete cloud copy', async ({ page, browser }, info) => {
  test.setTimeout(90_000)
  const email = `${info.project.name}-${Date.now()}@example.test`
  await onboard(page)
  await jump(page, '41,5')
  await page.goto('/#/daten')
  await signIn(page, email, 'falsch')
  await expect(page.getByText('E-Mail oder Passwort stimmt nicht.')).toBeVisible()
  await signIn(page, email)
  await expect(page.getByText(/Zuletzt abgeglichen/)).toBeVisible()
  await noSideScroll(page)
  await page.screenshot({ path: info.outputPath('daten.png') })

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: 'http://localhost:4173', locale: 'de-DE' })
  const mac = await ctx.newPage()
  await mac.goto('/')
  await mac.getByRole('button', { name: 'Ich nutze RINGBUCH schon auf einem anderen Gerät' }).click()
  await signIn(mac, email)
  await expect(mac.getByRole('link', { name: 'Sprungtests' }).first()).toBeVisible()
  await mac.goto('/#/sprungtests')
  await expect(mac.getByText('41,5').first()).toBeVisible()

  // offline on the phone: the change is sent by itself once online again
  await page.context().setOffline(true)
  await jump(page, '43,7')
  await page.waitForTimeout(3500)
  await page.context().setOffline(false)
  await expect(async () => {
    await mac.goto('/#/daten')
    await mac.getByRole('button', { name: 'Jetzt abgleichen' }).click()
    await mac.goto('/#/sprungtests')
    await expect(mac.getByText('43,7').first()).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 20_000 })

  // deleting the data of one device must not touch the other one
  await mac.goto('/#/daten')
  await mac.getByRole('button', { name: 'Daten löschen …' }).click()
  await mac.getByLabel('Bestätigung').fill('LÖSCHEN')
  await mac.getByRole('button', { name: 'Endgültig löschen' }).click()
  await expect(mac.getByRole('button', { name: 'Ich bin Trainer' })).toBeVisible()
  await ctx.close()
  await page.goto('/#/daten')
  await page.getByRole('button', { name: 'Jetzt abgleichen' }).click()
  await page.goto('/#/sprungtests')
  await expect(page.getByText('43,7').first()).toBeVisible()

  await page.goto('/#/daten')
  await page.getByRole('button', { name: 'Cloud-Kopie löschen …' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cloud-Kopie löschen' }).click()
  await expect(page.getByRole('button', { name: 'Anmelden und abgleichen' })).toBeVisible()
  await page.goto('/#/sprungtests')
  await expect(page.getByText('43,7').first()).toBeVisible()
})

test('a device with another profile asks before replacing', async ({ page, browser }, info) => {
  const email = `p-${info.project.name}-${Date.now()}@example.test`
  await onboard(page, 'Profil Eins')
  await page.goto('/#/daten')
  await signIn(page, email)
  await expect(page.getByText(/Zuletzt abgeglichen/)).toBeVisible()
  const ctx = await browser.newContext({ baseURL: 'http://localhost:4173', locale: 'de-DE' })
  const mac = await ctx.newPage()
  await onboard(mac, 'Profil Zwei')
  await mac.goto('/#/daten')
  await signIn(mac, email)
  await expect(mac.getByText(/anderes Profil eingerichtet/)).toBeVisible()
  await mac.getByRole('button', { name: 'Daten aus der Cloud übernehmen …' }).click()
  await mac.getByRole('button', { name: 'Ersetzen' }).click()
  await expect(mac.getByText(/Zuletzt abgeglichen/)).toBeVisible()
  await mac.goto('/#/einstellungen')
  await expect(mac.locator('input').filter({ visible: true }).first()).toBeVisible()
  expect(await mac.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toContain('Profil Eins')
  await ctx.close()
})
