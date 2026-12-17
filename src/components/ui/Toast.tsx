import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react'
import { cn } from '@/utils/cn'

type Tone = 'success' | 'error' | 'info' | 'warning'
interface ToastItem {
  id: number
  tone: Tone
  message: ReactNode
  action?: { label: string; onClick: () => void }
}

interface ToastApi {
  show: (message: ReactNode, opts?: { tone?: Tone; action?: ToastItem['action']; durationMs?: number }) => void
}

const Ctx = createContext<ToastApi>({ show: () => {} })
export const useToast = () => useContext(Ctx)

const icons = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle }
const tones = { success: 'text-success', error: 'text-danger', info: 'text-accent', warning: 'text-warning' }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), [])
  const show = useCallback<ToastApi['show']>(
    (message, opts) => {
      const id = ++seq.current
      setItems((l) => [...l.slice(-2), { id, tone: opts?.tone ?? 'success', message, action: opts?.action }])
      setTimeout(() => dismiss(id), opts?.durationMs ?? (opts?.action ? 6000 : 3000))
    },
    [dismiss],
  )
  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {items.map((t) => {
          const Icon = icons[t.tone]
          return (
            <div key={t.id} className="animate-pop pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border border-line-strong bg-surface-2 px-4 py-3 text-sm shadow-lg">
              <Icon size={18} className={cn('shrink-0', tones[t.tone])} aria-hidden />
              <div className="flex-1">{t.message}</div>
              {t.action && (
                <button
                  className="font-semibold text-accent hover:underline"
                  onClick={() => {
                    t.action?.onClick()
                    dismiss(t.id)
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </Ctx.Provider>
  )
}
