import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
const iso = (d: Date) => d.toISOString().slice(0, 10)
/** Newer than the demo plan, so it is the current block. */
function planFile() {
  const day = (weekday: number) => ({ weekday, blocks: [{ title: 'Maximalkraft', kind: 'strength', strength: [{ exercise: 'Kniebeuge', sets: 4, reps: 5, targetVelocityMps: 0.5, velocityLossPct: 20 }] }] })
  const from = Date.now() - 7 * 864e5
  return JSON.stringify({ format: 'ringbuch-plan', version: 1, plans: [{ name: 'Trainerblock', startDate: iso(new Date(from)), endDate: iso(new Date(from + 41 * 864e5)), days: [1, 2, 3, 4, 5, 6, 7].map(day) }] })
}
async function signIn(page: Page, email: string) {
  await page.getByLabel('E-Mail', { exact: true }).fill(email)
  await page.getByLabel('Passwort', { exact: true }).fill('test-passwort')
  await page.getByRole('button', { name: 'Anmelden und abgleichen' }).click()
}

/** Fills the athlete's device with the synthetic demo data: export it in demo mode, restore it as real data. */
async function athleteWithData(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
  await page.getByPlaceholder('Vor- und Nachname').fill('Test Athlet')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Erste Einheit' }).click()
  await expect(page.getByRole('heading', { name: 'Neue Einheit' })).toBeVisible()
  await page.goto('/#/daten')
  await page.getByRole('button', { name: 'Demo starten' }).click()
  await expect(page.getByRole('button', { name: 'Demo beenden' }).last()).toBeVisible()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Backup erstellen' }).click()
  const buffer = readFileSync(await (await dl).path())
  await page.getByRole('button', { name: 'Demo beenden' }).last().click()
  await expect(page.getByRole('button', { name: 'Demo starten' })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer })
  await page.getByRole('radio', { name: 'Alles ersetzen' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Alles ersetzen' }).click()
  await expect(page.getByText('Backup wiederhergestellt')).toBeVisible()
}

test('trainer: access, own start page, plan notes, competition, blocks, end of access', async ({ page, browser }, info) => {
  test.setTimeout(120_000)
  const tag = `${info.project.name}-${Date.now()}`
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`athlete: ${e.message}`))
  await athleteWithData(page)
  await signIn(page, `a-${tag}@example.test`)
  await expect(page.getByText(/Zuletzt abgeglichen/)).toBeVisible({ timeout: 20_000 })
  await page.getByLabel('E-Mail des Trainers').fill(`t-${tag}@example.test`)
  await page.getByRole('button', { name: 'Trainer freischalten' }).click()
  await expect(page.getByText(/noch kein Konto/)).toBeVisible()

  const ctx = await browser.newContext({ viewport: info.project.use.viewport, baseURL: 'http://localhost:4173', locale: 'de-DE', timezoneId: 'Europe/Berlin' })
  const t = await ctx.newPage()
  t.on('pageerror', (e) => errors.push(`trainer: ${e.message}`))
  await t.goto('/')
  await t.getByRole('button', { name: 'Ich bin Trainer' }).click()
  await signIn(t, `t-${tag}@example.test`)
  await expect(t.getByText(/muss dich zuerst/)).toBeVisible()

  await page.getByRole('button', { name: 'Trainer freischalten' }).click()
  await expect(page.getByRole('button', { name: 'Zugang beenden' })).toBeVisible()
  await t.reload()

  // start page: results instead of entry buttons
  await expect(t.getByText('Traineransicht')).toBeVisible({ timeout: 20_000 })
  await expect(t.getByRole('heading', { name: 'Demo-Athlet' })).toBeVisible()
  await expect(t.getByText(/Heute trainiert|Trainiert am/)).toBeVisible()
  const prev = t.getByRole('button', { name: 'Vorheriger Trainingstag' })
  for (let i = 0; i < 6 && (await t.getByRole('link', { name: 'Krafttraining' }).count()) === 0; i++) await prev.click()
  await expect(t.getByText(/kg × \d/).first()).toBeVisible()
  await expect(t.getByRole('link', { name: /Eintragen|Einheit starten/ })).toHaveCount(0)
  await noSideScroll(t)
  await t.screenshot({ path: info.outputPath('trainer-home.png'), fullPage: true })

  // details are read-only, entry routes lead back
  await t.getByRole('link', { name: 'Krafttraining' }).first().click()
  await expect(t.getByText('Arbeitssätze im Ziel')).toBeVisible()
  await expect(t.getByRole('button', { name: /Details|Löschen|Wiederholen/ })).toHaveCount(0)
  await t.goto('/#/eintragen')
  await expect(t.getByText('Traineransicht')).toBeVisible()

  // week note and exercise note
  await t.goto('/#/plan')
  await t.getByLabel('Plan-PDF oder Plandatei wählen').setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(planFile()) })
  await t.getByRole('dialog').getByRole('button', { name: 'Importieren' }).click()
  await expect(t.getByText('Pläne importiert')).toBeVisible()
  await t.getByRole('link', { name: /Trainerblock.*Trainingstage/ }).click()
  const current = t.locator('li', { hasText: 'aktuell' })
  await current.getByRole('button', { name: /Notiz Woche/ }).click()
  await t.getByLabel('Deload-Woche').check()
  await t.getByLabel(/Gewicht in %/).fill('80')
  await t.getByRole('dialog').getByLabel('Text').fill('Geschwindigkeit hoch halten')
  await t.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(current).toContainText('Gewicht ca. 80 %')
  await t.getByRole('button', { name: 'Notiz zu einer Übung' }).click()
  await t.getByRole('dialog').getByLabel('Übung', { exact: true }).selectOption({ label: 'Kniebeuge' })
  await t.getByRole('dialog').getByLabel('Text').fill('Tiefe sauber halten')
  await t.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(t.getByRole('list').getByText('Tiefe sauber halten')).toBeVisible()
  await noSideScroll(t)
  await t.screenshot({ path: info.outputPath('trainer-plan.png'), fullPage: true })

  // competition
  await t.goto('/#/wettkaempfe')
  await t.getByRole('button', { name: 'Neuer Wettkampf' }).click()
  await t.getByLabel('Name').fill('Testmeeting')
  await t.getByLabel('Datum').fill('2099-01-16')
  await t.getByLabel('Ort').fill('Musterstadt')
  await t.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(t.getByText('Testmeeting')).toBeVisible()
  await noSideScroll(t)

  // blocks
  await t.goto('/#/bloecke')
  await expect(t.getByText('Kraft je Übung')).toBeVisible()
  await expect(t.getByRole('cell', { name: 'Kniebeuge' }).first()).toBeVisible()
  await expect(t.getByText('Blöcke im Vergleich')).toBeVisible()
  await expect(t.getByText('Woche 2 von', { exact: false })).toBeVisible()
  await noSideScroll(t)
  await t.screenshot({ path: info.outputPath('trainer-blocks.png'), fullPage: true })
  await t.goto('/#/sprints')
  await expect(t.getByText('Alle Sprinttage')).toBeVisible()
  await expect(t.getByRole('button', { name: /^Sprints (eintragen|vom)/ })).toHaveCount(0)
  // sleep and daily check stay private
  await t.goto('/#/erholung')
  await expect(t.getByText('Traineransicht')).toBeVisible()
  await expect(t.getByRole('link', { name: 'Erholung' })).toHaveCount(0)
  expect(await t.evaluate(() => new Promise((res) => { const o = indexedDB.open('ringbuch'); o.onsuccess = () => { const c = o.result.transaction('checkIns').objectStore('checkIns').count(); c.onsuccess = () => { o.result.close(); res(c.result) } } }))).toBe(0)
  for (const r of ['sprints', 'training', 'kraft', 'kraft?tab=analyse', 'sprungtests', 'analysen', 'einstellungen', 'daten', 'mehr']) {
    await t.goto(`/#/${r}`)
    await expect(t.getByRole('heading').first()).toBeVisible()
    await noSideScroll(t)
  }
  await t.goto('/#/daten')
  await expect(t.getByText('Daten löschen …')).toHaveCount(0)
  await expect(t.getByText('Trainerzugang')).toHaveCount(0)
  await t.getByRole('button', { name: 'Jetzt abgleichen' }).click()
  await t.waitForTimeout(1500)

  // the athlete receives it
  await page.getByRole('button', { name: 'Jetzt abgleichen' }).click()
  await page.goto('/#/')
  await expect(page.getByText(/Nächster Wettkampf/)).toContainText('Nächster Wettkampf')
  await expect(page.getByText('Testmeeting')).toBeVisible()
  await expect(page.getByText('Geschwindigkeit hoch halten')).toBeVisible()
  await expect(page.getByText('Traineransicht')).toHaveCount(0)
  await noSideScroll(page)
  await page.screenshot({ path: info.outputPath('athlete-home.png') })

  await page.getByRole('button', { name: /Krafteinheit (starten|fortsetzen)/ }).click()
  await expect(page.getByRole('heading', { name: 'Kniebeuge' })).toBeVisible()
  await expect(page.getByText('Tiefe sauber halten')).toBeVisible()
  await expect(page.getByText('Gewicht ca. 80 %')).toBeVisible()
  await noSideScroll(page)
  await page.screenshot({ path: info.outputPath('athlete-live.png') })

  // end of access removes the copy from the trainer's device
  await page.goto('/#/daten')
  await page.getByRole('button', { name: 'Zugang beenden' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Zugang beenden' }).click()
  await expect(page.getByText('Zugang beendet')).toBeVisible()
  await t.reload()
  await expect(t.getByText(/hat deinen Trainerzugang beendet/)).toBeVisible({ timeout: 20_000 })
  expect(await t.evaluate(() => new Promise<number>((res) => {
    const o = indexedDB.open('ringbuch')
    o.onsuccess = () => { const c = o.result.transaction('throws').objectStore('throws').count(); c.onsuccess = () => res(c.result) }
  }))).toBe(0)
  await ctx.close()
  expect(errors).toEqual([])
})

test('a trainer who set up an athlete profile by mistake gets out again', async ({ page, browser }, info) => {
  test.setTimeout(90_000)
  const tag = `m-${info.project.name}-${Date.now()}`
  const onboard = async (p: Page, name: string) => {
    await p.goto('/')
    await p.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
    await p.getByPlaceholder('Vor- und Nachname').fill(name)
    for (let i = 0; i < 3; i++) await p.getByRole('button', { name: 'Weiter' }).click()
    await p.getByRole('button', { name: 'Zum Dashboard' }).click()
    await expect(p.getByText(`Hallo ${name}`)).toBeVisible()
    await p.goto('/#/daten')
  }
  const ctx = await browser.newContext({ viewport: info.project.use.viewport, baseURL: 'http://localhost:4173', locale: 'de-DE' })
  const t = await ctx.newPage()
  await onboard(t, 'Trainerin')
  await signIn(t, `t-${tag}@example.test`)
  await expect(t.getByText(/Bist du Trainer/)).toBeVisible()

  await onboard(page, 'Athletin')
  await signIn(page, `a-${tag}@example.test`)
  await page.getByLabel('E-Mail des Trainers').fill(`t-${tag}@example.test`)
  await page.getByRole('button', { name: 'Trainer freischalten' }).click()
  await expect(page.getByText(/eigenes Sportlerprofil angelegt/)).toBeVisible()

  await t.getByRole('button', { name: 'Als Trainer nutzen' }).click()
  await t.getByRole('dialog').getByRole('button', { name: 'Als Trainer nutzen' }).click()
  await expect(t.getByText(/muss dich zuerst freischalten/)).toBeVisible()
  await noSideScroll(t)
  await t.screenshot({ path: info.outputPath('waiting.png') })
  await page.getByRole('button', { name: 'Trainer freischalten' }).click()
  await expect(page.getByRole('button', { name: 'Zugang beenden' })).toBeVisible()
  await t.getByRole('button', { name: 'Nochmal prüfen' }).click()
  await expect(t.getByText('Traineransicht')).toBeVisible({ timeout: 20_000 })
  await expect(t.getByRole('heading', { name: 'Athletin' })).toBeVisible()
  await ctx.close()

  // profile only on the device, access already given: signing in is enough
  const ctx2 = await browser.newContext({ viewport: info.project.use.viewport, baseURL: 'http://localhost:4173', locale: 'de-DE' })
  const t2 = await ctx2.newPage()
  await onboard(t2, 'Trainerin')
  await signIn(t2, `t-${tag}@example.test`)
  await t2.goto('/#/')
  await expect(t2.getByRole('heading', { name: 'Athletin' })).toBeVisible({ timeout: 20_000 })
  await ctx2.close()
})
