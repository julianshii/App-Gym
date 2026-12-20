import { describe, expect, it } from 'vitest'
import { renumberSets, sessionVolume, setVolume, type VolumeSetInput } from './volume'
import type { SetLog, SetType } from './types'

function set(overrides: Partial<SetLog> = {}): SetLog {
  return {
    id: 'set-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sessionExerciseId: 'se-1',
    setType: 'working',
    setNumber: 1,
    weight: 100,
    reps: 5,
    rir: 2,
    completed: true,
    completedAt: '2026-01-01T01:00:00.000Z',
    isSample: false,
    ...overrides,
  }
}

function input(overrides: Partial<VolumeSetInput> = {}): VolumeSetInput {
  return { set: set(), loadType: 'total', ...overrides }
}

describe('setVolume', () => {
  it('calcula peso por repeticiones en series efectivas completadas', () => {
    expect(setVolume(set(), 'total')).toBe(500)
  })

  it('duplica el peso de una sola mancuerna', () => {
    expect(setVolume(set({ weight: 20, reps: 10 }), 'por_mancuerna')).toBe(400)
  })

  it('usa carga efectiva en peso corporal con lastre', () => {
    expect(setVolume(set({ weight: -20, reps: 5 }), 'peso_corporal_mas_lastre', 80)).toBe(300)
    expect(setVolume(set({ weight: 10, reps: 5 }), 'peso_corporal_mas_lastre', 80)).toBe(450)
  })

  it.each([
    set({ setType: 'warmup' }),
    set({ completed: false }),
    set({ weight: null }),
    set({ reps: null }),
    set({ reps: 0 }),
    set({ weight: 0 }),
    set({ weight: -100 }),
  ])('devuelve null para la serie %o', (value) => {
    expect(setVolume(value, 'total')).toBeNull()
  })

  it.each([undefined, null, 0, -5])('devuelve null sin peso corporal usable (%s)', (bodyWeightKg) => {
    expect(setVolume(set({ weight: -20, reps: 5 }), 'peso_corporal_mas_lastre', bodyWeightKg)).toBeNull()
  })

  it('devuelve null si la carga efectiva no es positiva', () => {
    expect(setVolume(set({ weight: -100, reps: 5 }), 'peso_corporal_mas_lastre', 80)).toBeNull()
  })
})

describe('sessionVolume', () => {
  it('suma solo efectivas completadas y reporta las omitidas', () => {
    const result = sessionVolume([
      input({ set: set({ weight: 100, reps: 5 }), loadType: 'total' }),
      input({ set: set({ weight: 20, reps: 10 }), loadType: 'por_mancuerna' }),
      input({ set: set({ setType: 'warmup' }), loadType: 'total' }),
      input({ set: set({ completed: false }), loadType: 'total' }),
      input({
        set: set({ weight: -20, reps: 5 }),
        loadType: 'peso_corporal_mas_lastre',
      }),
    ])

    expect(result).toEqual({ total: 900, omittedSets: 1 })
  })

  it('devuelve cero y sin omitidas cuando no hay efectivas completadas', () => {
    expect(
      sessionVolume([
        input({ set: set({ setType: 'warmup' }) }),
        input({ set: set({ completed: false }) }),
      ]),
    ).toEqual({ total: 0, omittedSets: 0 })
  })
})

describe('renumberSets', () => {
  it('numera desde 1 por tipo manteniendo el orden visual', () => {
    const original = [
      set({ id: 'a', setType: 'working' as SetType, setNumber: 4 }),
      set({ id: 'b', setType: 'warmup' as SetType, setNumber: 2 }),
      set({ id: 'c', setType: 'working' as SetType, setNumber: 7 }),
      set({ id: 'd', setType: 'drop' as SetType, setNumber: 9 }),
      set({ id: 'e', setType: 'warmup' as SetType, setNumber: 1 }),
    ]

    const result = renumberSets(original)

    expect(result.map((item) => [item.id, item.setType, item.setNumber])).toEqual([
      ['a', 'working', 1],
      ['b', 'warmup', 1],
      ['c', 'working', 2],
      ['d', 'drop', 1],
      ['e', 'warmup', 2],
    ])
  })

  it('renumera al eliminar y al cambiar el tipo sin mutar el original', () => {
    const original = [
      set({ id: 'a', setType: 'working', setNumber: 1 }),
      set({ id: 'b', setType: 'working', setNumber: 2 }),
      set({ id: 'c', setType: 'working', setNumber: 3 }),
    ]

    const afterDelete = renumberSets(original.filter((item) => item.id !== 'b'))
    expect(afterDelete.map((item) => item.setNumber)).toEqual([1, 2])

    const afterTypeChange = renumberSets(
      original.map((item) => (item.id === 'b' ? { ...item, setType: 'drop' as SetType } : item)),
    )
    expect(afterTypeChange.map((item) => [item.id, item.setType, item.setNumber])).toEqual([
      ['a', 'working', 1],
      ['b', 'drop', 1],
      ['c', 'working', 2],
    ])
    expect(original.map((item) => item.setNumber)).toEqual([1, 2, 3])
  })

  it('no colisiona al invertir tipos en un solo lote', () => {
    const original = [
      set({ id: 'a', setType: 'working', setNumber: 1 }),
      set({ id: 'b', setType: 'drop', setNumber: 1 }),
    ]

    const swapped = renumberSets(
      original.map((item) => ({
        ...item,
        setType: (item.setType === 'working' ? 'drop' : 'working') as SetType,
      })),
    )

    expect(new Set(swapped.map((item) => `${item.setType}:${item.setNumber}`)).size).toBe(2)
    expect(swapped.map((item) => item.setNumber)).toEqual([1, 1])
  })
})
