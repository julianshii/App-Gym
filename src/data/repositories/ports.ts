import type { BackupTables } from '../backup'
import type {
  BodyWeightLog,
  CalendarDate,
  Exercise,
  Routine,
  RoutineDay,
  RoutineDayExercise,
  SessionExercise,
  SetLog,
  SetType,
  Settings,
  WorkoutSession,
} from '@/domain/types'

export type SettingKey = keyof Settings

export type TableName =
  | 'exercises'
  | 'routines'
  | 'routineDays'
  | 'routineDayExercises'
  | 'workoutSessions'
  | 'sessionExercises'
  | 'setLogs'
  | 'bodyWeightLogs'
  | 'settings'

export interface Repository<T> {
  get(id: string): Promise<T | null>
  list(): Promise<T[]>
  save(entity: T): Promise<T>
  update(id: string, patch: Partial<T>): Promise<T | null>
  delete(id: string): Promise<void>
}

export interface ExerciseRepository extends Omit<Repository<Exercise>, 'delete'> {
  findByNameKey(nameKey: string): Promise<Exercise | null>
  listActive(): Promise<Exercise[]>
  isUsedInSessions(id: string): Promise<boolean>
  deleteOrArchive(id: string): Promise<'deleted' | 'archived'>
}

export interface RoutineRepository extends Omit<Repository<Routine>, 'delete'> {
  deleteCascade(id: string): Promise<void>
}

export interface RoutineDayRepository extends Omit<Repository<RoutineDay>, 'delete'> {
  listByRoutine(routineId: string): Promise<RoutineDay[]>
  deleteCascade(id: string): Promise<void>
}

export interface RoutineDayExerciseRepository extends Repository<RoutineDayExercise> {
  listByDay(routineDayId: string): Promise<RoutineDayExercise[]>
  listByExercise(exerciseId: string): Promise<RoutineDayExercise[]>
  removeByDay(routineDayId: string): Promise<void>
  removeByExercise(exerciseId: string): Promise<void>
}

export interface WorkoutSessionRepository extends Omit<Repository<WorkoutSession>, 'delete'> {
  listByDateRange(from: CalendarDate, to: CalendarDate): Promise<WorkoutSession[]>
  getInProgress(): Promise<WorkoutSession | null>
  listCompletedByExercise(exerciseId: string): Promise<WorkoutSession[]>
  getLastCompletedByExercise(exerciseId: string, excludeSessionId?: string): Promise<WorkoutSession | null>
  deleteCascade(id: string): Promise<void>
}

export interface SessionExerciseRepository extends Repository<SessionExercise> {
  listBySession(sessionId: string): Promise<SessionExercise[]>
  saveMany(items: readonly SessionExercise[]): Promise<void>
  deleteBySession(sessionId: string): Promise<void>
  isExerciseUsed(exerciseId: string): Promise<boolean>
}

export interface SetLogRepository extends Repository<SetLog> {
  listBySessionExercise(sessionExerciseId: string): Promise<SetLog[]>
  getByKey(sessionExerciseId: string, setType: SetType, setNumber: number): Promise<SetLog | null>
  saveMany(items: readonly SetLog[]): Promise<void>
  deleteBySessionExercises(ids: readonly string[]): Promise<void>
}

export interface BodyWeightLogRepository extends Repository<BodyWeightLog> {
  getByDate(date: CalendarDate): Promise<BodyWeightLog | null>
  upsertByDate(log: BodyWeightLog): Promise<BodyWeightLog>
  listDescending(): Promise<BodyWeightLog[]>
  listByRange(from: CalendarDate, to: CalendarDate): Promise<BodyWeightLog[]>
}

export interface SettingsRepository {
  get<K extends SettingKey>(key: K): Promise<Settings[K] | null>
  set<K extends SettingKey>(key: K, value: Settings[K]): Promise<void>
  getAll(): Promise<Settings>
  remove(key: SettingKey): Promise<void>
}

export interface MaintenanceRepository {
  deleteSampleData(): Promise<void>
  snapshotTables(): Promise<BackupTables>
  restoreTables(tables: BackupTables): Promise<void>
}

export interface Repositories {
  exercises: ExerciseRepository
  routines: RoutineRepository
  routineDays: RoutineDayRepository
  routineDayExercises: RoutineDayExerciseRepository
  workoutSessions: WorkoutSessionRepository
  sessionExercises: SessionExerciseRepository
  setLogs: SetLogRepository
  bodyWeightLogs: BodyWeightLogRepository
  settings: SettingsRepository
  maintenance: MaintenanceRepository
  transaction<T>(tables: readonly TableName[], work: () => Promise<T>): Promise<T>
}
