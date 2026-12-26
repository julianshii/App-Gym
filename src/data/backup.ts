import type {
  BodyWeightLog,
  Exercise,
  IsoTimestamp,
  RangeKey,
  Routine,
  RoutineDay,
  RoutineDayExercise,
  SessionExercise,
  SetLog,
  WorkoutSession,
} from '@/domain/types'
import type { TableName } from './repositories/ports'

export type TypedSettingRow =
  | { key: 'activeRoutineId'; value: string | null; updatedAt: IsoTimestamp }
  | { key: 'lastStatsExerciseId'; value: string | null; updatedAt: IsoTimestamp }
  | { key: 'lastStatsRange'; value: RangeKey; updatedAt: IsoTimestamp }
  | { key: 'seedDismissed'; value: boolean; updatedAt: IsoTimestamp }
  | { key: 'lastBackupAt'; value: IsoTimestamp | null; updatedAt: IsoTimestamp }

export interface BackupTables {
  exercises: Exercise[]
  routines: Routine[]
  routineDays: RoutineDay[]
  routineDayExercises: RoutineDayExercise[]
  workoutSessions: WorkoutSession[]
  sessionExercises: SessionExercise[]
  setLogs: SetLog[]
  bodyWeightLogs: BodyWeightLog[]
  settings: TypedSettingRow[]
}

export const BACKUP_TABLE_NAMES = [
  'exercises',
  'routines',
  'routineDays',
  'routineDayExercises',
  'workoutSessions',
  'sessionExercises',
  'setLogs',
  'bodyWeightLogs',
  'settings',
] as const satisfies readonly TableName[]
