import { MessageSquareText } from 'lucide-react'
import { Badge } from '@/components/ui/misc'
import { exerciseNotes, weekNotes } from '@/analytics/notes'
import { useAppData } from '@/hooks/useAppData'
import type { CoachNote } from '@/types/entities'
import { cn } from '@/utils/cn'

export function NoteText({ note }: { note: CoachNote }) {
  return (
    <span>
      {note.deload && <Badge tone="warning" className="mr-1.5 align-middle">Deload</Badge>}
      {note.loadPct !== null && <span className="num font-medium">Gewicht ca. {note.loadPct} %{note.text ? '. ' : ''}</span>}
      <span className="whitespace-pre-line">{note.text}</span>
    </span>
  )
}

function Box({ notes, title, className }: { notes: CoachNote[]; title?: string; className?: string }) {
  if (notes.length === 0) return null
  return (
    <div className={cn('flex gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-sm', className)}>
      <MessageSquareText size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 space-y-1">
        {title && <div className="text-xs font-medium text-fg-2">{title}</div>}
        {notes.map((n) => <div key={n.id}><NoteText note={n} /></div>)}
      </div>
    </div>
  )
}

export function WeekNote({ date, className }: { date: string; className?: string }) {
  const { coachNotes } = useAppData()
  return <Box notes={weekNotes(coachNotes, date)} title="Notiz zu dieser Woche" className={className} />
}

/** `withWeek`: also shows the note of the week (weight room, where the start page is not visible). */
export function ExerciseNote({ exerciseId, date, planId, withWeek, className }: { exerciseId: string; date: string; planId: string | null; withWeek?: boolean; className?: string }) {
  const { coachNotes } = useAppData()
  return <Box notes={[...exerciseNotes(coachNotes, exerciseId, date, planId), ...(withWeek ? weekNotes(coachNotes, date) : [])]} className={className} />
}
