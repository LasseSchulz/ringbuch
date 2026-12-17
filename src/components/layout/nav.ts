import { BarChart3, Database, Dumbbell, Activity, HeartPulse, LayoutDashboard, Medal, NotebookPen, CalendarRange, Settings, Target, Timer } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export const NAV_MAIN: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/training', label: 'Stoßtraining', icon: Target },
  { to: '/analysen', label: 'Analysen', icon: BarChart3 },
]

export const NAV_SYSTEM: NavItem[] = [
  { to: '/daten', label: 'Datenverwaltung', icon: Database },
  { to: '/einstellungen', label: 'Einstellungen', icon: Settings },
]

/** Modules of later phases. Shown as roadmap only – they are not links and do not pretend to work. */
export const ROADMAP: { label: string; phase: number; icon: LucideIcon }[] = [
  { label: 'Kraftraum & Enode-Import', phase: 2, icon: Dumbbell },
  { label: 'Recovery & Readiness', phase: 2, icon: HeartPulse },
  { label: 'Wettkämpfe', phase: 3, icon: Medal },
  { label: 'Athletik-Tests', phase: 3, icon: Timer },
  { label: 'Technik-Journal', phase: 3, icon: NotebookPen },
  { label: 'Erweiterte Analysen', phase: 4, icon: Activity },
  { label: 'Trainingsplanung', phase: 5, icon: CalendarRange },
]
