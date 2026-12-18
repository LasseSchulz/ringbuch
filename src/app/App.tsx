import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { lazy, Suspense, useEffect } from 'react'
import { AppDataProvider, useAppData } from '@/hooks/useAppData'
import { useApplyTheme } from '@/hooks/useTheme'
import { ToastProvider, useToast } from '@/components/ui/Toast'
import { CompetitionsPage } from '@/features/competitions/CompetitionsPage'
import { AppShell, MorePage } from '@/components/layout/AppShell'
import { Dashboard } from '@/features/dashboard/Dashboard'
import { StartSession } from '@/features/throwing/StartSession'
import { LiveMode } from '@/features/throwing/LiveMode'
import { StrengthLive } from '@/features/strength/StrengthLive'
import { Onboarding } from '@/features/onboarding/Onboarding'
import { ErrorBoundary } from './ErrorBoundary'
import { useRegisterSW } from 'virtual:pwa-register/react'

// Less time-critical pages are loaded on demand to keep the first load small. The service worker
// precaches all chunks, so they work offline as well.
const SessionList = lazy(() => import('@/features/throwing/SessionList').then((m) => ({ default: m.SessionList })))
const SessionDetail = lazy(() => import('@/features/throwing/SessionDetail').then((m) => ({ default: m.SessionDetail })))
const CompareSessions = lazy(() => import('@/features/throwing/SessionDetail').then((m) => ({ default: m.CompareSessions })))
const AnalyticsPage = lazy(() => import('@/features/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })))
const DataPage = lazy(() => import('@/features/data/DataPage').then((m) => ({ default: m.DataPage })))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const StrengthPage = lazy(() => import('@/features/strength/StrengthPage').then((m) => ({ default: m.StrengthPage })))
const StrengthDetail = lazy(() => import('@/features/strength/StrengthDetail').then((m) => ({ default: m.StrengthDetail })))
const JumpPage = lazy(() => import('@/features/jumps/JumpPage').then((m) => ({ default: m.JumpPage })))
const SprintPage = lazy(() => import('@/features/sprints/SprintPage').then((m) => ({ default: m.SprintPage })))
const RecoveryPage = lazy(() => import('@/features/recovery/RecoveryPage').then((m) => ({ default: m.RecoveryPage })))
const BlocksPage = lazy(() => import('@/features/blocks/BlocksPage').then((m) => ({ default: m.BlocksPage })))
const PlanList = lazy(() => import('@/features/plan/PlanList').then((m) => ({ default: m.PlanList })))
const PlanEditor = lazy(() => import('@/features/plan/PlanEditor').then((m) => ({ default: m.PlanEditor })))

function UpdatePrompt() {
  const toast = useToast()
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({ immediate: true })
  useEffect(() => {
    if (needRefresh) toast.show('Neue Version verfügbar.', { tone: 'info', durationMs: 60_000, action: { label: 'Aktualisieren', onClick: () => void updateServiceWorker(true) } })
  }, [needRefresh, toast, updateServiceWorker])
  return null
}

function Routed() {
  const { settings, trainer } = useAppData()
  useApplyTheme(settings.theme)
  if (!settings.onboardingDone) {
    return (
      <Routes>
        <Route path="*" element={<Onboarding />} />
      </Routes>
    )
  }
  return (
    <Suspense fallback={<div className="p-6 text-sm text-fg-2" role="status">Wird geladen …</div>}>
    <Routes>
      {!trainer && <Route path="/live/:id" element={<LiveMode />} />}
      {!trainer && <Route path="/kraft/live/:id" element={<StrengthLive />} />}
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="training" element={<SessionList />} />
        <Route path="training/vergleich" element={<CompareSessions />} />
        <Route path="training/:id" element={<SessionDetail />} />
        {!trainer && <Route path="eintragen" element={<StartSession />} />}
        <Route path="kraft" element={<StrengthPage />} />
        <Route path="kraft/:id" element={<StrengthDetail />} />
        <Route path="plan" element={<PlanList />} />
        <Route path="plan/:id" element={<PlanEditor />} />
        <Route path="sprints" element={<SprintPage />} />
        {!trainer && <Route path="erholung" element={<RecoveryPage />} />}
        <Route path="bloecke" element={<BlocksPage />} />
        <Route path="wettkaempfe" element={<CompetitionsPage />} />
        <Route path="sprungtests" element={<JumpPage />} />
        <Route path="analysen" element={<AnalyticsPage />} />
        <Route path="daten" element={<DataPage />} />
        <Route path="einstellungen" element={<SettingsPage />} />
        <Route path="mehr" element={<MorePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </Suspense>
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
