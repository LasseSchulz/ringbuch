/**
 * Special strength plan ("Rotationsprogramm") from an Excel file → exercises inside the existing weekly plans.
 *
 * Expected layout: one sheet per phase named "KW 42-47"; side by side the tables "Tag 1", "Tag 2", …
 * with the columns Übung | Sätze / Wdh. | Gewicht | Notizen.
 *
 * A sheet belongs to the weekly plan with the same calendar weeks. Its days fill the plan's
 * "Spezielle Kraft" blocks in weekday order (first block = Tag 1). Nothing else in the plan changes.
 */
import { findOrCreateExercise, savePlan } from '@/database/strength'
import type { ExerciseCategory, Id, PlanBlock, PlanStrengthItem, TrainingPlan, Weekday } from '@/types/entities'
import { isoWeek } from '@/utils/dates'
import { newId } from '@/utils/id'
import type { Sheet } from './xlsx'

export interface SpecialExercise {
  name: string
  sets: number
  reps: number
  repsText: string
  note: string | null
}

export interface SpecialPhase {
  sheet: string
  fromWeek: number
  toWeek: number
  days: { label: string; exercises: SpecialExercise[] }[]
  /** Remarks of the coach outside the tables. */
  hints: string[]
}

const colNo = (ref: string) => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)
const rowNo = (ref: string) => Number(ref.replace(/\D/g, ''))

export function parseSetsReps(text: string): { sets: number; reps: number; repsText: string } | null {
  const m = text.trim().match(/^(\d+)\s*[x×]\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*(.*)$/i)
  if (!m) return null
  const perSide = /seite/i.test(m[4])
  return { sets: Number(m[1]), reps: Number(m[2]), repsText: `${m[2]}${m[3] ? `–${m[3]}` : ''}${perSide ? ' pro Seite' : ''}` }
}

export function parseSpecialPlan(sheets: Sheet[]): SpecialPhase[] {
  const phases: SpecialPhase[] = []
  for (const s of sheets) {
    const kw = s.name.match(/KW\s*:?\s*(\d{1,2})\s*[-–]\s*(\d{1,2})/i)
    if (!kw) continue
    const grid = new Map<string, string>()
    for (const [ref, v] of Object.entries(s.cells)) grid.set(`${rowNo(ref)}|${colNo(ref)}`, v.replace(/\s+/g, ' ').trim())
    const at = (r: number, c: number) => grid.get(`${r}|${c}`) ?? ''
    const cells = [...grid.entries()].map(([k, v]) => ({ r: Number(k.split('|')[0]), c: Number(k.split('|')[1]), v })).sort((a, b) => a.r - b.r || a.c - b.c)
    const heads = cells.filter((x) => /^Tag\s*\d+$/i.test(x.v))
    const used = new Set<string>()
    const days = heads.map((h) => {
      const label = h.v
      used.add(`${h.r}|${h.c}`)
      const exercises: SpecialExercise[] = []
      for (const x of cells) {
        if (x.c !== h.c || x.r <= h.r) continue
        const sr = parseSetsReps(at(x.r, h.c + 1))
        if (!sr) continue
        for (let k = 0; k < 4; k++) used.add(`${x.r}|${h.c + k}`)
        const note = [at(x.r, h.c + 2), at(x.r, h.c + 3)].filter(Boolean).join(' · ')
        exercises.push({ name: x.v.slice(0, 60), ...sr, note: note.slice(0, 200) || null })
      }
      return { label, exercises }
    })
    const firstRow = Math.min(...heads.map((h) => h.r))
    const hints = cells
      .filter((x) => !used.has(`${x.r}|${x.c}`) && x.r !== firstRow + 1 && !/^Rotationsprogramm$|:$/i.test(x.v))
      .map((x) => x.v)
    if (days.some((d) => d.exercises.length)) phases.push({ sheet: s.name, fromWeek: Number(kw[1]), toWeek: Number(kw[2]), days: days.filter((d) => d.exercises.length), hints })
  }
  return phases
}

export const isSpecialBlock = (b: PlanBlock) => /spezielle\s+kraft|rotationsprogramm/i.test(`${b.title} ${b.text ?? ''}`)

export interface SpecialMatch {
  phase: SpecialPhase
  plan: TrainingPlan | null
  targets: { weekday: Weekday; blockId: Id; day: SpecialPhase['days'][number] }[]
  problem: string | null
}

export function matchSpecialPlan(phases: SpecialPhase[], plans: TrainingPlan[]): SpecialMatch[] {
  return phases.map((phase) => {
    const plan =
      plans
        .filter((p) => isoWeek(p.startDate).week === phase.fromWeek && isoWeek(p.endDate).week === phase.toWeek)
        .sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null
    if (!plan) return { phase, plan, targets: [], problem: 'Kein Trainingsplan für diese Wochen. Importiere zuerst den Wochenplan (PDF).' }
    const blocks = plan.days.flatMap((d) => d.blocks.filter(isSpecialBlock).map((b) => ({ weekday: d.weekday, blockId: b.id })))
    const targets = blocks.slice(0, phase.days.length).map((b, i) => ({ ...b, day: phase.days[i] }))
    const problem =
      blocks.length === 0
        ? 'Im Wochenplan gibt es keinen Block „Spezielle Kraft“.'
        : blocks.length !== phase.days.length
          ? `Excel hat ${phase.days.length} Tage, der Wochenplan ${blocks.length} Blöcke „Spezielle Kraft“. Zugeordnet werden ${targets.length}.`
          : null
    return { phase, plan, targets, problem }
  })
}

const category = (name: string): ExerciseCategory => (/squat/i.test(name) ? 'squat' : 'other')

export async function applySpecialPlan(matches: SpecialMatch[], athleteId: Id): Promise<number> {
  let n = 0
  for (const m of matches) {
    if (!m.plan || m.targets.length === 0) continue
    const plan = structuredClone(m.plan)
    for (const t of m.targets) {
      const items: PlanStrengthItem[] = []
      for (const e of t.day.exercises) {
        const ex = await findOrCreateExercise(athleteId, e.name, category(e.name))
        items.push({ id: newId(), exerciseId: ex.id, sets: e.sets, reps: e.reps, repsText: e.repsText, targetVelocityMps: null, velocityLossPct: null, note: e.note })
      }
      plan.days = plan.days.map((d) => ({
        ...d,
        blocks: d.blocks.map((b) => (b.id === t.blockId ? { ...b, title: /spezielle\s+kraft/i.test(b.title) ? b.title : 'Spezielle Kraft', kind: 'strength' as const, strengthItems: items, throwItems: [], text: ['Rotationsprogramm', ...m.phase.hints].join('\n').slice(0, 1000) } : b)),
      }))
    }
    await savePlan(plan)
    n++
  }
  return n
}
