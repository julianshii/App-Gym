import type { ExerciseRow, GymDatabase, SettingRow } from '../../db'
import { BACKUP_TABLE_NAMES, type BackupTables, type TypedSettingRow } from '../../backup'
import type { Exercise, RangeKey, Routine, RoutineDay } from '@/domain/types'
import type { MaintenanceRepository } from '../ports'
import { nowIso } from './base'
import { exerciseNameKey } from './exercises'

const RANGE_KEYS: readonly string[] = ['1M', '3M', '6M', '1A', 'all']

function isRangeKey(value: unknown): value is RangeKey {
  return typeof value === 'string' && RANGE_KEYS.includes(value)
}

function stripNameKey(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    name: row.name,
    primaryMuscle: row.primaryMuscle,
    secondaryMuscles: row.secondaryMuscles,
    equipment: row.equipment,
    loadType: row.loadType,
    incrementKg: row.incrementKg,
    restSec: row.restSec,
    notes: row.notes,
    archived: row.archived,
    isSample: row.isSample,
  }
}

function toBackupSettingRows(rows: readonly SettingRow[]): TypedSettingRow[] {
  const result: TypedSettingRow[] = []
  for (const row of rows) {
    switch (row.key) {
      case 'activeRoutineId':
      case 'lastStatsExerciseId':
        result.push({
          key: row.key,
          value: typeof row.value === 'string' ? row.value : null,
          updatedAt: row.updatedAt,
        })
        break
      case 'lastStatsRange':
        if (isRangeKey(row.value)) {
          result.push({ key: row.key, value: row.value, updatedAt: row.updatedAt })
        }
        break
      case 'seedDismissed':
        result.push({
          key: row.key,
          value: typeof row.value === 'boolean' ? row.value : false,
          updatedAt: row.updatedAt,
        })
        break
      case 'lastBackupAt':
        result.push({
          key: row.key,
          value: typeof row.value === 'string' ? row.value : null,
          updatedAt: row.updatedAt,
        })
        break
      case 'restTimer':
        break
    }
  }
  return result
}

export class DexieMaintenanceRepository implements MaintenanceRepository {
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    this.database = database
  }

  async deleteSampleData(): Promise<void> {
    await this.database.transaction(
      'rw',
      [
        this.database.exercises,
        this.database.routines,
        this.database.routineDays,
        this.database.routineDayExercises,
        this.database.workoutSessions,
        this.database.sessionExercises,
        this.database.setLogs,
        this.database.bodyWeightLogs,
        this.database.settings,
      ],
      async () => {
        const [exercises, routines, days, dayExercises, sessions, sessionExercises, setLogs, weightLogs] =
          await Promise.all([
            this.database.exercises.toArray(),
            this.database.routines.toArray(),
            this.database.routineDays.toArray(),
            this.database.routineDayExercises.toArray(),
            this.database.workoutSessions.toArray(),
            this.database.sessionExercises.toArray(),
            this.database.setLogs.toArray(),
            this.database.bodyWeightLogs.toArray(),
          ])

        const sampleExerciseIds = new Set(
          exercises.filter((exercise) => exercise.isSample).map((exercise) => exercise.id),
        )
        const sampleRoutineIds = new Set(
          routines.filter((routine) => routine.isSample).map((routine) => routine.id),
        )
        const sampleDayIds = new Set(
          days.filter((day) => day.isSample).map((day) => day.id),
        )

        const realSessionIds = new Set(
          sessions.filter((session) => !session.isSample).map((session) => session.id),
        )
        const adoptedExerciseIds = new Set<string>()
        const promotedDayIds = new Set<string>()
        const promotedRoutineIds = new Set<string>()

        for (const sessionExercise of sessionExercises) {
          if (
            realSessionIds.has(sessionExercise.sessionId) &&
            sampleExerciseIds.has(sessionExercise.exerciseId)
          ) {
            adoptedExerciseIds.add(sessionExercise.exerciseId)
          }
        }

        for (const dayExercise of dayExercises) {
          if (sampleExerciseIds.has(dayExercise.exerciseId)) {
            const day = days.find((item) => item.id === dayExercise.routineDayId)
            const dayIsReal = day !== undefined && !day.isSample
            const routineIsReal =
              day !== undefined && routines.some((item) => item.id === day.routineId && !item.isSample)
            if (!dayExercise.isSample || dayIsReal || routineIsReal) {
              adoptedExerciseIds.add(dayExercise.exerciseId)
              if (day !== undefined && sampleDayIds.has(day.id)) promotedDayIds.add(day.id)
              if (day !== undefined && sampleRoutineIds.has(day.routineId)) {
                promotedRoutineIds.add(day.routineId)
              }
            }
          }
        }

        for (const day of days) {
          if (!day.isSample && sampleRoutineIds.has(day.routineId)) {
            promotedRoutineIds.add(day.routineId)
          }
        }

        for (const day of days) {
          if (day.isSample && !promotedDayIds.has(day.id)) {
            const parentRoutine = routines.find((item) => item.id === day.routineId)
            if (parentRoutine && !parentRoutine.isSample) {
              promotedDayIds.add(day.id)
            }
          }
        }
        for (const day of days) {
          if (promotedDayIds.has(day.id) && sampleRoutineIds.has(day.routineId)) {
            promotedRoutineIds.add(day.routineId)
          }
        }

        const adoptedExercises: Exercise[] = exercises.filter(
          (exercise) => adoptedExerciseIds.has(exercise.id),
        )
        const promotedRoutines: Routine[] = routines.filter((routine) =>
          promotedRoutineIds.has(routine.id),
        )
        const promotedDays: RoutineDay[] = days.filter((day) => promotedDayIds.has(day.id))

        const sessionIdsToDelete = new Set(
          sessions.filter((session) => session.isSample).map((session) => session.id),
        )
        const sessionExerciseIdsToDelete = new Set(
          sessionExercises
            .filter((sessionExercise) => sessionIdsToDelete.has(sessionExercise.sessionId))
            .map((sessionExercise) => sessionExercise.id),
        )
        const sessionExercisesToPromote = sessionExercises.filter(
          (sessionExercise) =>
            sessionExercise.isSample && !sessionIdsToDelete.has(sessionExercise.sessionId),
        )
        const setLogIdsToDelete = setLogs
          .filter((setLog) => sessionExerciseIdsToDelete.has(setLog.sessionExerciseId))
          .map((setLog) => setLog.id)
        const setLogsToPromote = setLogs.filter(
          (setLog) => setLog.isSample && !sessionExerciseIdsToDelete.has(setLog.sessionExerciseId),
        )
        const routineIdsToDelete = new Set(
          routines
            .filter((routine) => routine.isSample && !promotedRoutineIds.has(routine.id))
            .map((routine) => routine.id),
        )
        const dayIdsToDelete = new Set(
          days
            .filter(
              (day) =>
                (day.isSample && !promotedDayIds.has(day.id)) ||
                routineIdsToDelete.has(day.routineId),
            )
            .map((day) => day.id),
        )
        const dayExerciseIdsToDelete = dayExercises
          .filter((dayExercise) => dayIdsToDelete.has(dayExercise.routineDayId))
          .map((dayExercise) => dayExercise.id)
        const dayExercisesToPromote = dayExercises.filter(
          (dayExercise) => dayExercise.isSample && !dayIdsToDelete.has(dayExercise.routineDayId),
        )
        const exerciseIdsToDelete = exercises
          .filter((exercise) => exercise.isSample && !adoptedExerciseIds.has(exercise.id))
          .map((exercise) => exercise.id)
        const weightLogIdsToDelete = weightLogs
          .filter((log) => log.isSample)
          .map((log) => log.id)

        if (adoptedExercises.length > 0) {
          await this.database.exercises.bulkPut(
            adoptedExercises.map((exercise) => ({
              ...exercise,
              isSample: false,
              nameKey: exerciseNameKey(exercise.name, exercise.archived),
              updatedAt: nowIso(),
            })),
          )
        }
        if (promotedRoutines.length > 0) {
          await this.database.routines.bulkPut(
            promotedRoutines.map((routine) => ({
              ...routine,
              isSample: false,
              updatedAt: nowIso(),
            })),
          )
        }
        if (promotedDays.length > 0) {
          await this.database.routineDays.bulkPut(
            promotedDays.map((day) => ({ ...day, isSample: false, updatedAt: nowIso() })),
          )
        }
        if (sessionExercisesToPromote.length > 0) {
          await this.database.sessionExercises.bulkPut(
            sessionExercisesToPromote.map((item) => ({ ...item, isSample: false, updatedAt: nowIso() })),
          )
        }
        if (setLogsToPromote.length > 0) {
          await this.database.setLogs.bulkPut(
            setLogsToPromote.map((item) => ({ ...item, isSample: false, updatedAt: nowIso() })),
          )
        }
        if (dayExercisesToPromote.length > 0) {
          await this.database.routineDayExercises.bulkPut(
            dayExercisesToPromote.map((item) => ({ ...item, isSample: false, updatedAt: nowIso() })),
          )
        }

        await this.bulkDelete(this.database.setLogs, setLogIdsToDelete)
        await this.bulkDelete(this.database.sessionExercises, [...sessionExerciseIdsToDelete])
        await this.bulkDelete(this.database.workoutSessions, [...sessionIdsToDelete])
        await this.bulkDelete(this.database.routineDayExercises, dayExerciseIdsToDelete)
        await this.bulkDelete(this.database.routineDays, [...dayIdsToDelete])
        await this.bulkDelete(this.database.routines, [...routineIdsToDelete])
        await this.bulkDelete(this.database.bodyWeightLogs, weightLogIdsToDelete)
        await this.bulkDelete(this.database.exercises, exerciseIdsToDelete)

        await this.database.settings.put({
          key: 'seedDismissed',
          value: true,
          updatedAt: nowIso(),
        })
      },
    )
  }

  async snapshotTables(): Promise<BackupTables> {
    return this.database.transaction('r', [...BACKUP_TABLE_NAMES], async () => {
      const [exercises, routines, routineDays, routineDayExercises, workoutSessions, sessionExercises, setLogs, bodyWeightLogs, settings] =
        await Promise.all([
          this.database.exercises.toArray(),
          this.database.routines.toArray(),
          this.database.routineDays.toArray(),
          this.database.routineDayExercises.toArray(),
          this.database.workoutSessions.toArray(),
          this.database.sessionExercises.toArray(),
          this.database.setLogs.toArray(),
          this.database.bodyWeightLogs.toArray(),
          this.database.settings.toArray(),
        ])
      return {
        exercises: exercises.map(stripNameKey),
        routines,
        routineDays,
        routineDayExercises,
        workoutSessions,
        sessionExercises,
        setLogs,
        bodyWeightLogs,
        settings: toBackupSettingRows(settings),
      }
    })
  }

  async restoreTables(tables: BackupTables): Promise<void> {
    await this.database.transaction('rw', [...BACKUP_TABLE_NAMES], async () => {
      await this.database.exercises.clear()
      await this.database.routines.clear()
      await this.database.routineDays.clear()
      await this.database.routineDayExercises.clear()
      await this.database.workoutSessions.clear()
      await this.database.sessionExercises.clear()
      await this.database.setLogs.clear()
      await this.database.bodyWeightLogs.clear()
      await this.database.settings.clear()

      await this.database.exercises.bulkPut(
        tables.exercises.map((exercise) => ({
          ...exercise,
          nameKey: exerciseNameKey(exercise.name, exercise.archived),
        })),
      )
      await this.database.routines.bulkPut([...tables.routines])
      await this.database.routineDays.bulkPut([...tables.routineDays])
      await this.database.routineDayExercises.bulkPut([...tables.routineDayExercises])
      await this.database.workoutSessions.bulkPut([...tables.workoutSessions])
      await this.database.sessionExercises.bulkPut([...tables.sessionExercises])
      await this.database.setLogs.bulkPut([...tables.setLogs])
      await this.database.bodyWeightLogs.bulkPut([...tables.bodyWeightLogs])
      await this.database.settings.bulkPut([...tables.settings])
    })
  }

  private async bulkDelete(
    table: {
      bulkDelete(keys: string[]): Promise<void>
    },
    ids: string[],
  ): Promise<void> {
    if (ids.length === 0) return
    await table.bulkDelete(ids)
  }
}
