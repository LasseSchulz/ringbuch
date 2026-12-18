import { FileUp, LineChart, BarChart3, Database, Dumbbell, Activity, HeartPulse, LayoutDashboard, Medal, CalendarRange, Settings, Target, MoveVertical, Timer } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export const NAV_MAIN: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/training', label: 'Stoßtraining', icon: Target },
  { to: '/kraft', label: 'Kraftraum', icon: Dumbbell },
  { to: '/plan', label: 'Trainingsplan', icon: CalendarRange },
  { to: '/bloecke', label: 'Trainingsblöcke', icon: LineChart },
  { to: '/wettkaempfe', label: 'Wettkämpfe', icon: Medal },
  { to: '/sprints', label: 'Sprints', icon: Timer },
  { to: '/sprungtests', label: 'Sprungtests', icon: MoveVertical },
  { to: '/erholung', label: 'Erholung', icon: HeartPulse },
  { to: '/analysen', label: 'Analysen', icon: BarChart3 },
]

export const NAV_SYSTEM: NavItem[] = [
  { to: '/daten', label: 'Datenverwaltung', icon: Database },
  { to: '/einstellungen', label: 'Einstellungen', icon: Settings },
]

/** Modules of later phases. Shown as roadmap only – they are not links and do not pretend to work. */
export const ROADMAP: { label: string; phase: number; icon: LucideIcon }[] = [
  { label: 'Enode-CSV-Import (braucht Exportdatei)', phase: 2, icon: FileUp },
  { label: 'Erweiterte Analysen', phase: 4, icon: Activity },
  { label: 'Periodisierung & Belastungssteuerung', phase: 5, icon: LineChart },
]

/** Pages that only the athlete has. */
export const ATHLETE_ONLY = ['/erholung']
