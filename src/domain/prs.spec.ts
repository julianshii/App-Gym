import { describe, expect, it } from 'vitest'
import { detectNewPRs, findPRs, type PRSetInput } from './prs'
import type { SetLog } from './types'

function set(overrides: Partial<SetLog> = {}): SetLog {
  return {
    id: 'set',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sessionExerciseId: 'se',
    setType: 'working',
    setNumber: 1,
    weight: 100,
    reps: 5,
    rir: 1,
    completed: true,
    completedAt: '2026-01-01T01:00:00.000Z',
    isSample: false,
    ...overrides,
  }
}

function input(overrides: Partial<PRSetInput> = {}): PRSetInput {
  return {
    set: set(),
    exerciseId: 'ex-1',
    sessionId: 'session-1',
    date: '2026-01-10',
    loadType: 'total',
    bodyWeightKg: null,
    ...overrides,
  }
}

describe('findPRs', () => {
  it('deriva PR de peso, e1RM, volumen de serie y repeticiones por peso registrado', () => {
    const results = findPRs([
      input({ set: set({ id: 'a', weight: 100, reps: 5, rir: 1 }), date: '2026-01-01' }),
      input({ set: set({ id: 'b', weight: 100, reps: 8, rir: 0 }), date: '2026-02-01' }),
      input({ set: set({ id: 'c', weight: 110, reps: 4, rir: 2 }), date: '2026-03-01' }),
    ])

    expect(results.map((result) => [result.kind, result.value, result.weight, result.reps])).toEqual([
      ['weight', 110, 110, 4],
      ['e1rm', 110 * (1 + 6 / 30), 110, 4],
      ['setVolume', 800, 100, 8],
      ['maxRepsAtWeight', 8, 100, 8],
      ['maxRepsAtWeight', 4, 110, 4],
    ])
  })

  it('usa el modo clásico cuando se pide', () => {
    const results = findPRs(
      [input({ set: set({ weight: 100, reps: 5, rir: 3 }) })],
      'classic',
    )
    const e1rmPR = results.find((result) => result.kind === 'e1rm')

    expect(e1rmPR?.value).toBeCloseTo(100 * (1 + 5 / 30), 10)
  })

  it('agrupa repeticiones por peso registrado, no por carga efectiva', () => {
    const results = findPRs([
      input({
        set: set({ weight: -20, reps: 6 }),
        loadType: 'peso_corporal_mas_lastre',
        bodyWeightKg: 80,
      }),
      input({
        set: set({ weight: -20, reps: 9 }),
        loadType: 'peso_corporal_mas_lastre',
        bodyWeightKg: 90,
      }),
    ])
    const repsPR = results.filter((result) => result.kind === 'maxRepsAtWeight')

    expect(repsPR).toHaveLength(1)
    expect(repsPR[0]?.weight).toBe(-20)
    expect(repsPR[0]?.value).toBe(9)
  })

  it('omite PR de e1RM con carga efectiva <= 0', () => {
    const results = findPRs([
      input({
        set: set({ weight: -60, reps: 12 }),
        loadType: 'peso_corporal_mas_lastre',
        bodyWeightKg: 50,
      }),
    ])

    expect(results.some((result) => result.kind === 'e1rm')).toBe(false)
    expect(results.some((result) => result.kind === 'setVolume')).toBe(false)
    expect(results.some((result) => result.kind === 'maxRepsAtWeight')).toBe(true)
  })

  it('excluye calentamientos y series no completadas', () => {
    expect(
      findPRs([
        input({ set: set({ setType: 'warmup', weight: 200 }) }),
        input({ set: set({ completed: false, weight: 200 }) }),
      ]),
    ).toEqual([])
  })

  it('separa PRs por ejercicio', () => {
    const results = findPRs([
      input({ exerciseId: 'ex-1', set: set({ weight: 100 }) }),
      input({ exerciseId: 'ex-2', set: set({ weight: 60 }) }),
    ])

    expect(new Set(results.map((result) => result.exerciseId))).toEqual(new Set(['ex-1', 'ex-2']))
  })
})

describe('detectNewPRs', () => {
  const previous = [
    input({ set: set({ id: 'old', weight: 100, reps: 5, rir: 1 }), date: '2026-01-01' }),
  ]

  it('detecta récords que superan el histórico', () => {
    const current = [
      input({ set: set({ id: 'new', weight: 110, reps: 5, rir: 1 }), date: '2026-02-01' }),
    ]
    const results = detectNewPRs(current, previous)

    expect(results.map((result) => result.kind)).toContain('weight')
    expect(results.every((result) => result.setLogId === 'new')).toBe(true)
  })

  it('no reporta empates', () => {
    expect(
      detectNewPRs(
        [input({ set: set({ id: 'same', weight: 100, reps: 5, rir: 1 }), date: '2026-02-01' })],
        previous,
      ),
    ).toEqual([])
  })

  it('reporta un peso nuevo como PR de repeticiones', () => {
    const results = detectNewPRs(
      [
        input({
          set: set({ id: 'new-weight', weight: 120, reps: 3 }),
          date: '2026-02-01',
        }),
      ],
      previous,
    )

    expect(results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'maxRepsAtWeight', weight: 120, value: 3 }),
      ]),
    )
  })
})
