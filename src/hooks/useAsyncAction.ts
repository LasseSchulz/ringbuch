import { useCallback, useRef, useState } from 'react'
import { useToast } from '@/components/ui/Toast'

/** Runs an async action once at a time and reports errors as toast. */
export function useAsyncAction() {
  const toast = useToast()
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
      if (running.current) return undefined
      running.current = true
      setBusy(true)
      try {
        const r = await fn()
        if (success) toast.show(success)
        return r
      } catch (e) {
        toast.show(e instanceof Error ? e.message : 'Unbekannter Fehler', { tone: 'error' })
        return undefined
      } finally {
        running.current = false
        setBusy(false)
      }
    },
    [toast],
  )
  return { run, busy }
}
