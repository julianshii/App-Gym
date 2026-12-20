import type { GymDatabase } from '../../db'
import type { Routine, RoutineDay, RoutineDayExercise } from '@/domain/types'
import type {
  RoutineDayExerciseRepository,
  RoutineDayRepository,
  RoutineRepository,
} from '../ports'
import { DexieRepository, stringKeys } from './base'

function byOrder<T extends { order: number; id: string }>(a: T, b: T): number {
  return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export class DexieRoutineRepository extends DexieRepository<Routine> implements RoutineRepository {
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    super(database.routines)
    this.database = database
  }

  override delete(id: string): Promise<void> {
    return this.deleteCascade(id)
  }

  async deleteCascade(id: string): Promise<void> {
    await this.database.transaction(
      'rw',
      [this.database.routines, this.database.routineDays, this.database.routineDayExercises],
      async () => {
        const dayIds = stringKeys(
          await this.database.routineDays.where('routineId').equals(id).primaryKeys(),
        )
        if (dayIds.length > 0) {
          const exerciseIds = stringKeys(
            await this.database.routineDayExercises
              .where('routineDayId')
              .anyOf(dayIds)
              .primaryKeys(),
          )
          if (exerciseIds.length > 0) {
            await this.database.routineDayExercises.bulkDelete(exerciseIds)
          }
          await this.database.routineDays.where('routineId').equals(id).delete()
        }
        await this.database.routines.delete(id)
      },
    )
  }
}

export class DexieRoutineDayRepository
  extends DexieRepository<RoutineDay>
  implements RoutineDayRepository
{
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    super(database.routineDays)
    this.database = database
  }

  override delete(id: string): Promise<void> {
    return this.deleteCascade(id)
  }

  async listByRoutine(routineId: string): Promise<RoutineDay[]> {
    const days = await this.database.routineDays.where('routineId').equals(routineId).toArray()
    return days.sort(byOrder)
  }

  async deleteCascade(id: string): Promise<void> {
    await this.database.transaction(
      'rw',
      [this.database.routineDays, this.database.routineDayExercises],
      async () => {
        await this.database.routineDayExercises.where('routineDayId').equals(id).delete()
        await this.database.routineDays.delete(id)
      },
    )
  }
}

export class DexieRoutineDayExerciseRepository
  extends DexieRepository<RoutineDayExercise>
  implements RoutineDayExerciseRepository
{
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    super(database.routineDayExercises)
    this.database = database
  }

  async listByDay(routineDayId: string): Promise<RoutineDayExercise[]> {
    const entries = await this.database.routineDayExercises
      .where('routineDayId')
      .equals(routineDayId)
      .toArray()
    return entries.sort(byOrder)
  }

  async listByExercise(exerciseId: string): Promise<RoutineDayExercise[]> {
    const entries = await this.database.routineDayExercises
      .where('exerciseId')
      .equals(exerciseId)
      .toArray()
    return entries.sort(byOrder)
  }

  async removeByDay(routineDayId: string): Promise<void> {
    await this.database.routineDayExercises.where('routineDayId').equals(routineDayId).delete()
  }

  async removeByExercise(exerciseId: string): Promise<void> {
    await this.database.routineDayExercises.where('exerciseId').equals(exerciseId).delete()
  }
}
