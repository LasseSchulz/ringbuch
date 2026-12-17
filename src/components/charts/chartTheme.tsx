import type { ReactNode } from 'react'

export const axisProps = {
  stroke: 'var(--text-3)',
  tick: { fill: 'var(--text-2)', fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: 'var(--border)' },
} as const

export const gridProps = { stroke: 'var(--chart-grid)', strokeDasharray: '0', vertical: false } as const

export function ChartTooltip({ active, title, rows }: { active?: boolean; title?: ReactNode; rows: { color?: string; label: string; value: ReactNode; dashed?: boolean }[] }) {
  if (!active || rows.length === 0) return null
  return (
    <div className="min-w-[160px] rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-lg">
      {title && <div className="mb-1.5 font-medium text-fg">{title}</div>}
      <div className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-2">
            {r.color && <span className="h-0.5 w-3 shrink-0" style={{ background: r.color, borderTop: r.dashed ? `2px dashed ${r.color}` : undefined, height: r.dashed ? 0 : 2 }} aria-hidden />}
            <span className="flex-1 text-fg-2">{r.label}</span>
            <span className="num font-semibold text-fg">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function Legend({ items }: { items: { color: string; label: string; shape?: 'line' | 'dashed' | 'dot' | 'square' | 'diamond' }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.shape === 'dot' ? (
            <span className="h-2 w-2 rounded-full" style={{ background: i.color }} />
          ) : i.shape === 'diamond' ? (
            <span className="h-2 w-2 rotate-45" style={{ background: i.color }} />
          ) : i.shape === 'square' ? (
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.color }} />
          ) : (
            <span className="w-4" style={{ borderTop: `2px ${i.shape === 'dashed' ? 'dashed' : 'solid'} ${i.color}` }} />
          )}
          {i.label}
        </li>
      ))}
    </ul>
  )
}
