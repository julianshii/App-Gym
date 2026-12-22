import type { GymDatabase } from '../../db'
import type { Repositories, TableName } from '../ports'
import { DexieBodyWeightLogRepository } from './bodyWeight'
import { DexieExerciseRepository } from './exercises'
import { DexieMaintenanceRepository } from './maintenance'
import {
  DexieRoutineDayExerciseRepository,
  DexieRoutineDayRepository,
  DexieRoutineRepository,
} from './routines'
import {
  DexieSessionExerciseRepository,
  DexieSetLogRepository,
  DexieWorkoutSessionRepository,
} from './sessions'
import { DexieSettingsRepository } from './settings'

export class DexieRepositories implements Repositories {
  readonly exercises: DexieExerciseRepository
  readonly routines: DexieRoutineRepository
  readonly routineDays: DexieRoutineDayRepository
  readonly routineDayExercises: DexieRoutineDayExerciseRepository
  readonly workoutSessions: DexieWorkoutSessionRepository
  readonly sessionExercises: DexieSessionExerciseRepository
  readonly setLogs: DexieSetLogRepository
  readonly bodyWeightLogs: DexieBodyWeightLogRepository
  readonly settings: DexieSettingsRepository
  readonly maintenance: DexieMaintenanceRepository

  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    this.database = database
    this.exercises = new DexieExerciseRepository(database)
    this.routines = new DexieRoutineRepository(database)
    this.routineDays = new DexieRoutineDayRepository(database)
    this.routineDayExercises = new DexieRoutineDayExerciseRepository(database)
    this.workoutSessions = new DexieWorkoutSessionRepository(database)
    this.sessionExercises = new DexieSessionExerciseRepository(database)
    this.setLogs = new DexieSetLogRepository(database)
    this.bodyWeightLogs = new DexieBodyWeightLogRepository(database)
    this.settings = new DexieSettingsRepository(database.settings)
    this.maintenance = new DexieMaintenanceRepository(database)
  }

  async transaction<T>(tables: readonly TableName[], work: () => Promise<T>): Promise<T> {
    return this.database.transaction(
      'rw',
      tables.map((name) => this.tableByName(name)),
      async () => work(),
    )
  }

  private tableByName(name: TableName) {
    switch (name) {
      case 'exercises':
        return this.database.exercises
      case 'routines':
        return this.database.routines
      case 'routineDays':
        return this.database.routineDays
      case 'routineDayExercises':
        return this.database.routineDayExercises
      case 'workoutSessions':
        return this.database.workoutSessions
      case 'sessionExercises':
        return this.database.sessionExercises
      case 'setLogs':
        return this.database.setLogs
      case 'bodyWeightLogs':
        return this.database.bodyWeightLogs
      case 'settings':
        return this.database.settings
    }
  }
}
