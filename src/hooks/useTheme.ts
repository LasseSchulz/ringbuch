import { useEffect } from 'react'
import type { AppSettings } from '@/types/entities'

/** Mirrors the theme setting to <html data-theme> and localStorage (read before first paint). */
export function useApplyTheme(theme: AppSettings['theme']) {
  useEffect(() => {
    const apply = () => {
      const resolved = theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : theme
      document.documentElement.dataset.theme = resolved
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'light' ? '#F5F7FA' : '#090C12')
    }
    localStorage.setItem('ringbuch.theme', theme)
    apply()
    if (theme !== 'system') return
    const mq = matchMedia('(prefers-color-scheme: light)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
}
