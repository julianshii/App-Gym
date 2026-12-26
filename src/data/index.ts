import { db, type GymDatabase } from './db'
import { DexieRepositories } from './repositories/dexie'
import type { Repositories } from './repositories/ports'

export type {
  BodyWeightLogRepository,
  ExerciseRepository,
  MaintenanceRepository,
  Repository,
  RoutineDayExerciseRepository,
  RoutineDayRepository,
  RoutineRepository,
  SessionExerciseRepository,
  SetLogRepository,
  SettingsRepository,
  TableName,
  WorkoutSessionRepository,
} from './repositories/ports'
export type { Repositories } from './repositories/ports'
export type { BackupTables, TypedSettingRow } from './backup'
export { BACKUP_TABLE_NAMES } from './backup'
export type { GymDatabase } from './db'

export function createRepositories(database: GymDatabase = db): Repositories {
  return new DexieRepositories(database)
}

export const repositories: Repositories = createRepositories()
