import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRepositories } from '@/data/index'
import { GymDatabase } from '@/data/db'
import { generateId } from '@/domain/ids'
import {
  createEmptyRoutineDraft,
  deleteRoutine,
  createRoutineExerciseDraft,
  duplicateDayDraft,
  duplicateRoutine,
  getRoutineDraft,
  normalizeOrders,
  saveRoutineDraft,
  validateRoutineDraft,
} from '@/services/routines'
import { exercise, routine, routineDay, routineDayExercise } from '../data/factories'

describe('servicio de rutinas', () => {
  let database: GymDatabase
  let repos: ReturnType<typeof createRepositories>

  beforeEach(() => {
    database = new GymDatabase(`test-svc-routines-${generateId()}`)
    repos = createRepositories(database)
  })

  afterEach(async () => {
    await database.delete()
  })

  it('valida nombre, día y campos de ejercicio', () => {
    const draft = createEmptyRoutineDraft()
    draft.name = ''
    draft.days[0]!.name = ''
    draft.days[0]!.exercises.push({
      id: 'x',
      exerciseId: 'ex1',
      exerciseName: 'Press',
      order: 1,
      warmupSets: -1,
      workingSets: 3,
      repRangeText: '10-8',
      rirTargetText: '9-1',
      restSec: '-5',
      note: '',
      isSample: false,
    })
    const result = validateRoutineDraft(draft)
    expect(result.valid).toBe(false)
    expect(result.errors.name).toBeTruthy()
    expect(result.errors.days[draft.days[0]!.id]?.name).toBeTruthy()
    const exErrors = result.errors.days[draft.days[0]!.id]?.exercises.x
    expect(exErrors?.warmupSets).toBeTruthy()
    expect(exErrors?.repRange).toBeTruthy()
    expect(exErrors?.rirTarget).toBeTruthy()
    expect(exErrors?.restSec).toBeTruthy()
  })

  it('reordena días y ejercicios y normaliza order', () => {
    const items = normalizeOrders([{ order: 9 }, { order: 1 }, { order: 3 }])
    expect(items.map((i) => i.order)).toEqual([1, 2, 3])
  })

  it('duplica día con nuevos ids y isSample false', () => {
    const original = {
      id: 'd1',
      name: 'Pecho',
      order: 1,
      isSample: true,
      exercises: [
        { id: 'e1', exerciseId: 'ex1', exerciseName: 'Press', order: 1, warmupSets: 1, workingSets: 3, repRangeText: '8-10', rirTargetText: '1-2', restSec: '', note: '', isSample: true },
      ],
    }
    const copy = duplicateDayDraft(original, 2)
    expect(copy.id).not.toBe(original.id)
    expect(copy.name).toContain('(copia)')
    expect(copy.isSample).toBe(false)
    expect(copy.exercises[0]!.id).not.toBe('e1')
    expect(copy.exercises[0]!.isSample).toBe(false)
    expect(copy.order).toBe(2)
  })

  it('borra rutina en cascada y limpia activeRoutineId', async () => {
    await repos.routines.save(routine({ id: 'r-active', name: 'Activa' }))
    await repos.routineDays.save(routineDay({ id: 'd-active', routineId: 'r-active' }))
    await repos.routineDayExercises.save(
      routineDayExercise({ id: 'rde-active', routineDayId: 'd-active', exerciseId: 'ex-1' }),
    )
    await repos.settings.set('activeRoutineId', 'r-active')

    await deleteRoutine('r-active', repos)

    expect(await repos.routines.get('r-active')).toBeNull()
    expect(await repos.routineDays.get('d-active')).toBeNull()
    expect(await repos.routineDayExercises.get('rde-active')).toBeNull()
    expect(await repos.settings.get('activeRoutineId')).toBeNull()
  })

  it('guarda rutina con N días y duplica rutina con ids nuevos', async () => {
    await repos.exercises.save(exercise({ id: 'ex-1', name: 'Press banca' }))
    await repos.exercises.save(exercise({ id: 'ex-2', name: 'Remo' }))

    const draft = createEmptyRoutineDraft()
    draft.name = 'Upper'
    draft.days = [
      { id: 'd1', name: 'Día 1', order: 1, isSample: false, exercises: [createRoutineExerciseDraft((await repos.exercises.get('ex-1'))!, 1)] },
      { id: 'd2', name: 'Día 2', order: 2, isSample: false, exercises: [createRoutineExerciseDraft((await repos.exercises.get('ex-2'))!, 1)] },
    ]
    const savedId = await saveRoutineDraft(draft, repos)
    const loaded = await getRoutineDraft(savedId, repos)
    expect(loaded?.name).toBe('Upper')
    expect(loaded?.days).toHaveLength(2)
    expect(loaded?.days[0]?.exercises).toHaveLength(1)
    expect(loaded?.days[1]?.exercises).toHaveLength(1)

    const copyId = await duplicateRoutine(savedId, repos)
    expect(copyId).toBeTruthy()
    expect(copyId).not.toBe(savedId)
    const copy = await getRoutineDraft(copyId!, repos)
    expect(copy?.name).toBe('Upper (copia)')
    expect(copy?.isSample).toBe(false)
    expect(copy?.days).toHaveLength(2)
    expect(copy?.days[0]?.id).not.toBe(loaded?.days[0]?.id)
    expect(copy?.days[0]?.isSample).toBe(false)
    expect(copy?.days[0]?.exercises[0]?.id).not.toBe(loaded?.days[0]?.exercises[0]?.id)
  })
})
