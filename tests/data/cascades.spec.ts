import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateId } from '@/domain/ids'
import { GymDatabase } from '@/data/db'
import { createRepositories, type Repositories } from '@/data/index'
import {
  bodyWeightLog,
  exercise,
  routine,
  routineDay,
  routineDayExercise,
  sessionExercise,
  setLog,
  workoutSession,
} from './factories'

describe('operaciones multi-tabla', () => {
  let database: GymDatabase
  let repos: Repositories

  beforeEach(() => {
    database = new GymDatabase(`test-cascade-${generateId()}`)
    repos = createRepositories(database)
  })

  afterEach(async () => {
    await database.delete()
  })

  it('borra sesión en cascada sin tocar otras sesiones', async () => {
    await repos.workoutSessions.save(workoutSession({ id: 's-1' }))
    await repos.workoutSessions.save(workoutSession({ id: 's-2', date: '2026-01-11' }))
    await repos.sessionExercises.saveMany([
      sessionExercise({ id: 'se-1', sessionId: 's-1' }),
      sessionExercise({ id: 'se-2', sessionId: 's-2', exerciseId: 'ex-2' }),
    ])
    await repos.setLogs.saveMany([
      setLog({ id: 'set-1', sessionExerciseId: 'se-1' }),
      setLog({ id: 'set-2', sessionExerciseId: 'se-2' }),
    ])

    await repos.workoutSessions.deleteCascade('s-1')

    expect(await repos.workoutSessions.get('s-1')).toBeNull()
    expect(await repos.sessionExercises.get('se-1')).toBeNull()
    expect(await repos.setLogs.get('set-1')).toBeNull()
    expect(await repos.workoutSessions.get('s-2')).not.toBeNull()
    expect(await repos.sessionExercises.get('se-2')).not.toBeNull()
    expect(await repos.setLogs.get('set-2')).not.toBeNull()
  })

  it('borra rutina y día en cascada', async () => {
    await repos.routines.save(routine({ id: 'r-1' }))
    await repos.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1' }))
    await repos.routineDays.save(routineDay({ id: 'd-2', routineId: 'r-1', order: 2 }))
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-1', routineDayId: 'd-1', exerciseId: 'ex-1' }),
    )
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-2', routineDayId: 'd-2', exerciseId: 'ex-2', order: 2 }),
    )

    await repos.routineDays.deleteCascade('d-1')
    expect(await repos.routineDays.get('d-1')).toBeNull()
    expect(await repos.routineDayExercises.get('rde-1')).toBeNull()
    expect(await repos.routineDayExercises.get('rde-2')).not.toBeNull()

    await repos.routines.deleteCascade('r-1')
    expect(await repos.routines.get('r-1')).toBeNull()
    expect(await repos.routineDays.get('d-2')).toBeNull()
    expect(await repos.routineDayExercises.get('rde-2')).toBeNull()
  })

  it('borra o archiva ejercicios según historial', async () => {
    await repos.exercises.save(exercise({ id: 'ex-free', name: 'Sin historial' }))
    await repos.exercises.save(exercise({ id: 'ex-used', name: 'Con historial' }))
    await repos.routineDayExercises.save(routineDayExercise({ id: 'rde-free', exerciseId: 'ex-free' }))
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-used', exerciseId: 'ex-used', order: 2 }),
    )
    await repos.sessionExercises.save(
      sessionExercise({ id: 'se-used', exerciseId: 'ex-used', sessionId: 's-used' }),
    )
    await repos.workoutSessions.save(workoutSession({ id: 's-used' }))

    await expect(repos.exercises.deleteOrArchive('ex-free')).resolves.toBe('deleted')
    await expect(repos.exercises.deleteOrArchive('ex-used')).resolves.toBe('archived')

    expect(await repos.exercises.get('ex-free')).toBeNull()
    expect(await repos.routineDayExercises.get('rde-free')).toBeNull()
    expect(await repos.routineDayExercises.get('rde-used')).toBeNull()
    expect(await repos.exercises.get('ex-used')).toMatchObject({ archived: true })
    expect((await database.exercises.get('ex-used'))?.nameKey).toBeNull()
    expect(await repos.exercises.findByNameKey('con historial')).toBeNull()
    expect(await repos.sessionExercises.get('se-used')).not.toBeNull()
    expect(await repos.workoutSessions.get('s-used')).not.toBeNull()
  })


  it('promueve hijos sample bajo sesión real conservada y borra la muestra completa', async () => {
    await repos.exercises.save(exercise({ id: 'ex-sample', name: 'Muestra', isSample: true }))
    await repos.workoutSessions.save(workoutSession({ id: 's-real', isSample: false }))
    await repos.workoutSessions.save(workoutSession({ id: 's-sample', date: '2026-01-11', isSample: true }))
    await repos.sessionExercises.saveMany([
      sessionExercise({ id: 'se-real-child', sessionId: 's-real', exerciseId: 'ex-sample', isSample: true }),
      sessionExercise({ id: 'se-sample', sessionId: 's-sample', exerciseId: 'ex-sample', isSample: true }),
    ])
    await repos.setLogs.saveMany([
      setLog({ id: 'set-real-child', sessionExerciseId: 'se-real-child', isSample: true }),
      setLog({ id: 'set-sample', sessionExerciseId: 'se-sample', isSample: true }),
    ])

    await repos.maintenance.deleteSampleData()

    expect(await repos.workoutSessions.get('s-real')).toMatchObject({ isSample: false })
    expect(await repos.sessionExercises.get('se-real-child')).toMatchObject({ isSample: false, sessionId: 's-real' })
    expect(await repos.setLogs.get('set-real-child')).toMatchObject({ isSample: false, sessionExerciseId: 'se-real-child' })
    expect(await repos.workoutSessions.get('s-sample')).toBeNull()
    expect(await repos.sessionExercises.get('se-sample')).toBeNull()
    expect(await repos.setLogs.get('set-sample')).toBeNull()
    expect(await repos.settings.get('seedDismissed')).toBe(true)
  })
  it('borra datos de ejemplo adoptando solo ejercicios y padres de plantilla', async () => {
    await repos.exercises.save(exercise({ id: 'ex-real', name: 'Real' }))
    await repos.exercises.save(
      exercise({ id: 'ex-adopt-session', name: 'Adoptada por sesión', isSample: true }),
    )
    await repos.exercises.save(
      exercise({ id: 'ex-adopt-routine', name: 'Adoptada por rutina', isSample: true }),
    )
    await repos.exercises.save(
      exercise({ id: 'ex-sample-only', name: 'Solo ejemplo', isSample: true }),
    )
    await repos.exercises.save(
      exercise({ id: 'ex-sample-live-se', name: 'Ejemplo con SE real', isSample: true }),
    )

    await repos.workoutSessions.save(workoutSession({ id: 's-real', date: '2026-01-10' }))
    await repos.workoutSessions.save(
      workoutSession({ id: 's-sample', date: '2026-01-11', isSample: true }),
    )
    await repos.sessionExercises.saveMany([
      sessionExercise({ id: 'se-real', sessionId: 's-real', exerciseId: 'ex-adopt-session' }),
      sessionExercise({
        id: 'se-sample',
        sessionId: 's-sample',
        exerciseId: 'ex-sample-only',
        isSample: true,
      }),
      sessionExercise({
        id: 'se-sample-live',
        sessionId: 's-sample',
        exerciseId: 'ex-sample-live-se',
        order: 2,
      }),
    ])
    await repos.setLogs.saveMany([
      setLog({ id: 'set-real', sessionExerciseId: 'se-real' }),
      setLog({ id: 'set-sample', sessionExerciseId: 'se-sample', isSample: true }),
    ])

    await repos.routines.save(
      routine({ id: 'r-sample', name: 'Rutina ejemplo', isSample: true }),
    )
    await repos.routines.save(
      routine({ id: 'r-sample-2', name: 'Rutina ejemplo 2', isSample: true }),
    )
    await repos.routineDays.save(
      routineDay({ id: 'd-sample', routineId: 'r-sample', isSample: true }),
    )
    await repos.routineDays.save(
      routineDay({ id: 'd-sample-2', routineId: 'r-sample-2', isSample: true }),
    )
    await repos.routineDayExercises.save(
      routineDayExercise({
        id: 'rde-real',
        routineDayId: 'd-sample',
        exerciseId: 'ex-adopt-routine',
      }),
    )
    await repos.routineDayExercises.save(
      routineDayExercise({
        id: 'rde-sample',
        routineDayId: 'd-sample-2',
        exerciseId: 'ex-sample-only',
        isSample: true,
      }),
    )

    await repos.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-real', date: '2026-01-10' }))
    await repos.bodyWeightLogs.save(
      bodyWeightLog({ id: 'bw-sample', date: '2026-01-11', isSample: true }),
    )

    await repos.maintenance.deleteSampleData()

    expect(await repos.exercises.get('ex-real')).not.toBeNull()
    expect(await repos.exercises.get('ex-adopt-session')).toMatchObject({ isSample: false })
    expect(await repos.exercises.get('ex-adopt-routine')).toMatchObject({ isSample: false })
    expect((await database.exercises.get('ex-adopt-session'))?.nameKey).toBe(
      'adoptada por sesión',
    )
    expect(await repos.exercises.get('ex-sample-only')).toBeNull()
    expect(await repos.exercises.get('ex-sample-live-se')).toBeNull()

    expect(await repos.routines.get('r-sample')).toMatchObject({ isSample: false })
    expect(await repos.routineDays.get('d-sample')).toMatchObject({ isSample: false })
    expect(await repos.routineDayExercises.get('rde-real')).not.toBeNull()
    expect(await repos.routines.get('r-sample-2')).toBeNull()
    expect(await repos.routineDays.get('d-sample-2')).toBeNull()
    expect(await repos.routineDayExercises.get('rde-sample')).toBeNull()

    expect(await repos.workoutSessions.get('s-real')).not.toBeNull()
    expect(await repos.sessionExercises.get('se-real')).not.toBeNull()
    expect(await repos.setLogs.get('set-real')).not.toBeNull()
    expect(await repos.workoutSessions.get('s-sample')).toBeNull()
    expect(await repos.sessionExercises.get('se-sample')).toBeNull()
    expect(await repos.sessionExercises.get('se-sample-live')).toBeNull()
    expect(await repos.setLogs.get('set-sample')).toBeNull()

    expect(await repos.bodyWeightLogs.get('bw-real')).not.toBeNull()
    expect(await repos.bodyWeightLogs.get('bw-sample')).toBeNull()
    expect(await repos.settings.get('seedDismissed')).toBe(true)
  })
})
