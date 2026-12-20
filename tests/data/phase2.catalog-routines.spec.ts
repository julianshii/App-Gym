import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRepositories, type Repositories } from '@/data/index'
import { GymDatabase } from '@/data/db'
import { generateId } from '@/domain/ids'
import { exercise, routine, routineDay, routineDayExercise, sessionExercise, setLog, workoutSession } from './factories'

describe('Fase 2 - catálogo y rutinas (integración)', () => {
  let database: GymDatabase
  let repos: Repositories

  beforeEach(() => {
    database = new GymDatabase(`test-phase2-${generateId()}`)
    repos = createRepositories(database)
  })

  afterEach(async () => {
    await database.delete()
  })

  it('crear rutina -> sesión con snapshot -> editar ejercicio y borrar día: la sesión queda intacta', async () => {
    await repos.exercises.save(exercise({ id: 'ex-1', name: 'Press banca', loadType: 'total', incrementKg: 2.5 }))
    await repos.routines.save(routine({ id: 'r-1', name: 'Pecho' }))
    await repos.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1', name: 'Día 1', order: 1 }))
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-1', routineDayId: 'd-1', exerciseId: 'ex-1', order: 1 }),
    )
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-2', routineDayId: 'd-1', exerciseId: 'ex-1', order: 2 }),
    )

    await repos.workoutSessions.save(
      workoutSession({
        id: 's-1',
        status: 'completed',
        dayId: 'd-1',
        dayNameSnapshot: 'Día 1',
        date: '2026-03-01',
      }),
    )
    await repos.sessionExercises.save(
      sessionExercise({
        id: 'se-1',
        sessionId: 's-1',
        exerciseId: 'ex-1',
        nameSnapshot: 'Press banca',
        loadTypeSnapshot: 'total',
        incrementSnapshot: 2.5,
        restSecSnapshot: 120,
        note: 'nota snap',
      }),
    )
    await repos.setLogs.save(setLog({ id: 'set-1', sessionExerciseId: 'se-1', weight: 80, reps: 8, rir: 2 }))

    const beforeSession = structuredClone(await repos.workoutSessions.get('s-1'))
    const beforeSe = structuredClone(await repos.sessionExercises.get('se-1'))
    const beforeSet = structuredClone(await repos.setLogs.get('set-1'))

    await repos.exercises.update('ex-1', {
      name: 'Press banca modificado',
      loadType: 'por_mancuerna',
      incrementKg: 5,
      restSec: 180,
    })
    await repos.routineDays.deleteCascade('d-1')

    expect(await repos.routineDays.get('d-1')).toBeNull()
    expect(await repos.routineDayExercises.get('rde-1')).toBeNull()

    expect(await repos.workoutSessions.get('s-1')).toEqual(beforeSession)
    expect(await repos.sessionExercises.get('se-1')).toEqual(beforeSe)
    expect(await repos.setLogs.get('set-1')).toEqual(beforeSet)
    expect((await repos.sessionExercises.get('se-1'))?.nameSnapshot).toBe('Press banca')
    expect((await repos.sessionExercises.get('se-1'))?.loadTypeSnapshot).toBe('total')
    expect((await repos.sessionExercises.get('se-1'))?.incrementSnapshot).toBe(2.5)
  })

  it('deleteOrArchive archiva ejercicio usado, quita de routineDayExercises, conserva sesión y libera nombre', async () => {
    await repos.exercises.save(exercise({ id: 'ex-used', name: 'Remo' }))
    await repos.routines.save(routine({ id: 'r-1' }))
    await repos.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1' }))
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-1', routineDayId: 'd-1', exerciseId: 'ex-used', order: 1 }),
    )
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-2', routineDayId: 'd-1', exerciseId: 'other', order: 2 }),
    )
    await repos.workoutSessions.save(workoutSession({ id: 's-1' }))
    await repos.sessionExercises.save(sessionExercise({ id: 'se-1', sessionId: 's-1', exerciseId: 'ex-used' }))
    await repos.setLogs.save(setLog({ id: 'set-1', sessionExerciseId: 'se-1' }))

    const beforeSession = structuredClone(await repos.workoutSessions.get('s-1'))
    const beforeSe = structuredClone(await repos.sessionExercises.get('se-1'))
    const beforeSet = structuredClone(await repos.setLogs.get('set-1'))

    await expect(repos.exercises.deleteOrArchive('ex-used')).resolves.toBe('archived')

    const archived = await repos.exercises.get('ex-used')
    expect(archived).toMatchObject({ id: 'ex-used', archived: true })
    expect((await database.exercises.get('ex-used'))?.nameKey).toBeNull()
    expect(await repos.routineDayExercises.get('rde-1')).toBeNull()
    expect((await repos.routineDayExercises.get('rde-2'))?.order).toBe(1)
    expect(await repos.workoutSessions.get('s-1')).toEqual(beforeSession)
    expect(await repos.sessionExercises.get('se-1')).toEqual(beforeSe)
    expect(await repos.setLogs.get('set-1')).toEqual(beforeSet)

    await expect(
      repos.exercises.save(exercise({ id: 'ex-new', name: 'Remo', archived: false })),
    ).resolves.toMatchObject({ id: 'ex-new', name: 'Remo' })
    expect((await repos.exercises.findByNameKey('remo'))?.id).toBe('ex-new')
  })
})
