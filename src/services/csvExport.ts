import type { AppSettings, Throw, TrainingSession } from '@/types/entities'
import { toCsv } from '@/utils/csv'
import { fmtTime } from '@/utils/dates'
import { labelFor } from '@/i18n/labels'

const STATUS_DE = { valid: 'gültig', foul: 'ungültig', skipped: 'ausgelassen' } as const
const ENV_DE = { indoor: 'Halle', outdoor: 'Freiluft' } as const

export function throwsToCsv(throws: Throw[], sessions: TrainingSession[], settings: AppSettings): string {
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const rows = [...throws]
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || a.at.localeCompare(b.at))
    .map((t) => {
      const s = byId.get(t.sessionId)
      return [
        t.localDate,
        fmtTime(t.at, settings.timeZone),
        s ? labelFor(settings.sessionTypes, s.type) : '',
        t.attemptNo,
        t.distanceCm === null ? null : t.distanceCm / 100,
        t.shotWeightG / 1000,
        labelFor(settings.techniques, t.technique),
        STATUS_DE[t.status],
        t.foulReason,
        t.context === 'competition' ? 'Wettkampf' : 'Training',
        ENV_DE[t.environment],
        t.feel,
        t.tags.map((k) => labelFor(settings.techniqueTags, k)).join(', '),
        t.notes,
        t.videoUrl,
        t.sessionId,
        t.id,
      ]
    })
  return toCsv(
    ['Datum', 'Uhrzeit', 'Trainingsart', 'Versuch', 'Weite (m)', 'Kugel (kg)', 'Technik', 'Status', 'Ungültig-Grund', 'Kontext', 'Ort', 'Gefühl (1-5)', 'Technik-Tags', 'Notiz', 'Video', 'Einheit-ID', 'Stoß-ID'],
    rows,
  )
}

export function sessionsToCsv(sessions: TrainingSession[], throws: Throw[], settings: AppSettings): string {
  const count = new Map<string, { n: number; valid: number }>()
  for (const t of throws) {
    const c = count.get(t.sessionId) ?? { n: 0, valid: 0 }
    if (t.status !== 'skipped') c.n++
    if (t.status === 'valid') c.valid++
    count.set(t.sessionId, c)
  }
  const rows = [...sessions]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((s) => [
      s.localDate,
      fmtTime(s.startedAt, settings.timeZone),
      s.endedAt ? fmtTime(s.endedAt, settings.timeZone) : null,
      s.durationMin,
      labelFor(settings.sessionTypes, s.type),
      ENV_DE[s.environment],
      s.location,
      s.rpe,
      s.rpe !== null && s.durationMin !== null ? s.rpe * s.durationMin : null,
      s.quality,
      s.focusTags.map((k) => labelFor(settings.techniqueTags, k)).join(', '),
      count.get(s.id)?.n ?? 0,
      count.get(s.id)?.valid ?? 0,
      s.notes,
      s.id,
    ])
  return toCsv(
    ['Datum', 'Start', 'Ende', 'Dauer (min)', 'Trainingsart', 'Ort', 'Trainingsort', 'RPE', 'Belastung (sRPE)', 'Qualität (1-5)', 'Schwerpunkte', 'Versuche', 'Gültig', 'Notizen', 'Einheit-ID'],
    rows,
  )
}
