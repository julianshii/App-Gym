import type {
  BodyWeightLog,
  Exercise,
  Routine,
  RoutineDay,
  RoutineDayExercise,
  SessionExercise,
  SetLog,
  WorkoutSession,
} from '@/domain/types'

export const CREATED_AT = '2026-01-01T00:00:00.000Z'
export const UPDATED_AT = '2026-01-02T00:00:00.000Z'

function timestamps() {
  return { createdAt: CREATED_AT, updatedAt: UPDATED_AT }
}

export function exercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: 'ex-1',
    ...timestamps(),
    name: 'Press banca',
    primaryMuscle: 'pecho',
    secondaryMuscles: ['triceps'],
    equipment: 'barra',
    loadType: 'total',
    incrementKg: 2.5,
    restSec: 120,
    notes: '',
    archived: false,
    isSample: false,
    ...overrides,
  }
}

export function routine(overrides: Partial<Routine> = {}): Routine {
  return {
    id: 'routine-1',
    ...timestamps(),
    name: 'Pecho',
    isSample: false,
    ...overrides,
  }
}

export function routineDay(overrides: Partial<RoutineDay> = {}): RoutineDay {
  return {
    id: 'day-1',
    ...timestamps(),
    routineId: 'routine-1',
    name: 'Pecho A',
    order: 1,
    isSample: false,
    ...overrides,
  }
}

export function routineDayExercise(overrides: Partial<RoutineDayExercise> = {}): RoutineDayExercise {
  return {
    id: 'rde-1',
    ...timestamps(),
    routineDayId: 'day-1',
    exerciseId: 'ex-1',
    order: 1,
    warmupSets: 2,
    workingSets: 3,
    repRange: { min: 8, max: 10 },
    rirTarget: { min: 1, max: 2 },
    restSec: null,
    note: '',
    isSample: false,
    ...overrides,
  }
}

export function workoutSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'session-1',
    ...timestamps(),
    date: '2026-01-10',
    status: 'completed',
    dayId: null,
    dayNameSnapshot: 'Libre',
    startedAt: '2026-01-10T10:00:00.000Z',
    endedAt: '2026-01-10T11:00:00.000Z',
    notes: '',
    bodyWeightKg: null,
    isSample: false,
    ...overrides,
  }
}

export function inProgressSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return workoutSession({
    id: 'session-active',
    status: 'in_progress',
    endedAt: null,
    startedAt: '2026-01-10T10:00:00.000Z',
    ...overrides,
  })
}

export function sessionExercise(overrides: Partial<SessionExercise> = {}): SessionExercise {
  return {
    id: 'se-1',
    ...timestamps(),
    sessionId: 'session-1',
    exerciseId: 'ex-1',
    order: 1,
    nameSnapshot: 'Press banca',
    loadTypeSnapshot: 'total',
    incrementSnapshot: 2.5,
    restSecSnapshot: 120,
    note: '',
    isSample: false,
    ...overrides,
  }
}

export function setLog(overrides: Partial<SetLog> = {}): SetLog {
  return {
    id: 'set-1',
    ...timestamps(),
    sessionExerciseId: 'se-1',
    setType: 'working',
    setNumber: 1,
    weight: 100,
    reps: 5,
    rir: 1,
    completed: true,
    completedAt: '2026-01-10T10:05:00.000Z',
    isSample: false,
    ...overrides,
  }
}

export function emptySetLog(overrides: Partial<SetLog> = {}): SetLog {
  return setLog({
    weight: null,
    reps: null,
    rir: null,
    completed: false,
    completedAt: null,
    ...overrides,
  })
}

export function bodyWeightLog(overrides: Partial<BodyWeightLog> = {}): BodyWeightLog {
  return {
    id: 'bw-1',
    ...timestamps(),
    date: '2026-01-10',
    weightKg: 80,
    note: '',
    isSample: false,
    ...overrides,
  }
}
