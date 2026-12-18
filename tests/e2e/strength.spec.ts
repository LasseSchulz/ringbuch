import { expect, test, type Page } from '@playwright/test'

async function onboard(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ich bin Athlet und fange neu an' }).click()
  await page.getByPlaceholder('Vor- und Nachname').fill('Test Athlet')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weiter' }).click()
  await page.getByRole('button', { name: 'Erste Einheit' }).click()
  await expect(page.getByRole('heading', { name: 'Neue Einheit' })).toBeVisible()
}

const iso = (d: Date) => d.toISOString().slice(0, 10)

function planFile() {
  const day = (weekday: number) => ({
    weekday,
    blocks: [
      { title: 'Stöße', kind: 'throw', throws: [{ sets: 1, reps: 5, technique: 'Standstoß', shotWeightKg: 7.26 }, { sets: 4, reps: 5, technique: '6/4-Sprung', shotWeightKg: 6.8 }] },
      { title: 'Maximalkraft', kind: 'strength', strength: [{ exercise: 'Reißen', sets: 4, reps: 3, targetVelocityMps: 1.2, velocityLossPct: 20 }, { exercise: 'Kniebeuge', sets: 4, reps: 5, targetVelocityMps: 0.5, velocityLossPct: 20 }] },
      { title: 'Sprint', kind: 'note', text: '2x3x20m + 5kg' },
    ],
  })
  const now = new Date()
  return JSON.stringify({
    format: 'ringbuch-plan',
    version: 1,
    plans: [{ name: 'E2E-Plan', startDate: iso(new Date(now.getTime() - 14 * 864e5)), endDate: iso(new Date(now.getTime() + 14 * 864e5)), days: [1, 2, 3, 4, 5, 6, 7].map(day) }],
  })
}

test('plan import → today plan → weight-room live entry → detail → analysis', async ({ page }) => {
  await onboard(page)
  await page.goto('/#/plan')
  await page.locator('input[type=file]').setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(planFile()) })
  const dlg = page.getByRole('dialog')
  await expect(dlg).toContainText('E2E-Plan')
  await expect(dlg).toContainText('6/4-Sprung')
  await expect(dlg).toContainText('6,8 kg')
  await dlg.getByRole('button', { name: 'Importieren' }).click()
  await expect(page.getByText('Pläne importiert')).toBeVisible()

  await page.goto('/#/')
  await expect(page.getByText('Heute laut Plan')).toBeVisible()
  await expect(page.getByText('Reißen 4×3 · 1,20 m/s · VL 20 %').first()).toBeVisible()
  await page.getByRole('button', { name: 'Krafteinheit starten' }).click()
  await expect(page).toHaveURL(/#\/kraft\/live\//)
  await expect(page.getByRole('heading', { name: 'Reißen' })).toBeVisible()
  await expect(page.getByText('Satz 1 von 4')).toBeVisible()

  await page.getByLabel('Gewicht', { exact: true }).fill('80')
  await expect(page.getByLabel('Wdh.', { exact: true })).toHaveValue('3')
  // three digits per repetition, focus moves on by itself
  await page.getByLabel('Geschwindigkeit Wdh. 1').click()
  await page.keyboard.type('122120108')
  await expect(page.getByLabel('Geschwindigkeit Wdh. 3')).toHaveValue('1,08')
  await expect(page.getByText(/Schnellste 1,22 · Ø 1,17 · Verlust 11,5 %/)).toBeVisible()
  await page.getByRole('button', { name: 'Satz speichern' }).click()
  await expect(page.getByRole('button', { name: 'Satz 1 bearbeiten' })).toContainText('80 kg × 3')
  await expect(page.getByRole('button', { name: 'Satz 1 bearbeiten' })).toContainText('✓ Im Ziel')
  await expect(page.getByRole('status').filter({ hasText: 'Satz 1: Im Ziel.' })).toBeVisible()

  // weight stays, + step adds 2.5 kg
  await page.getByRole('button', { name: 'Gewicht erhöhen' }).click()
  await expect(page.getByLabel('Gewicht', { exact: true })).toHaveValue('82,5')
  await expect(page.getByLabel('Geschwindigkeit Wdh. 1')).toHaveValue('')
  await page.getByRole('radio', { name: 'Nur Ø' }).click()
  await page.getByLabel('Ø Geschw.', { exact: true }).fill('1,15')
  await page.getByLabel('Geschw.-Verlust', { exact: true }).fill('25')
  await page.getByLabel('Geschw.-Verlust', { exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: 'Satz 2 bearbeiten' })).toContainText('! Verlust zu hoch')
  await expect(page.getByText('Satz 3 von 4')).toBeVisible()

  // invalid velocity is rejected
  await page.getByLabel('Ø Geschw.', { exact: true }).fill('9')
  await page.getByRole('button', { name: 'Satz speichern' }).click()
  await expect(page.getByText('0,01–5,00 m/s')).toBeVisible()
  await page.getByLabel('Ø Geschw.', { exact: true }).fill('')

  // switch exercise via tab
  await page.getByRole('navigation', { name: 'Übungen' }).getByRole('button', { name: /Kniebeuge/ }).click()
  await expect(page.getByRole('heading', { name: 'Kniebeuge' })).toBeVisible()
  await expect(page.getByLabel('Wdh.', { exact: true })).toHaveValue('5')

  // set ended early: 3 of 5 repetitions
  await page.getByLabel('Gewicht', { exact: true }).fill('150')
  await page.getByLabel('Geschwindigkeit Wdh. 1').click()
  await page.keyboard.type('051046039')
  await expect(page.getByText('Stopp unter 0,41')).toBeVisible()
  await page.getByRole('button', { name: 'Nur 3 geschafft' }).click()
  await page.getByRole('button', { name: 'Satz speichern' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Nicht alle Wdh.' })).toContainText('nächster Satz leichter')
  await expect(page.getByLabel('Wdh.', { exact: true })).toHaveValue('5')

  // reload resumes
  await page.reload()
  await expect(page.getByText('3 Sätze')).toBeVisible()

  await page.getByRole('button', { name: 'Beenden' }).click()
  await page.getByRole('dialog').getByRole('radio', { name: /^7 –/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Abschließen' }).click()
  await expect(page).toHaveURL(/#\/kraft\/[^l]/)
  await expect(page.getByText('Arbeitssätze im Ziel')).toBeVisible()
  await expect(page.getByText('1/3')).toBeVisible()

  await page.goto('/#/kraft?tab=analyse')
  await expect(page.getByText('Last-Geschwindigkeits-Profil')).toBeVisible()
  await expect(page.getByText('Kein Profil')).toBeVisible()
  await expect(page.getByText('Gewicht und Geschwindigkeit je Trainingsphase')).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'E2E-Plan' })).toBeVisible()
})

test('plan editor: add block and save', async ({ page }) => {
  await onboard(page)
  await page.goto('/#/plan')
  await page.getByRole('button', { name: 'Neuer Plan' }).click()
  await expect(page).toHaveURL(/#\/plan\//)
  await page.getByRole('tab', { name: /Di/ }).click()
  await page.getByRole('button', { name: 'Kraft', exact: true }).click()
  await page.getByRole('button', { name: 'Übung', exact: true }).click()
  await page.getByLabel('Ziel m/s').fill('0,4')
  await expect(page.getByText('Ungespeicherte Änderungen')).toBeVisible()
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('Alle Änderungen gespeichert')).toBeVisible()
  await page.reload()
  await page.getByRole('tab', { name: /Di/ }).click()
  await expect(page.getByLabel('Ziel m/s')).toHaveValue('0,4')
})
