import type { AppSettings, LabeledOption } from '@/types/entities'
import { DEFAULT_TIME_ZONE } from '@/utils/dates'
import { nowIso } from '@/utils/id'

const opt = (key: string, label: string): LabeledOption => ({ key, label, builtin: true })

export const DEFAULT_SHOT_WEIGHTS_G = [4000, 5000, 6000, 7000, 7260, 8000, 9000, 10000]

export const DEFAULT_TECHNIQUES: LabeledOption[] = [
  opt('rotation', 'Drehstoß'),
  opt('glide', 'Angleiten'),
  opt('standing', 'Standstoß'),
  opt('half_turn', 'Halbe Drehung'),
  opt('three_quarter', 'Dreivierteldrehung'),
]

export const COMPETITION_TYPE_KEY = 'competition'

export const DEFAULT_SESSION_TYPES: LabeledOption[] = [
  opt('technique', 'Techniktraining'),
  opt('distance', 'Weitenstoßen'),
  opt('simulation', 'Wettkampfsimulation'),
  opt(COMPETITION_TYPE_KEY, 'Wettkampf'),
  opt('regeneration', 'Regeneratives Training'),
]

export const DEFAULT_TECHNIQUE_TAGS: LabeledOption[] = [
  'Blockbein', 'Rechtes Bein', 'Linker Arm', 'Hüftrotation', 'Schulterrotation', 'Ausstoßwinkel',
  'Rhythmus', 'Drehgeschwindigkeit', 'Gleichgewicht', 'Impulsübertragung', 'Ringmitte', 'Abstoßposition',
].map((l) => opt(l.toLowerCase().replace(/[^a-zäöüß]+/g, '_'), l))

export const DEFAULT_FOUL_REASONS = ['Übergetreten', 'Sektor verfehlt', 'Ring vorne verlassen', 'Kugel unter Schulter', 'Sonstiges']

export function defaultSettings(): AppSettings {
  return {
    id: 'app',
    athleteId: null,
    onboardingDone: false,
    competitionShotWeightG: 7260,
    shotWeightsG: [...DEFAULT_SHOT_WEIGHTS_G],
    techniques: DEFAULT_TECHNIQUES.map((o) => ({ ...o })),
    sessionTypes: DEFAULT_SESSION_TYPES.map((o) => ({ ...o })),
    techniqueTags: DEFAULT_TECHNIQUE_TAGS.map((o) => ({ ...o })),
    foulReasons: [...DEFAULT_FOUL_REASONS],
    timeZone: DEFAULT_TIME_ZONE,
    locale: 'de',
    theme: 'dark',
    backupReminderDays: 7,
    lastBackupAt: null,
    updatedAt: nowIso(),
  }
}

/** Starter exercise library for the weight room. Users can rename, archive and add exercises. */
export const DEFAULT_EXERCISES: { name: string; category: 'olympic' | 'squat' | 'press' | 'pull' | 'hinge' | 'other' }[] = [
  { name: 'Reißen', category: 'olympic' },
  { name: 'Umsetzen', category: 'olympic' },
  { name: 'Zug breit', category: 'pull' },
  { name: 'Kniebeuge', category: 'squat' },
  { name: 'Frontkniebeuge', category: 'squat' },
  { name: 'Ausheben', category: 'hinge' },
  { name: 'Bankdrücken', category: 'press' },
  { name: 'Schwungdrücken', category: 'press' },
]

export const EXERCISE_CATEGORY_LABELS: Record<string, string> = {
  olympic: 'Gewichtheben',
  squat: 'Kniebeuge',
  press: 'Drücken',
  pull: 'Ziehen',
  hinge: 'Hüftstreckung',
  other: 'Sonstige',
}
