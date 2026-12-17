import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { getDataMode, getDb, type DataMode } from '@/database/db'
import { getSettings } from '@/database/repositories'
import type { AppSettings, AthleteProfile, Season, Throw, TrainingSession } from '@/types/entities'
import { todayLocal } from '@/utils/dates'

interface AppData {
  ready: boolean
  mode: DataMode
  settings: AppSettings
  athlete: AthleteProfile | null
  seasons: Season[]
  sessions: TrainingSession[]
  throws: Throw[]
  today: string
  /** Season chosen in the header; defaults to the season containing today, else the latest. */
  season: Season | null
  setSeasonId: (id: string | null) => void
  activeSession: TrainingSession | null
}

const Ctx = createContext<AppData | null>(null)

export function useAppData(): AppData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAppData outside provider')
  return v
}

const SEASON_KEY = 'ringbuch.season'

export function AppDataProvider({ children }: { children: ReactNode }) {
  const db = getDb()
  const [initDone, setInitDone] = useState(false)
  useEffect(() => {
    getSettings().then(() => setInitDone(true))
  }, [])
  const settings = useLiveQuery(() => db.settings.get('app'), [])
  const athlete = useLiveQuery(async () => (settings?.athleteId ? (await db.athletes.get(settings.athleteId)) ?? null : null), [settings?.athleteId])
  const seasons = useLiveQuery(() => db.seasons.orderBy('startDate').toArray(), [])
  const sessions = useLiveQuery(() => db.sessions.orderBy('localDate').toArray(), [])
  const throws = useLiveQuery(() => db.throws.toArray(), [])

  const tz = settings?.timeZone ?? 'Europe/Berlin'
  const [today, setToday] = useState(() => todayLocal(tz))
  useEffect(() => {
    const t = setInterval(() => setToday(todayLocal(tz)), 60_000)
    return () => clearInterval(t)
  }, [tz])

  const [seasonId, setSeasonIdState] = useState<string | null>(() => localStorage.getItem(SEASON_KEY))
  const setSeasonId = (id: string | null) => {
    if (id) localStorage.setItem(SEASON_KEY, id)
    else localStorage.removeItem(SEASON_KEY)
    setSeasonIdState(id)
  }

  const value = useMemo<AppData | null>(() => {
    if (!initDone || !settings || athlete === undefined || !seasons || !sessions || !throws) return null
    const season =
      seasons.find((s) => s.id === seasonId) ??
      seasons.find((s) => s.startDate <= today && s.endDate >= today) ??
      seasons[seasons.length - 1] ??
      null
    const mine = athlete ? sessions.filter((s) => s.athleteId === athlete.id) : []
    const activeSession = mine.filter((s) => s.status === 'active').sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null
    return {
      ready: true,
      mode: getDataMode(),
      settings,
      athlete,
      seasons,
      sessions: mine,
      throws: athlete ? throws.filter((t) => t.athleteId === athlete.id) : [],
      today,
      season,
      setSeasonId,
      activeSession,
    }
  }, [initDone, settings, athlete, seasons, sessions, throws, seasonId, today])

  if (!value) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-fg-2" role="status">
        Daten werden geladen …
      </div>
    )
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
