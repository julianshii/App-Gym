import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateId } from '@/domain/ids'
import { renumberSets } from '@/domain/volume'
import { GymDatabase } from '@/data/db'
import { createRepositories, type Repositories } from '@/data/index'
import {
  bodyWeightLog,
  CREATED_AT,
  exercise,
  routine,
  routineDay,
  routineDayExercise,
  sessionExercise,
  setLog,
  workoutSession,
} from './factories'

describe('repositorios Dexie', () => {
  let database: GymDatabase
  let repos: Repositories

  beforeEach(() => {
    database = new GymDatabase(`test-repos-${generateId()}`)
    repos = createRepositories(database)
  })

  afterEach(async () => {
    await database.delete()
  })

  it('hace CRUD en todas las tablas', async () => {
    await repos.exercises.save(exercise({ id: 'ex-a', name: 'Press banca' }))
    await repos.routines.save(routine({ id: 'routine-a' }))
    await repos.routineDays.save(routineDay({ id: 'day-a', routineId: 'routine-a' }))
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-a', routineDayId: 'day-a', exerciseId: 'ex-a' }),
    )
    await repos.workoutSessions.save(workoutSession({ id: 'session-a' }))
    await repos.sessionExercises.save(
      sessionExercise({ id: 'se-a', sessionId: 'session-a', exerciseId: 'ex-a' }),
    )
    await repos.setLogs.save(setLog({ id: 'set-a', sessionExerciseId: 'se-a' }))
    await repos.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-a' }))

    expect((await repos.exercises.get('ex-a'))?.name).toBe('Press banca')
    expect(await repos.routines.list()).toHaveLength(1)
    expect((await repos.routineDays.listByRoutine('routine-a'))[0]?.id).toBe('day-a')
    expect((await repos.routineDayExercises.listByDay('day-a'))[0]?.id).toBe('rde-a')
    expect((await repos.routineDayExercises.listByExercise('ex-a'))[0]?.id).toBe('rde-a')
    expect((await repos.workoutSessions.listByDateRange('2026-01-01', '2026-01-31'))[0]?.id).toBe(
      'session-a',
    )
    expect((await repos.sessionExercises.listBySession('session-a'))[0]?.id).toBe('se-a')
    expect(await repos.sessionExercises.isExerciseUsed('ex-a')).toBe(true)
    expect((await repos.setLogs.getByKey('se-a', 'working', 1))?.id).toBe('set-a')
    expect((await repos.bodyWeightLogs.getByDate('2026-01-10'))?.id).toBe('bw-a')
    expect((await repos.bodyWeightLogs.listDescending())[0]?.id).toBe('bw-a')
    expect((await repos.bodyWeightLogs.listByRange('2026-01-01', '2026-01-31'))[0]?.id).toBe('bw-a')

    await repos.exercises.update('ex-a', { name: 'Press inclinado' })
    await expect(repos.exercises.deleteOrArchive('ex-a')).resolves.toBe('archived')
    await repos.routineDayExercises.delete('rde-a')
    await repos.setLogs.delete('set-a')

    expect(await repos.exercises.get('ex-a')).toMatchObject({ archived: true })
    expect(await repos.routineDayExercises.get('rde-a')).toBeNull()
    expect(await repos.setLogs.get('set-a')).toBeNull()
  })

  it('mantiene nameKey interno y sincronizado sin índices booleanos', async () => {
    const archivedA = exercise({ id: 'arch-a', name: 'Press inclinado', archived: true })
    const archivedB = exercise({ id: 'arch-b', name: ' press inclinado ', archived: true })
    await repos.exercises.save(archivedA)
    await repos.exercises.save(archivedB)

    expect((await database.exercises.get('arch-a'))?.nameKey).toBeNull()
    expect((await database.exercises.get('arch-b'))?.nameKey).toBeNull()

    await repos.exercises.save(exercise({ id: 'active-a', name: 'Press Inclinado' }))
    expect((await database.exercises.get('active-a'))?.nameKey).toBe('press inclinado')
    expect((await repos.exercises.findByNameKey('press inclinado'))?.id).toBe('active-a')
    await expect(repos.exercises.listActive()).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'active-a' })]),
    )

    await repos.exercises.save(exercise({ id: 'active-b', name: 'Sentadilla' }))
    await expect(
      repos.exercises.update('active-b', { name: 'PRESS INCLINADO' }),
    ).rejects.toThrow()

    await repos.exercises.update('active-a', { archived: true })
    expect((await database.exercises.get('active-a'))?.nameKey).toBeNull()
    await expect(
      repos.exercises.update('active-b', { name: 'PRESS INCLINADO' }),
    ).resolves.toMatchObject({ name: 'PRESS INCLINADO' })
    expect((await database.exercises.get('active-b'))?.nameKey).toBe('press inclinado')
  })

  it('hace upsert de peso corporal por fecha preservando id y createdAt', async () => {
    const first = bodyWeightLog({ id: 'bw-first', date: '2026-01-10', weightKg: 80 })
    await repos.bodyWeightLogs.save(first)
    expect(first.createdAt).toBe(CREATED_AT)

    const updated = await repos.bodyWeightLogs.upsertByDate(
      bodyWeightLog({
        id: 'bw-new-uuid',
        date: '2026-01-10',
        weightKg: 81.5,
        createdAt: '2030-01-01T00:00:00.000Z',
        note: 'Actualizado',
      }),
    )

    expect(updated.id).toBe('bw-first')
    expect(updated.createdAt).toBe(CREATED_AT)
    expect(updated.weightKg).toBe(81.5)
    expect(updated.note).toBe('Actualizado')
    expect(await database.bodyWeightLogs.where('date').equals('2026-01-10').count()).toBe(1)
  })

  it('busca la última sesión completada del ejercicio deduplicando sessionIds', async () => {
    const exerciseId = 'ex-target'
    await repos.workoutSessions.save(
      workoutSession({ id: 's-old', date: '2026-01-01', startedAt: '2026-01-01T10:00:00.000Z' }),
    )
    await repos.workoutSessions.save(
      workoutSession({ id: 's-new', date: '2026-01-05', startedAt: '2026-01-05T10:00:00.000Z' }),
    )
    await repos.workoutSessions.save(
      workoutSession({
        id: 's-live',
        date: '2026-01-07',
        status: 'in_progress',
        endedAt: null,
      }),
    )

    await repos.sessionExercises.saveMany([
      sessionExercise({ id: 'se-old', sessionId: 's-old', exerciseId }),
      sessionExercise({ id: 'se-new-1', sessionId: 's-new', exerciseId }),
      sessionExercise({ id: 'se-new-2', sessionId: 's-new', exerciseId, order: 2 }),
      sessionExercise({ id: 'se-live', sessionId: 's-live', exerciseId }),
    ])

    const completed = await repos.workoutSessions.listCompletedByExercise(exerciseId)
    expect(completed.map((session) => session.id)).toEqual(['s-new', 's-old'])
    expect((await repos.workoutSessions.getLastCompletedByExercise(exerciseId))?.id).toBe('s-new')
    expect(
      (await repos.workoutSessions.getLastCompletedByExercise(exerciseId, 's-new'))?.id,
    ).toBe('s-old')
    expect((await repos.workoutSessions.getInProgress())?.id).toBe('s-live')
  })

  it('lee settings con defaults, acepta null y permite remove', async () => {
    expect(await repos.settings.getAll()).toEqual({
      activeRoutineId: null,
      lastStatsExerciseId: null,
      lastStatsRange: '1M',
      restTimer: null,
      seedDismissed: false,
      lastBackupAt: null,
    })

    const timer = {
      startedAt: '2026-01-10T10:00:00.000Z',
      endsAt: '2026-01-10T10:01:30.000Z',
      durationSec: 90,
      sessionExerciseId: 'se-1',
    }
    await repos.settings.set('restTimer', timer)
    expect(await repos.settings.get('restTimer')).toEqual(timer)
    expect((await repos.settings.getAll()).restTimer).toEqual(timer)

    await repos.settings.set('restTimer', null)
    expect(await repos.settings.get('restTimer')).toBeNull()

    await repos.settings.set('seedDismissed', true)
    expect((await repos.settings.getAll()).seedDismissed).toBe(true)
    await repos.settings.remove('seedDismissed')
    expect((await repos.settings.getAll()).seedDismissed).toBe(false)
  })

  it('renumera series en una transacción sin colisión de clave', async () => {
    await repos.setLogs.saveMany([
      setLog({ id: 'w1', sessionExerciseId: 'se-1', setType: 'working', setNumber: 3 }),
      setLog({ id: 'w2', sessionExerciseId: 'se-1', setType: 'working', setNumber: 1 }),
      setLog({ id: 'h1', sessionExerciseId: 'se-1', setType: 'warmup', setNumber: 2 }),
      setLog({ id: 'd1', sessionExerciseId: 'se-1', setType: 'drop', setNumber: 4 }),
      setLog({ id: 'd2', sessionExerciseId: 'se-1', setType: 'drop', setNumber: 9 }),
    ])

    await repos.transaction(['setLogs'], async () => {
      await repos.setLogs.delete('w1')
      const current = await repos.setLogs.listBySessionExercise('se-1')
      const edited = current.map((item) =>
        item.id === 'd2' ? { ...item, setType: 'working' as const } : item,
      )
      await repos.setLogs.saveMany(renumberSets(edited))
    })

    const result = await repos.setLogs.listBySessionExercise('se-1')
    expect(result.map((item) => [item.id, item.setType, item.setNumber])).toEqual([
      ['h1', 'warmup', 1],
      ['w2', 'working', 1],
      ['d2', 'working', 2],
      ['d1', 'drop', 1],
    ])
    expect(new Set(result.map((item) => `${item.sessionExerciseId}|${item.setType}|${item.setNumber}`)).size).toBe(
      result.length,
    )
  })
})
