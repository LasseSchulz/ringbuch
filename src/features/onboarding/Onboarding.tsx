import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, FlaskConical, Play } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Form'
import { ChipMulti, ChipSelect } from '@/components/ui/Chips'
import { Logo } from '@/components/layout/AppShell'
import { createAthlete, saveSeason, updateSettings } from '@/database/repositories'
import { DEFAULT_SHOT_WEIGHTS_G, DEFAULT_TECHNIQUES } from '@/database/defaults'
import { setDataMode } from '@/database/db'
import { useAppData } from '@/hooks/useAppData'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { fmtKg } from '@/utils/units'
import { requestPersistentStorage } from '@/services/backup'
import { SignInForm } from '@/features/sync/SignInForm'
import { useSync } from '@/features/sync/useSync'
import { syncAvailable, takeNotice } from '@/services/sync/manager'

function defaultSeason(today: string) {
  const y = Number(today.slice(0, 4))
  const m = Number(today.slice(5, 7))
  // Athletics season: indoor + outdoor from autumn to autumn.
  const startY = m >= 10 ? y : y - 1
  return { name: `Saison ${startY + 1}`, startDate: `${startY}-10-01`, endDate: `${startY + 1}-09-30` }
}

export function Onboarding() {
  const { settings, today } = useAppData()
  const navigate = useNavigate()
  const { run, busy } = useAsyncAction()
  const [step, setStep] = useState(0)
  const sync = useSync()
  const [notice] = useState(takeNotice)
  const [signInOpen, setSignInOpen] = useState(false)
  const [name, setName] = useState('')
  const ds = defaultSeason(today)
  const [seasonName, setSeasonName] = useState(ds.name)
  const [seasonStart, setSeasonStart] = useState(ds.startDate)
  const [seasonEnd, setSeasonEnd] = useState(ds.endDate)
  const [peak, setPeak] = useState('')
  const [weights, setWeights] = useState<number[]>([6000, 7260, 8000])
  const [compWeight, setCompWeight] = useState(7260)
  const [techniques, setTechniques] = useState<string[]>(['rotation', 'standing'])

  const finish = (startNow: boolean) =>
    run(async () => {
      const a = await createAthlete({ name })
      await saveSeason({ athleteId: a.id, name: seasonName, startDate: seasonStart, endDate: seasonEnd, peakDate: peak || null })
      const selected = new Set(weights.concat(compWeight))
      await updateSettings({
        athleteId: a.id,
        onboardingDone: true,
        competitionShotWeightG: compWeight,
        shotWeightsG: DEFAULT_SHOT_WEIGHTS_G.filter((w) => selected.has(w)),
        techniques: settings.techniques.map((t) => ({ ...t, archived: !techniques.includes(t.key) })),
      })
      await requestPersistentStorage().catch(() => null)
      navigate(startNow ? '/eintragen' : '/', { replace: true })
    })

  const steps = [
    {
      title: 'Willkommen bei RINGBUCH',
      body: (
        <div className="space-y-4 text-sm text-fg-2">
          {notice && <p role="status" className="rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-fg">{notice}</p>}
          <p>Dein Trainings- und Analysesystem fürs Kugelstoßen. Alle Daten bleiben auf diesem Gerät, auch offline und ohne Konto.</p>
          <p>Die Einrichtung dauert unter einer Minute.</p>
          <Field label="Dein Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Vor- und Nachname" autoFocus />}</Field>
          {syncAvailable() && (
            <div className="space-y-3 border-t border-line pt-4">
              {sync.signedIn ? (
                <p role="status">{sync.problem ? 'Aktualisiere zuerst die App auf diesem Gerät.' : sync.error ?? (sync.busy ? 'Deine Daten werden geladen …' : 'Angemeldet. In der Cloud liegen noch keine Daten: Öffne RINGBUCH zuerst auf dem Gerät mit deinen Daten und melde dich dort unter „Daten“ an. Trainer: Dein Athlet muss dich zuerst unter „Daten“ freischalten.')}</p>
              ) : signInOpen ? (
                <SignInForm />
              ) : (
                <Button onClick={() => setSignInOpen(true)}>Ich nutze RINGBUCH schon auf einem anderen Gerät</Button>
              )}
              {!sync.signedIn && !signInOpen && (
                <Button onClick={() => setSignInOpen(true)}>Ich bin Trainer</Button>
              )}
            </div>
          )}
        </div>
      ),
      valid: name.trim().length > 0,
    },
    {
      title: 'Aktuelle Saison',
      body: (
        <div className="space-y-4">
          <p className="text-sm text-fg-2">Saisons trennen Saisonbestleistungen und Vergleiche. Du kannst sie später jederzeit ändern.</p>
          <Field label="Name">{(id) => <Input id={id} value={seasonName} onChange={(e) => setSeasonName(e.target.value)} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Beginn">{(id) => <Input id={id} type="date" value={seasonStart} onChange={(e) => setSeasonStart(e.target.value)} />}</Field>
            <Field label="Ende">{(id) => <Input id={id} type="date" value={seasonEnd} onChange={(e) => setSeasonEnd(e.target.value)} />}</Field>
          </div>
          <Field label="Saisonhöhepunkt (optional)" hint="Für den Countdown auf dem Dashboard">
            {(id) => <Input id={id} type="date" value={peak} onChange={(e) => setPeak(e.target.value)} />}
          </Field>
        </div>
      ),
      valid: seasonName.trim() !== '' && seasonStart !== '' && seasonEnd >= seasonStart,
    },
    {
      title: 'Kugelgewichte',
      body: (
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm text-fg-2">Mit welchen Kugeln trainierst du?</p>
            <ChipMulti ariaLabel="Kugelgewichte" options={DEFAULT_SHOT_WEIGHTS_G.map((w) => ({ value: w, label: fmtKg(w) }))} values={weights} onChange={setWeights} />
          </div>
          <div>
            <p className="mb-2 text-sm text-fg-2">Wettkampfgewicht</p>
            <ChipSelect ariaLabel="Wettkampfgewicht" options={DEFAULT_SHOT_WEIGHTS_G.map((w) => ({ value: w, label: fmtKg(w) }))} value={compWeight} onChange={setCompWeight} />
          </div>
          <p className="text-xs text-fg-3">Weitere Gewichte kannst du in den Einstellungen anlegen.</p>
        </div>
      ),
      valid: weights.length > 0,
    },
    {
      title: 'Techniken',
      body: (
        <div className="space-y-3">
          <p className="text-sm text-fg-2">Welche Varianten stößt du regelmäßig? Kennzahlen werden pro Technik getrennt berechnet.</p>
          <ChipMulti ariaLabel="Techniken" options={DEFAULT_TECHNIQUES.map((t) => ({ value: t.key, label: t.label }))} values={techniques} onChange={setTechniques} />
          <p className="pt-2 text-xs text-fg-3">Kraftübungen richtest du ein, sobald der Kraftraum (Phase 2) verfügbar ist.</p>
        </div>
      ),
      valid: techniques.length > 0,
    },
  ]
  const s = steps[step]
  const last = step === steps.length - 1

  return (
    <div className="py-safe-4 flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <Logo size={36} />
          <span className="text-lg font-semibold tracking-[0.12em]">RINGBUCH</span>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-6">
          <div className="mb-5 flex gap-1.5" aria-label={`Schritt ${step + 1} von ${steps.length}`}>
            {steps.map((_, i) => (
              <div key={i} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-accent' : 'bg-surface-3'}`} />
            ))}
          </div>
          <h1 className="mb-4 text-xl font-semibold">{s.title}</h1>
          {s.body}
          <div className="mt-8 flex gap-2">
            {step > 0 && (
              <Button onClick={() => setStep(step - 1)} aria-label="Zurück">
                <ArrowLeft size={16} />
              </Button>
            )}
            <div className="flex-1" />
            {!last ? (
              <Button variant="primary" disabled={!s.valid} onClick={() => setStep(step + 1)}>
                Weiter <ArrowRight size={16} />
              </Button>
            ) : (
              <>
                <Button disabled={!s.valid || busy} onClick={() => finish(false)}>
                  Zum Dashboard
                </Button>
                <Button variant="primary" disabled={!s.valid || busy} onClick={() => finish(true)}>
                  <Play size={16} /> Erste Einheit
                </Button>
              </>
            )}
          </div>
        </div>
        {step === 0 && (
          <button
            className="mx-auto mt-5 flex items-center gap-2 text-sm text-fg-2 hover:text-fg"
            onClick={() => {
              setDataMode('demo')
              location.reload()
            }}
          >
            <FlaskConical size={15} /> Erst einmal mit Demo-Daten ansehen
          </button>
        )}
      </div>
    </div>
  )
}
