import { useMemo } from 'react'
import { blockReport, type BlockReport } from '@/analytics/blocks'
import { deloadWeeks } from '@/analytics/notes'
import { useAppData } from '@/hooks/useAppData'

/** One report per training plan, oldest first. */
export function useBlockReports(): BlockReport[] {
  const { plans, sessions, throws, strengthSessions, strengthSets, jumpTests, coachNotes, today } = useAppData()
  return useMemo(() => {
    const deload = deloadWeeks(coachNotes)
    return [...plans].sort((a, b) => a.startDate.localeCompare(b.startDate)).map((p) => blockReport(p, plans, { sessions, throws, strengthSessions, strengthSets, jumpTests }, deload, today))
  }, [plans, sessions, throws, strengthSessions, strengthSets, jumpTests, coachNotes, today])
}
