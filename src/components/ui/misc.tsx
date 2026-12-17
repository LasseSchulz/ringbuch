import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { cn } from '@/utils/cn'

export function EmptyState({ icon: Icon, title, text, action, className }: { icon: LucideIcon; title: string; text?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-surface-2 text-fg-2">
        <Icon size={20} aria-hidden />
      </div>
      <p className="text-sm font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-fg-2">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'; className?: string }) {
  const t = {
    neutral: 'bg-surface-2 text-fg-2 border-line',
    accent: 'bg-accent-soft text-accent border-transparent',
    success: 'bg-success-soft text-success border-transparent',
    warning: 'bg-warning-soft text-warning border-transparent',
    danger: 'bg-danger-soft text-danger border-transparent',
  }[tone]
  return <span className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none', t, className)}>{children}</span>
}

/** Delta indicator: icon + sign + text, so it never relies on colour alone. */
export function Delta({ value, format, higherIsBetter = true, className }: { value: number | null; format: (v: number) => string; higherIsBetter?: boolean; className?: string }) {
  if (value === null || !Number.isFinite(value)) return <span className={cn('text-fg-3', className)}>–</span>
  const r = Math.round(value)
  const good = r === 0 ? null : (r > 0) === higherIsBetter
  const Icon = r === 0 ? Minus : r > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={cn('num inline-flex items-center gap-0.5 font-medium', good === null ? 'text-fg-2' : good ? 'text-success' : 'text-danger', className)}>
      <Icon size={14} aria-hidden />
      {format(value)}
    </span>
  )
}

export function KpiCard({ label, value, unit, sub, footer, tone, title }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; footer?: ReactNode; tone?: 'accent'; title?: string }) {
  return (
    <div title={title} className={cn('flex min-w-0 flex-col rounded-2xl border bg-surface p-4 shadow-[var(--shadow)]', tone === 'accent' ? 'border-accent/40' : 'border-line')}>
      <div className="truncate text-xs font-medium text-fg-2">{label}</div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="num truncate text-2xl font-semibold tracking-tight sm:text-[28px]">{value}</span>
        {unit && <span className="text-sm text-fg-2">{unit}</span>}
      </div>
      {sub && <div className="mt-1 truncate text-xs text-fg-2">{sub}</div>}
      {footer && <div className="mt-auto pt-2 text-xs">{footer}</div>}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-fg-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, className }: { label: string; value: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="truncate text-[11px] font-medium uppercase tracking-wide text-fg-3">{label}</div>
      <div className="num mt-0.5 truncate text-base font-semibold">{value}</div>
    </div>
  )
}
