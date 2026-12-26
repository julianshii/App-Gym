import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRepositories } from '@/data/index'
import { GymDatabase } from '@/data/db'
import { generateId } from '@/domain/ids'
import { createExercise, ExerciseValidationError, updateExercise } from '@/services/exercises'
import type { ExerciseInput } from '@/services/exercises'

function input(overrides: Partial<ExerciseInput> = {}): ExerciseInput {
  return {
    name: 'Press banca',
    primaryMuscle: 'pecho',
    secondaryMuscles: ['triceps'],
    equipment: 'barra',
    loadType: 'total',
    incrementKg: '2,5',
    restSec: '120',
    notes: '',
    ...overrides,
  }
}

describe('servicio de ejercicios', () => {
  let database: GymDatabase
  let repos: ReturnType<typeof createRepositories>

  beforeEach(() => {
    database = new GymDatabase(`test-svc-ex-${generateId()}`)
    repos = createRepositories(database)
  })

  afterEach(async () => {
    await database.delete()
  })

  it('valida nombre requerido', async () => {
    await expect(createExercise(input({ name: '   ' }), repos)).rejects.toSatisfy((e: unknown) => {
      return e instanceof ExerciseValidationError && e.fieldErrors.name === 'El nombre es obligatorio.'
    })
  })

  it('valida incremento y descanso', async () => {
    await expect(createExercise(input({ incrementKg: '0' }), repos)).rejects.toBeInstanceOf(ExerciseValidationError)
    await expect(createExercise(input({ incrementKg: '-1' }), repos)).rejects.toBeInstanceOf(ExerciseValidationError)
    await expect(createExercise(input({ incrementKg: 'abc' }), repos)).rejects.toBeInstanceOf(ExerciseValidationError)
    await expect(createExercise(input({ restSec: '-1' }), repos)).rejects.toBeInstanceOf(ExerciseValidationError)
    await expect(createExercise(input({ restSec: '1,5' }), repos)).rejects.toBeInstanceOf(ExerciseValidationError)
  })

  it('normaliza incremento de ladrillos a entero >=1 y rechaza decimales', async () => {
    const created = await createExercise(input({ name: 'Press ladrillos', loadType: 'ladrillos', incrementKg: '2' }), repos)
    expect(created.loadType).toBe('ladrillos')
    expect(created.incrementKg).toBe(2)

    await expect(
      createExercise(input({ name: 'Press ladrillos mal', loadType: 'ladrillos', incrementKg: '1,5' }), repos),
    ).rejects.toBeInstanceOf(ExerciseValidationError)

    await expect(
      createExercise(input({ name: 'Press ladrillos cero', loadType: 'ladrillos', incrementKg: '0' }), repos),
    ).rejects.toBeInstanceOf(ExerciseValidationError)
  })

  it('normaliza secundarios quitando primario y duplicados', async () => {
    const created = await createExercise(
      input({ name: 'Press', secondaryMuscles: ['pecho', 'triceps', 'triceps', 'hombros'] }),
      repos,
    )
    expect(created.secondaryMuscles).toEqual(['triceps', 'hombros'])
  })

  it('rechaza nombre duplicado de ejercicio activo al crear y renombrar', async () => {
    await createExercise(input({ name: 'Dominadas' }), repos)
    await expect(createExercise(input({ name: ' dominadas ' }), repos)).rejects.toSatisfy((e: unknown) => {
      return (
        e instanceof ExerciseValidationError &&
        e.fieldErrors.name === 'Ya existe un ejercicio activo con ese nombre'
      )
    })

    const other = await createExercise(input({ name: 'Remo' }), repos)
    await expect(updateExercise(other.id, input({ name: 'DOMINADAS' }), repos)).rejects.toSatisfy((e: unknown) => {
      return (
        e instanceof ExerciseValidationError &&
        e.fieldErrors.name === 'Ya existe un ejercicio activo con ese nombre'
      )
    })
  })
})
