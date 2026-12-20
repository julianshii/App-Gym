import Dexie, { type Table } from 'dexie'
import type {
  BodyWeightLog,
  Exercise,
  IsoTimestamp,
  Routine,
  RoutineDay,
  RoutineDayExercise,
  SessionExercise,
  SetLog,
  Settings,
  WorkoutSession,
} from '@/domain/types'

export type SettingKey = keyof Settings

export interface SettingRow {
  key: SettingKey
  value: Settings[SettingKey]
  updatedAt: IsoTimestamp
}

export interface ExerciseRow extends Exercise {
  nameKey: string | null
}

export class GymDatabase extends Dexie {
  exercises!: Table<ExerciseRow, string>
  routines!: Table<Routine, string>
  routineDays!: Table<RoutineDay, string>
  routineDayExercises!: Table<RoutineDayExercise, string>
  workoutSessions!: Table<WorkoutSession, string>
  sessionExercises!: Table<SessionExercise, string>
  setLogs!: Table<SetLog, string>
  bodyWeightLogs!: Table<BodyWeightLog, string>
  settings!: Table<SettingRow, SettingKey>

  constructor(name = 'gymtracker') {
    super(name)

    this.version(1).stores({
      exercises: 'id, &nameKey',
      routines: 'id, name',
      routineDays: 'id, routineId, [routineId+order]',
      routineDayExercises: 'id, routineDayId, exerciseId, [routineDayId+order]',
      workoutSessions: 'id, date, status, [status+date]',
      sessionExercises: 'id, sessionId, exerciseId, [sessionId+order]',
      setLogs: 'id, sessionExerciseId, [sessionExerciseId+setType+setNumber]',
      bodyWeightLogs: 'id, &date',
      settings: 'key',
    })
  }
}

export const db = new GymDatabase()
