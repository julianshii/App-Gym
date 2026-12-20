import { describe, expect, it } from 'vitest'
import { compareSets, type CompareContext } from './compare'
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

const total: CompareContext = { loadType: 'total', bodyWeightKg: null }

describe('compareSets', () => {
  it('usa e1RM ajustado si ambas tienen RIR', () => {
    const current = set({ rir: 2 })
    const previous = set({ rir: 1 })

    expect(compareSets(current, previous, total)).toBe('better')
    expect(compareSets(previous, current, total)).toBe('worse')
    expect(compareSets(current, current, total)).toBe('same')
  })

  it('usa e1RM clásico si alguna no tiene RIR', () => {
    const current = set({ rir: null })
    const previous = set({ rir: 3 })

    expect(compareSets(current, previous, total)).toBe('same')
  })

  it('aplica tolerancia del 0,5 %', () => {
    expect(compareSets(set({ weight: 100.4 }), set({ weight: 100 }), total)).toBe('same')
    expect(compareSets(set({ weight: 100.6 }), set({ weight: 100 }), total)).toBe('better')
    expect(compareSets(set({ weight: 99.4 }), set({ weight: 100 }), total)).toBe('worse')
  })

  it.each([
    [set({ reps: null }), set()],
    [set(), set({ reps: 0 })],
    [set({ weight: null }), set()],
    [set(), set({ weight: null })],
    [set({ weight: 0 }), set({ weight: 50 })],
  ])('devuelve neutral si faltan datos', (current, previous) => {
    expect(compareSets(current, previous, total)).toBe('neutral')
  })

  it('usa e1RM con carga efectiva cuando hay peso corporal', () => {
    const context: CompareContext = { loadType: 'peso_corporal_mas_lastre', bodyWeightKg: 80 }
    const current = set({ weight: -20, reps: 5, rir: 1 })
    const previous = set({ weight: -25, reps: 5, rir: 1 })

    expect(compareSets(current, previous, context)).toBe('better')
    expect(compareSets(previous, current, context)).toBe('worse')
  })

  it('no aplica Epley sin peso corporal: compara asistencia y repeticiones', () => {
    const context: CompareContext = { loadType: 'peso_corporal_mas_lastre', bodyWeightKg: null }
    const lessAssistance = set({ weight: -15, reps: 8 })
    const moreAssistance = set({ weight: -20, reps: 8 })

    expect(compareSets(lessAssistance, moreAssistance, context)).toBe('better')
    expect(compareSets(moreAssistance, lessAssistance, context)).toBe('worse')
    expect(compareSets(lessAssistance, lessAssistance, context)).toBe('same')
  })

  it('devuelve neutral si asistencia y repeticiones van en direcciones opuestas', () => {
    const context: CompareContext = { loadType: 'peso_corporal_mas_lastre', bodyWeightKg: null }

    expect(
      compareSets(
        set({ weight: -15, reps: 6 }),
        set({ weight: -20, reps: 8 }),
        context,
      ),
    ).toBe('neutral')
    expect(
      compareSets(
        set({ weight: -20, reps: 8 }),
        set({ weight: -15, reps: 6 }),
        context,
      ),
    ).toBe('neutral')
  })

  it('compara directamente si la carga efectiva no es positiva', () => {
    const context: CompareContext = { loadType: 'peso_corporal_mas_lastre', bodyWeightKg: 10 }

    expect(
      compareSets(set({ weight: -20, reps: 8 }), set({ weight: -25, reps: 8 }), context),
    ).toBe('better')
  })

  it('mejora solo repeticiones con igual asistencia', () => {
    const context: CompareContext = { loadType: 'peso_corporal_mas_lastre', bodyWeightKg: null }

    expect(compareSets(set({ weight: -20, reps: 9 }), set({ weight: -20, reps: 8 }), context)).toBe(
      'better',
    )
  })
})
