import { useMemo } from 'react'
import { blockReport, seasonReport, type BlockReport } from '@/analytics/blocks'
import { deloadWeeks } from '@/analytics/notes'
import { useAppData } from '@/hooks/useAppData'

function useReportData() {
  const { sessions, throws, strengthSessions, strengthSets, jumpTests, sprintSessions, checkIns, coachNotes } = useAppData()
  return useMemo(() => ({ deload: deloadWeeks(coachNotes), data: { sessions, throws, strengthSessions, strengthSets, jumpTests, sprintSessions, checkIns } }), [sessions, throws, strengthSessions, strengthSets, jumpTests, sprintSessions, checkIns, coachNotes])
}

/** One report per training plan, oldest first. */
export function useBlockReports(): BlockReport[] {
  const { plans, today } = useAppData()
  const { deload, data } = useReportData()
  return useMemo(() => [...plans].sort((a, b) => a.startDate.localeCompare(b.startDate)).map((p) => blockReport(p, plans, data, deload, today)), [plans, data, deload, today])
}

/** One report per season, oldest first. */
export function useSeasonReports(): BlockReport[] {
  const { plans, seasons, today } = useAppData()
  const { deload, data } = useReportData()
  return useMemo(() => [...seasons].sort((a, b) => a.startDate.localeCompare(b.startDate)).map((s) => seasonReport(s, plans, data, deload, today)), [seasons, plans, data, deload, today])
}
