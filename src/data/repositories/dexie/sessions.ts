import type { GymDatabase } from '../../db'
import type { SessionExercise, SetLog, SetType, WorkoutSession } from '@/domain/types'
import type {
  SessionExerciseRepository,
  SetLogRepository,
  WorkoutSessionRepository,
} from '../ports'
import { DexieRepository, stringKeys } from './base'

const SET_TYPE_ORDER: Record<SetType, number> = { warmup: 0, working: 1, drop: 2 }

function byDateDesc(a: WorkoutSession, b: WorkoutSession): number {
  return (
    (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) ||
    (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  )
}

export class DexieWorkoutSessionRepository
  extends DexieRepository<WorkoutSession>
  implements WorkoutSessionRepository
{
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    super(database.workoutSessions)
    this.database = database
  }

  override delete(id: string): Promise<void> {
    return this.deleteCascade(id)
  }

  async listByDateRange(from: string, to: string): Promise<WorkoutSession[]> {
    const sessions = await this.database.workoutSessions
      .where('date')
      .between(from, to, true, true)
      .toArray()
    return sessions.sort(
      (a, b) =>
        (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
        (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
  }

  async getInProgress(): Promise<WorkoutSession | null> {
    const session = await this.database.workoutSessions
      .where('status')
      .equals('in_progress')
      .first()
    return session ?? null
  }

  async listCompletedByExercise(exerciseId: string): Promise<WorkoutSession[]> {
    const sessionExercisesForExercise = await this.database.sessionExercises
      .where('exerciseId')
      .equals(exerciseId)
      .toArray()
    const sessionIds = [
      ...new Set(sessionExercisesForExercise.map((sessionExercise) => sessionExercise.sessionId)),
    ]
    if (sessionIds.length === 0) return []

    const sessions = await this.database.workoutSessions.bulkGet(sessionIds)
    return sessions
      .filter((session): session is WorkoutSession => session !== undefined && session.status === 'completed')
      .sort(byDateDesc)
  }

  async getLastCompletedByExercise(
    exerciseId: string,
    excludeSessionId?: string,
  ): Promise<WorkoutSession | null> {
    const sessions = await this.listCompletedByExercise(exerciseId)
    return sessions.find((session) => session.id !== excludeSessionId) ?? null
  }

  async deleteCascade(id: string): Promise<void> {
    await this.database.transaction(
      'rw',
      [this.database.workoutSessions, this.database.sessionExercises, this.database.setLogs],
      async () => {
        const sessionExerciseIds = stringKeys(
          await this.database.sessionExercises.where('sessionId').equals(id).primaryKeys(),
        )
        if (sessionExerciseIds.length > 0) {
          const setLogIds = stringKeys(
            await this.database.setLogs
              .where('sessionExerciseId')
              .anyOf(sessionExerciseIds)
              .primaryKeys(),
          )
          if (setLogIds.length > 0) await this.database.setLogs.bulkDelete(setLogIds)
          await this.database.sessionExercises.where('sessionId').equals(id).delete()
        }
        await this.database.workoutSessions.delete(id)
      },
    )
  }
}

export class DexieSessionExerciseRepository
  extends DexieRepository<SessionExercise>
  implements SessionExerciseRepository
{
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    super(database.sessionExercises)
    this.database = database
  }

  async listBySession(sessionId: string): Promise<SessionExercise[]> {
    const exercises = await this.database.sessionExercises
      .where('sessionId')
      .equals(sessionId)
      .toArray()
    return exercises.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  }

  async saveMany(items: readonly SessionExercise[]): Promise<void> {
    await this.database.sessionExercises.bulkPut([...items])
  }

  async deleteBySession(sessionId: string): Promise<void> {
    await this.database.sessionExercises.where('sessionId').equals(sessionId).delete()
  }

  async isExerciseUsed(exerciseId: string): Promise<boolean> {
    return (await this.database.sessionExercises.where('exerciseId').equals(exerciseId).count()) > 0
  }
}

export class DexieSetLogRepository extends DexieRepository<SetLog> implements SetLogRepository {
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    super(database.setLogs)
    this.database = database
  }

  async listBySessionExercise(sessionExerciseId: string): Promise<SetLog[]> {
    const sets = await this.database.setLogs
      .where('sessionExerciseId')
      .equals(sessionExerciseId)
      .toArray()
    return sets.sort(
      (a, b) =>
        SET_TYPE_ORDER[a.setType] - SET_TYPE_ORDER[b.setType] || a.setNumber - b.setNumber,
    )
  }

  async getByKey(
    sessionExerciseId: string,
    setType: SetType,
    setNumber: number,
  ): Promise<SetLog | null> {
    const set = await this.database.setLogs
      .where('[sessionExerciseId+setType+setNumber]')
      .equals([sessionExerciseId, setType, setNumber])
      .first()
    return set ?? null
  }

  async saveMany(items: readonly SetLog[]): Promise<void> {
    await this.database.setLogs.bulkPut([...items])
  }

  async deleteBySessionExercises(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return
    await this.database.setLogs.where('sessionExerciseId').anyOf([...ids]).delete()
  }
}
