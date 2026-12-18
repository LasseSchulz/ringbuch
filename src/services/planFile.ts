/**
 * Plan exchange file ("ringbuch-plan"). Uses names instead of internal ids, so a plan can be
 * written by hand, shared with a coach or imported into another device.
 */
import { z } from 'zod'
import { getDb } from '@/database/db'
import { findOrCreateExercise, savePlan, WEEKDAYS } from '@/database/strength'
import { updateSettings } from '@/database/repositories'
import type { AppSettings, Exercise, Id, LabeledOption, PlanBlock, TrainingPlan, Weekday } from '@/types/entities'
import { newId } from '@/utils/id'

export const PLAN_FILE_FORMAT = 'ringbuch-plan'

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const text = (max: number) => z.string().max(max).nullable().optional()

const fileSchema = z.object({
  format: z.literal(PLAN_FILE_FORMAT),
  version: z.literal(1),
  plans: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        startDate: localDate,
        endDate: localDate,
        notes: text(5000),
        days: z
          .array(
            z.object({
              weekday: z.number().int().min(1).max(7),
              blocks: z
                .array(
                  z.object({
                    title: z.string().trim().min(1).max(80),
                    kind: z.enum(['throw', 'strength', 'note']),
                    text: text(1000),
                    throws: z
                      .array(
                        z.object({
                          sets: z.number().int().min(1).max(50),
                          reps: z.number().int().min(1).max(100),
                          technique: z.string().trim().min(1).max(60),
                          shotWeightKg: z.number().min(1).max(30),
                          note: text(200),
                        }),
                      )
                      .max(30)
                      .optional(),
                    strength: z
                      .array(
                        z.object({
                          exercise: z.string().trim().min(1).max(60),
                          category: z.enum(['olympic', 'squat', 'press', 'pull', 'hinge', 'other']).optional(),
                          sets: z.number().int().min(1).max(50),
                          reps: z.number().int().min(1).max(100),
                          targetVelocityMps: z.number().min(0.01).max(5).nullable().optional(),
                          velocityLossPct: z.number().min(0).max(100).nullable().optional(),
                          note: text(200),
                          repsText: text(40),
                        }),
                      )
                      .max(30)
                      .optional(),
                  }),
                )
                .max(20),
            }),
          )
          .max(7),
      }),
    )
    .min(1)
    .max(100),
})
export type PlanFile = z.infer<typeof fileSchema>

const norm = (s: string) => s.trim().toLocaleLowerCase('de-DE')

export interface PlanImportPreview {
  ok: boolean
  errors: string[]
  file: PlanFile | null
  plans: { name: string; startDate: string; endDate: string; replaces: boolean }[]
  newExercises: string[]
  newTechniques: string[]
  newWeightsG: number[]
}

/** Validates a plan file and lists what an import would add. Touches nothing. */
export async function analyzePlanFile(raw: string, athleteId: Id, settings: AppSettings): Promise<PlanImportPreview> {
  const empty: PlanImportPreview = { ok: false, errors: [], file: null, plans: [], newExercises: [], newTechniques: [], newWeightsG: [] }
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return { ...empty, errors: ['Die Datei ist kein gültiges JSON.'] }
  }
  return analyzePlanData(json, athleteId, settings)
}

/** Same as analyzePlanFile for an already parsed object (e.g. a plan recognised from a PDF). */
export async function analyzePlanData(json: unknown, athleteId: Id, settings: AppSettings): Promise<PlanImportPreview> {
  const empty: PlanImportPreview = { ok: false, errors: [], file: null, plans: [], newExercises: [], newTechniques: [], newWeightsG: [] }
  const r = fileSchema.safeParse(json)
  if (!r.success) {
    const i = r.error.issues[0]
    const isPlan = typeof json === 'object' && json !== null && (json as { format?: unknown }).format === PLAN_FILE_FORMAT
    return { ...empty, errors: [isPlan ? `Ungültiger Plan: ${i?.path.join('.')} ${i?.message}` : 'Die Datei ist keine RINGBUCH-Plandatei.'] }
  }
  const file = r.data
  const errors: string[] = []
  for (const p of file.plans) {
    if (p.endDate < p.startDate) errors.push(`„${p.name}“: Ende liegt vor dem Beginn.`)
    const wds = p.days.map((d) => d.weekday)
    if (new Set(wds).size !== wds.length) errors.push(`„${p.name}“: Wochentag doppelt.`)
  }
  const db = getDb()
  const exercises = await db.exercises.where('athleteId').equals(athleteId).toArray()
  const known = new Set(exercises.map((e) => norm(e.name)))
  const plans = await db.plans.where('athleteId').equals(athleteId).toArray()
  const techs = new Set(settings.techniques.flatMap((t) => [norm(t.label), norm(t.key)]))
  const newExercises = new Set<string>()
  const newTechniques = new Set<string>()
  const newWeights = new Set<number>()
  for (const p of file.plans)
    for (const d of p.days)
      for (const b of d.blocks) {
        for (const s of b.strength ?? []) if (!known.has(norm(s.exercise))) newExercises.add(s.exercise.trim())
        for (const t of b.throws ?? []) {
          if (!techs.has(norm(t.technique))) newTechniques.add(t.technique.trim())
          const g = Math.round(t.shotWeightKg * 1000)
          if (!settings.shotWeightsG.includes(g)) newWeights.add(g)
        }
      }
  return {
    ok: errors.length === 0,
    errors,
    file,
    plans: file.plans.map((p) => ({ name: p.name, startDate: p.startDate, endDate: p.endDate, replaces: plans.some((x) => norm(x.name) === norm(p.name) && x.startDate === p.startDate) })),
    newExercises: [...newExercises],
    newTechniques: [...newTechniques],
    newWeightsG: [...newWeights].sort((a, b) => a - b),
  }
}

function techKey(label: string, existing: LabeledOption[]): string {
  const base = 'plan_' + norm(label).replace(/[^a-z0-9äöüß]+/g, '_').replace(/^_|_$/g, '')
  let k = base.slice(0, 50) || 'plan_technik'
  let i = 2
  while (existing.some((o) => o.key === k)) k = `${base.slice(0, 46)}_${i++}`
  return k
}

/** Imports a validated plan file. Plans with the same name and start date are replaced. */
export async function importPlanFile(file: PlanFile, athleteId: Id, settings: AppSettings): Promise<number> {
  // 1. techniques and shot weights
  const techniques = settings.techniques.map((t) => ({ ...t }))
  const techFor = (label: string) => {
    const hit = techniques.find((t) => norm(t.label) === norm(label) || norm(t.key) === norm(label))
    if (hit) {
      hit.archived = false
      return hit.key
    }
    const opt: LabeledOption = { key: techKey(label, techniques), label: label.trim(), builtin: false }
    techniques.push(opt)
    return opt.key
  }
  const weights = new Set(settings.shotWeightsG)
  // 2. exercises
  const exByName = new Map<string, Exercise>()
  for (const p of file.plans)
    for (const d of p.days)
      for (const b of d.blocks)
        for (const s of b.strength ?? []) {
          const k = norm(s.exercise)
          if (!exByName.has(k)) exByName.set(k, await findOrCreateExercise(athleteId, s.exercise, s.category ?? 'other'))
        }
  // 3. plans
  const db = getDb()
  const existing = await db.plans.where('athleteId').equals(athleteId).toArray()
  let n = 0
  const built: (Omit<TrainingPlan, 'id' | 'createdAt' | 'updatedAt'> & { id?: Id })[] = []
  for (const p of file.plans) {
    const days = WEEKDAYS.map((weekday: Weekday) => {
      const src = p.days.find((d) => d.weekday === weekday)
      const blocks: PlanBlock[] = (src?.blocks ?? []).map((b) => ({
        id: newId(),
        title: b.title.trim(),
        kind: b.kind,
        text: b.text?.trim() || null,
        throwItems: (b.throws ?? []).map((t) => {
          const g = Math.round(t.shotWeightKg * 1000)
          weights.add(g)
          return { id: newId(), sets: t.sets, reps: t.reps, technique: techFor(t.technique), shotWeightG: g, note: t.note?.trim() || null }
        }),
        strengthItems: (b.strength ?? []).map((s) => ({
          id: newId(),
          exerciseId: exByName.get(norm(s.exercise))!.id,
          sets: s.sets,
          reps: s.reps,
          targetVelocityMps: s.targetVelocityMps ?? null,
          velocityLossPct: s.velocityLossPct ?? null,
          note: s.note?.trim() || null,
          repsText: s.repsText?.trim() || null,
        })),
      }))
      return { weekday, blocks }
    })
    const same = existing.find((x) => norm(x.name) === norm(p.name) && x.startDate === p.startDate)
    built.push({ id: same?.id, athleteId, name: p.name.trim(), startDate: p.startDate, endDate: p.endDate, notes: p.notes?.trim() || null, days })
  }
  await updateSettings({ techniques, shotWeightsG: [...weights].sort((a, b) => a - b) })
  for (const p of built) {
    await savePlan(p)
    n++
  }
  return n
}

/** Builds an exchange file for the given plans. */
export function exportPlanFile(plans: TrainingPlan[], exercises: Exercise[], settings: AppSettings): PlanFile {
  const exName = (id: Id) => exercises.find((e) => e.id === id)
  const techLabel = (k: string) => settings.techniques.find((t) => t.key === k)?.label ?? k
  return {
    format: PLAN_FILE_FORMAT,
    version: 1,
    plans: plans.map((p) => ({
      name: p.name,
      startDate: p.startDate,
      endDate: p.endDate,
      notes: p.notes,
      days: p.days
        .filter((d) => d.blocks.length > 0)
        .map((d) => ({
          weekday: d.weekday,
          blocks: d.blocks.map((b) => ({
            title: b.title,
            kind: b.kind,
            text: b.text,
            throws: b.throwItems.map((t) => ({ sets: t.sets, reps: t.reps, technique: techLabel(t.technique), shotWeightKg: t.shotWeightG / 1000, note: t.note })),
            strength: b.strengthItems.map((s) => ({
              exercise: exName(s.exerciseId)?.name ?? 'Unbekannte Übung',
              category: exName(s.exerciseId)?.category,
              sets: s.sets,
              reps: s.reps,
              targetVelocityMps: s.targetVelocityMps,
              velocityLossPct: s.velocityLossPct,
              note: s.note,
              repsText: s.repsText,
            })),
          })),
        })),
    })),
  }
}
