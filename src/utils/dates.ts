import type { LocalDate } from '@/types/entities'

export const DEFAULT_TIME_ZONE = 'Europe/Berlin'

/** Training day (YYYY-MM-DD) of an absolute moment in the given time zone. */
export function toLocalDate(date: Date, timeZone = DEFAULT_TIME_ZONE): LocalDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function todayLocal(timeZone = DEFAULT_TIME_ZONE): LocalDate {
  return toLocalDate(new Date(), timeZone)
}

/** Pure calendar arithmetic on YYYY-MM-DD strings (UTC based, DST safe). */
export function parseLocalDate(d: LocalDate): Date {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day))
}

export function formatLocalDateIso(d: Date): LocalDate {
  return d.toISOString().slice(0, 10)
}

export function addDays(d: LocalDate, n: number): LocalDate {
  const x = parseLocalDate(d)
  x.setUTCDate(x.getUTCDate() + n)
  return formatLocalDateIso(x)
}

export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round((parseLocalDate(a).getTime() - parseLocalDate(b).getTime()) / 86_400_000)
}

/** Monday of the ISO week containing d. */
export function startOfIsoWeek(d: LocalDate): LocalDate {
  const x = parseLocalDate(d)
  const dow = (x.getUTCDay() + 6) % 7
  return addDays(d, -dow)
}

export function isoWeek(d: LocalDate): { year: number; week: number } {
  const x = parseLocalDate(d)
  const dow = (x.getUTCDay() + 6) % 7
  x.setUTCDate(x.getUTCDate() - dow + 3) // Thursday of this week
  const year = x.getUTCFullYear()
  const yearStart = Date.UTC(year, 0, 1)
  const week = Math.ceil(((x.getTime() - yearStart) / 86_400_000 + 1) / 7)
  return { year, week }
}

export function startOfMonth(d: LocalDate): LocalDate {
  return d.slice(0, 8) + '01'
}

export function isBetween(d: LocalDate, from: LocalDate | null, to: LocalDate | null): boolean {
  return (from === null || d >= from) && (to === null || d <= to)
}

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
const shortFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const longFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const weekdayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'UTC' })

export const fmtDate = (d: LocalDate) => dateFmt.format(parseLocalDate(d))
export const fmtDateShort = (d: LocalDate) => shortFmt.format(parseLocalDate(d))
export const fmtDateLong = (d: LocalDate) => longFmt.format(parseLocalDate(d))
export const fmtMonth = (d: LocalDate) => monthFmt.format(parseLocalDate(d))
export const fmtWeekday = (d: LocalDate) => weekdayFmt.format(parseLocalDate(d))

export function fmtTime(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso))
}

export function fmtDateTime(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(iso))
}
