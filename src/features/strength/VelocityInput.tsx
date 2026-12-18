import { useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Chips'
import { stopVelocity, summarizeReps } from '@/analytics/strength'
import { cn } from '@/utils/cn'
import { fmtMps } from '@/utils/units'
import { feedbackFor, fmtLoss } from './feedback'
import { parseRepVelocities, typeVelocity, type VelocityMode } from './setInput'

export function VelocityModePicker({ value, onChange }: { value: VelocityMode; onChange: (m: VelocityMode) => void }) {
  return (
    <Segmented
      size="sm"
      ariaLabel="Geschwindigkeit eintragen"
      options={[{ value: 'reps', label: 'Jede Wdh.' }, { value: 'mean', label: 'Nur Ø' }, { value: 'off', label: 'Ohne' }]}
      value={value}
      onChange={onChange}
    />
  )
}

/** One box per repetition. Three digits ("072") complete a box and move on to the next one. */
export function RepVelocityInputs({ count, values, onChange, error, targets, onStopped, onEnter }: {
  count: number
  values: string[]
  onChange: (v: string[]) => void
  error?: string
  targets: { targetVelocityMps: number | null; velocityLossPct: number | null; plannedReps?: number | null } | null
  /** Called with the number of repetitions done when the athlete ended the set early. */
  onStopped?: (reps: number) => void
  onEnter?: () => void
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const n = Math.min(Math.max(count, 0), 30)
  const parsed = parseRepVelocities(values, n)
  const sum = parsed ? summarizeReps(parsed) : null
  const complete = !!parsed && parsed.length > 0 && parsed[parsed.length - 1] !== null
  const fb = complete && sum ? feedbackFor({ reps: n, repVelocitiesMps: parsed, meanVelocityMps: sum.mean, velocityLossPct: sum.lossPct }, targets) : null
  const done = parsed ? parsed.findLastIndex((v) => v !== null) + 1 : 0
  const limit = sum && sum.captured > 0 ? stopVelocity(sum.fastest, targets?.velocityLossPct ?? null) : null
  return (
    <div>
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Geschwindigkeit pro Wiederholung in m/s">
        {Array.from({ length: n }, (_, i) => (
          <label key={i} className={cn('rounded-lg border bg-bg px-1 pt-0.5 text-center', error && !parsed ? 'border-danger' : 'border-line focus-within:border-accent')}>
            <span className="block text-[10px] text-fg-3">{i + 1}.</span>
            <input
              ref={(el) => { refs.current[i] = el }}
              aria-label={`Geschwindigkeit Wdh. ${i + 1}`}
              inputMode="decimal"
              enterKeyHint={i === n - 1 ? 'done' : 'next'}
              autoComplete="off"
              style={{ outline: 'none' }}
              className={cn('num h-8 w-full min-w-0 bg-transparent text-center text-lg font-semibold outline-none placeholder:text-sm placeholder:font-normal placeholder:text-fg-3', limit !== null && parsed?.[i] != null && parsed[i]! < limit && 'text-warning')}
              placeholder="0,00"
              value={values[i] ?? ''}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                const before = values[i] ?? ''
                const t = typeVelocity(e.target.value)
                const next = Array.from({ length: Math.max(n, values.length) }, (_, k) => values[k] ?? '')
                next[i] = t.text
                onChange(next)
                if (t.done && t.text.length >= before.length) refs.current[i + 1]?.focus()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (i < n - 1) refs.current[i + 1]?.focus()
                  else onEnter?.()
                } else if (e.key === 'Backspace' && !values[i] && i > 0) {
                  e.preventDefault()
                  refs.current[i - 1]?.focus()
                }
              }}
            />
          </label>
        ))}
      </div>
      <div className="mt-1.5 flex min-h-8 items-center gap-2">
      <p className="num min-w-0 flex-1 text-xs text-fg-2" aria-live="polite">
        {error && !parsed ? (
          <span className="text-danger" role="alert">{error}</span>
        ) : sum && sum.captured > 0 ? (
          <>
            Schnellste {fmtMps(sum.fastest)} · Ø {fmtMps(sum.mean)} · Verlust {fmtLoss(complete ? sum.lossPct : null)}
            {!complete && limit !== null && ` · Stopp unter ${fmtMps(limit)}`}
            {fb && <span className={cn('font-medium', fb.cls)}> · {fb.mark} {fb.label}</span>}
          </>
        ) : (
          'm/s vom Sensor, z. B. 072 tippen für 0,72'
        )}
      </p>
      {onStopped && done > 0 && done < n && <Button size="sm" onClick={() => onStopped(done)}>Nur {done} geschafft</Button>}
      </div>
    </div>
  )
}
