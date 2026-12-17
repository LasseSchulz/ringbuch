import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useEffect } from 'react'
import { AppDataProvider, useAppData } from '@/hooks/useAppData'
import { useApplyTheme } from '@/hooks/useTheme'
import { ToastProvider, useToast } from '@/components/ui/Toast'
import { AppShell, MorePage } from '@/components/layout/AppShell'
import { Dashboard } from '@/features/dashboard/Dashboard'
import { SessionList } from '@/features/throwing/SessionList'
import { CompareSessions, SessionDetail } from '@/features/throwing/SessionDetail'
import { StartSession } from '@/features/throwing/StartSession'
import { LiveMode } from '@/features/throwing/LiveMode'
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage'
import { DataPage } from '@/features/data/DataPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { Onboarding } from '@/features/onboarding/Onboarding'
import { ErrorBoundary } from './ErrorBoundary'
import { useRegisterSW } from 'virtual:pwa-register/react'

function UpdatePrompt() {
  const toast = useToast()
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({ immediate: true })
  useEffect(() => {
    if (needRefresh) toast.show('Neue Version verfügbar.', { tone: 'info', durationMs: 60_000, action: { label: 'Aktualisieren', onClick: () => void updateServiceWorker(true) } })
  }, [needRefresh, toast, updateServiceWorker])
  return null
}

function Routed() {
  const { settings } = useAppData()
  useApplyTheme(settings.theme)
  if (!settings.onboardingDone) {
    return (
      <Routes>
        <Route path="*" element={<Onboarding />} />
      </Routes>
    )
  }
  return (
    <Routes>
      <Route path="/live/:id" element={<LiveMode />} />
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="training" element={<SessionList />} />
        <Route path="training/vergleich" element={<CompareSessions />} />
        <Route path="training/:id" element={<SessionDetail />} />
        <Route path="eintragen" element={<StartSession />} />
        <Route path="analysen" element={<AnalyticsPage />} />
        <Route path="daten" element={<DataPage />} />
        <Route path="einstellungen" element={<SettingsPage />} />
        <Route path="mehr" element={<MorePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppDataProvider>
          <HashRouter>
            <Routed />
          </HashRouter>
          <UpdatePrompt />
        </AppDataProvider>
      </ToastProvider>
    </ErrorBoundary>
  )
}
