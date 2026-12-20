import type { Table } from 'dexie'
import type { GymDatabase, ExerciseRow } from '../../db'
import { DuplicateExerciseNameError } from '../../errors'
import type { Exercise } from '@/domain/types'
import type { ExerciseRepository } from '../ports'
import { nowIso } from './base'

export function exerciseNameKey(name: string, archived: boolean): string | null {
  if (archived) return null
  return name.trim().toLowerCase()
}

function isConstraintError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false
  const name = (error as { name?: unknown }).name
  return name === 'ConstraintError' || name === 'BulkError'
}

export class DexieExerciseRepository implements ExerciseRepository {
  private readonly table: Table<ExerciseRow, string>
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    this.table = database.exercises
    this.database = database
  }

  private toRow(exercise: Exercise): ExerciseRow {
    return {
      ...exercise,
      nameKey: exerciseNameKey(exercise.name, exercise.archived),
    }
  }

  private toExercise(row: ExerciseRow): Exercise {
    const { nameKey, ...exercise } = row
    void nameKey
    return exercise
  }

  private async run<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work()
    } catch (error) {
      if (isConstraintError(error)) {
        throw new DuplicateExerciseNameError()
      }
      throw error
    }
  }

  async get(id: string): Promise<Exercise | null> {
    const row = await this.table.get(id)
    return row === undefined ? null : this.toExercise(row)
  }

  async list(): Promise<Exercise[]> {
    const rows = await this.table.toArray()
    return rows.map((row) => this.toExercise(row))
  }

  async save(exercise: Exercise): Promise<Exercise> {
    await this.run(() => this.table.put(this.toRow(exercise)))
    return exercise
  }

  async update(id: string, patch: Partial<Exercise>): Promise<Exercise | null> {
    const row = await this.table.get(id)
    if (row === undefined) return null

    const merged: Exercise = {
      ...this.toExercise(row),
      ...patch,
      id: row.id,
      createdAt: row.createdAt,
      updatedAt: nowIso(),
    }
    await this.run(() => this.table.put(this.toRow(merged)))
    return merged
  }


  async findByNameKey(nameKey: string): Promise<Exercise | null> {
    const row = await this.table.where('nameKey').equals(nameKey).first()
    return row === undefined ? null : this.toExercise(row)
  }

  async listActive(): Promise<Exercise[]> {
    return (await this.list()).filter((exercise) => !exercise.archived)
  }

  async isUsedInSessions(id: string): Promise<boolean> {
    return (await this.database.sessionExercises.where('exerciseId').equals(id).count()) > 0
  }

  async deleteOrArchive(id: string): Promise<'deleted' | 'archived'> {
    return this.database.transaction(
      'rw',
      [this.database.exercises, this.database.sessionExercises, this.database.routineDayExercises],
      async () => {
        const hasHistory =
          (await this.database.sessionExercises.where('exerciseId').equals(id).count()) > 0
        const affectedDayIds = [
          ...new Set(
            (await this.database.routineDayExercises.where('exerciseId').equals(id).toArray()).map(
              (item) => item.routineDayId,
            ),
          ),
        ]
        await this.database.routineDayExercises.where('exerciseId').equals(id).delete()
        for (const dayId of affectedDayIds) {
          const remaining = await this.database.routineDayExercises
            .where('routineDayId')
            .equals(dayId)
            .toArray()
          remaining.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
          for (let index = 0; index < remaining.length; index += 1) {
            if (remaining[index]?.order !== index + 1) {
              await this.database.routineDayExercises.update(remaining[index]!.id, { order: index + 1 })
            }
          }
        }

        if (hasHistory) {
          await this.database.exercises.update(id, {
            archived: true,
            nameKey: null,
            updatedAt: nowIso(),
          })
          return 'archived'
        }

        await this.database.exercises.delete(id)
        return 'deleted'
      },
    )
  }
}
