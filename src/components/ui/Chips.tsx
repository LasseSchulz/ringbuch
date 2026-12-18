import type { ReactNode } from 'react'
import { cn } from '@/utils/cn'

export interface ChipOption<T extends string | number> {
  value: T
  label: ReactNode
  hint?: string
}

interface BaseProps<T extends string | number> {
  options: ChipOption<T>[]
  size?: 'sm' | 'md' | 'lg'
  className?: string
  ariaLabel: string
  scroll?: boolean
}

const sizeCls = { sm: 'h-8 px-3 text-xs', md: 'h-10 px-3.5 text-sm', lg: 'h-12 px-4 text-base' }

function chipCls(active: boolean, size: 'sm' | 'md' | 'lg') {
  return cn(
    'num inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border font-medium transition-colors select-none',
    sizeCls[size],
    active ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-surface-2 text-fg-2 hover:border-line-strong hover:text-fg',
  )
}

/** Single choice. Rendered as radio group for screen readers. */
export function ChipSelect<T extends string | number>({ options, value, onChange, size = 'md', className, ariaLabel, scroll }: BaseProps<T> & { value: T | null; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('flex gap-2', scroll ? '-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]' : 'flex-wrap', className)}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} title={o.hint} className={chipCls(o.value === value, size)} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Multiple choice (toggle). */
export function ChipMulti<T extends string | number>({ options, values, onChange, size = 'md', className, ariaLabel, scroll }: BaseProps<T> & { values: T[]; onChange: (v: T[]) => void }) {
  return (
    <div role="group" aria-label={ariaLabel} className={cn('flex gap-2', scroll ? '-mx-1 overflow-x-auto px-1 pb-1' : 'flex-wrap', className)}>
      {options.map((o) => {
        const active = values.includes(o.value)
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={active}
            className={chipCls(active, size)}
            onClick={() => onChange(active ? values.filter((v) => v !== o.value) : [...values, o.value])}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange, ariaLabel, className, size = 'md' }: { options: ChipOption<T>[]; value: T; onChange: (v: T) => void; ariaLabel: string; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('inline-flex rounded-lg border border-line bg-surface-2 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'whitespace-nowrap rounded-md px-3 font-medium transition-colors',
            size === 'sm' ? 'h-7 text-xs' : 'h-9 text-sm',
            o.value === value ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-fg-2 hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Numeric scale picker (e.g. 1–5 or RPE 0–10) with labels. */
export function ScalePicker({ min, max, value, onChange, labels, ariaLabel }: { min: number; max: number; value: number | null; onChange: (v: number | null) => void; labels?: Record<number, string>; ariaLabel: string }) {
  const nums = Array.from({ length: max - min + 1 }, (_, i) => min + i)
  return (
    <div>
      <div role="radiogroup" aria-label={ariaLabel} className="flex gap-1.5">
        {nums.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={labels?.[n] ? `${n} – ${labels[n]}` : String(n)}
            onClick={() => onChange(value === n ? null : n)}
            className={cn(
              'num h-11 min-w-0 flex-1 rounded-lg border text-sm font-semibold transition-colors',
              value === n ? 'border-accent bg-accent text-white' : 'border-line bg-surface-2 text-fg-2 hover:text-fg',
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="mt-1.5 h-4 text-xs text-fg-2">{value !== null && labels?.[value] ? `${value} = ${labels[value]}` : value === null ? 'Nicht angegeben' : ''}</p>
    </div>
  )
}
