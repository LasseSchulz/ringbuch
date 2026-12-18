import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Form'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import { signIn } from '@/services/sync/manager'

export function SignInForm({ onDone }: { onDone?: () => void }) {
  const { run, busy } = useAsyncAction()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        void run(async () => {
          await signIn(email, password)
          setPassword('')
          onDone?.()
        })
      }}
    >
      <Field label="E-Mail">{(id) => <Input id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />}</Field>
      <Field label="Passwort">{(id) => <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}</Field>
      <p className="text-xs text-fg-3">Athlet: Deine Trainingsdaten werden verschlüsselt in dein Supabase-Projekt übertragen und dort gespeichert. Du kannst die Kopie dort jederzeit löschen. Trainer: Du siehst danach die Daten deines Athleten.</p>
      <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Wird abgeglichen …' : 'Anmelden und abgleichen'}</Button>
    </form>
  )
}
