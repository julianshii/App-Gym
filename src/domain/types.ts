export type CalendarDate = string

export type IsoTimestamp = string

export type LoadType = 'total' | 'por_mancuerna' | 'peso_corporal_mas_lastre' | 'ladrillos'

export type SetType = 'warmup' | 'working' | 'drop'

export type SessionStatus = 'in_progress' | 'completed'

export type Equipment = 'barra' | 'mancuernas' | 'polea' | 'máquina' | 'peso corporal'

export type MuscleGroup =
  | 'pecho'
  | 'espalda'
  | 'hombros'
  | 'biceps'
  | 'triceps'
  | 'antebrasos'
  | 'core'
  | 'cuadriceps'
  | 'femorales'
  | 'gluteos'
  | 'pantorrillas'
  | 'trapecio'
  | 'lumbar'
  | 'otro'

export type RangeKey = '1M' | '3M' | '6M' | '1A' | 'all'

export type E1rmMode = 'rir' | 'classic'

export type Trend = 'improving' | 'flat' | 'declining' | 'insufficient'

export type ComparisonResult = 'better' | 'same' | 'worse' | 'neutral'

export type PRKind = 'weight' | 'e1rm' | 'setVolume' | 'maxRepsAtWeight'

export interface EntityBase {
  id: string
  createdAt: IsoTimestamp
  updatedAt: IsoTimestamp
}

export interface RepRange {
  min: number
  max: number
}

export interface RirTarget {
  min: number
  max: number
}

export interface Exercise extends EntityBase {
  name: string
  primaryMuscle: MuscleGroup
  secondaryMuscles: MuscleGroup[]
  equipment: Equipment
  loadType: LoadType
  incrementKg: number
  restSec: number
  notes: string
  archived: boolean
  isSample: boolean
}

export interface Routine extends EntityBase {
  name: string
  isSample: boolean
}

export interface RoutineDay extends EntityBase {
  routineId: string
  name: string
  order: number
  isSample: boolean
}

export interface RoutineDayExercise extends EntityBase {
  routineDayId: string
  exerciseId: string
  order: number
  warmupSets: number
  workingSets: number
  repRange: RepRange
  rirTarget: RirTarget | null
  restSec: number | null
  note: string
  isSample: boolean
}

export interface WorkoutSession extends EntityBase {
  date: CalendarDate
  status: SessionStatus
  dayId: string | null
  dayNameSnapshot: string
  startedAt: IsoTimestamp
  endedAt: IsoTimestamp | null
  notes: string
  bodyWeightKg: number | null
  isSample: boolean
}

export interface SessionExercise extends EntityBase {
  sessionId: string
  exerciseId: string
  order: number
  nameSnapshot: string
  loadTypeSnapshot: LoadType
  incrementSnapshot: number
  restSecSnapshot: number
  note: string
  isSample: boolean
}

export interface SetLog extends EntityBase {
  sessionExerciseId: string
  setType: SetType
  setNumber: number
  weight: number | null
  reps: number | null
  rir: number | null
  completed: boolean
  completedAt: IsoTimestamp | null
  isSample: boolean
}

export interface BodyWeightLog extends EntityBase {
  date: CalendarDate
  weightKg: number
  note: string
  isSample: boolean
}

export interface RestTimerState {
  startedAt: IsoTimestamp
  endsAt: IsoTimestamp
  durationSec: number
  sessionExerciseId: string
}

export interface Settings {
  activeRoutineId: string | null
  lastStatsExerciseId: string | null
  lastStatsRange: RangeKey
  restTimer: RestTimerState | null
  seedDismissed: boolean
  lastBackupAt: IsoTimestamp | null
}

export interface TrendPoint {
  date: CalendarDate
  value: number
}
