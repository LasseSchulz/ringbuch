import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { Field, Textarea } from '@/components/ui/Form'
import type { Reflection } from '@/types/entities'

export interface ReflectionText {
  wentWell: string
  wentBadly: string
}
export const reflectionText = (r: Reflection | null | undefined): ReflectionText => ({ wentWell: r?.wentWell ?? '', wentBadly: r?.wentBadly ?? '' })
export const reflectionValue = (t: ReflectionText) => ({ wentWell: t.wentWell.trim() || null, wentBadly: t.wentBadly.trim() || null })

export function ReflectionFields({ value, onChange }: { value: ReflectionText; onChange: (v: ReflectionText) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Was lief gut?">{(id) => <Textarea id={id} rows={2} value={value.wentWell} onChange={(e) => onChange({ ...value, wentWell: e.target.value })} />}</Field>
      <Field label="Was lief schlecht?">{(id) => <Textarea id={id} rows={2} value={value.wentBadly} onChange={(e) => onChange({ ...value, wentBadly: e.target.value })} />}</Field>
    </div>
  )
}

export function ReflectionView({ of: r, className }: { of: Reflection; className?: string }) {
  if (!r.wentWell && !r.wentBadly) return null
  return (
    <ul className={className ?? 'mt-2 space-y-1 text-sm'}>
      {r.wentWell && <li className="flex items-start gap-2"><ThumbsUp size={14} className="mt-0.5 shrink-0 text-success" role="img" aria-label="Lief gut" /><span className="whitespace-pre-line">{r.wentWell}</span></li>}
      {r.wentBadly && <li className="flex items-start gap-2"><ThumbsDown size={14} className="mt-0.5 shrink-0 text-warning" role="img" aria-label="Lief schlecht" /><span className="whitespace-pre-line">{r.wentBadly}</span></li>}
    </ul>
  )
}
