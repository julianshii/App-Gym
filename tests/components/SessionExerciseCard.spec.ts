import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SessionExerciseCard from '@/components/session/SessionExerciseCard.vue'
import { emptySetLog, sessionExercise, setLog } from '../data/factories'

function makeExerciseDraft(loadTypeSnapshot: 'total' | 'peso_corporal_mas_lastre' = 'total') {
  return {
    ...sessionExercise({ id: 'se-1', exerciseId: 'ex-1', loadTypeSnapshot }),
    sets: [emptySetLog({ id: 's1', sessionExerciseId: 'se-1', setType: 'working', setNumber: 1 })],
  }
}

describe('SessionExerciseCard', () => {
  it('shows "Sin referencia" and disables "Copiar todas las anteriores" without matches', () => {
    const wrapper = mount(SessionExerciseCard, {
      props: {
        exercise: makeExerciseDraft(),
        canMoveUp: false,
        canMoveDown: false,
        reference: null,
        sessionDate: '2026-01-10',
        setViews: {},
      },
    })

    expect(wrapper.text()).toContain('Sin referencia')
    const copyAll = wrapper.findAll('button').find((button) => button.text().includes('Copiar todas las anteriores'))!
    expect(copyAll.classes()).toContain('min-h-12')
    expect(copyAll.attributes('disabled')).toBeDefined()
    expect(wrapper.html()).toContain('flex-wrap')
    expect(wrapper.html()).toContain('min-w-0')
  })

  it('shows last time date, enables copy-all when editable match exists, and emits events', async () => {
    const wrapper = mount(SessionExerciseCard, {
      props: {
        exercise: makeExerciseDraft(),
        canMoveUp: true,
        canMoveDown: false,
        reference: {
          sessionId: 'prev-1',
          date: '2026-01-04',
          dayNameSnapshot: 'Pecho',
          loadTypeSnapshot: 'total',
          sets: [setLog({ id: 'p1', weight: 80, reps: 10, rir: 2 })],
        },
        sessionDate: '2026-01-10',
        setViews: {
          s1: {
            reference: setLog({ id: 'p1', weight: 80, reps: 10, rir: 2 }),
            referenceText: '80 kg × 10 @ RIR 2',
            comparison: 'neutral',
            relativeDate: 'hace 6 días',
            exactDate: '4 ene 2026',
            loadTypeChanged: false,
            canAutocomplete: true,
          },
        },
      },
    })

    expect(wrapper.text()).toContain('Última vez: hace 6 días (4 ene 2026)')
    const copyAll = wrapper.findAll('button').find((button) => button.text().includes('Copiar todas las anteriores'))!
    expect(copyAll.attributes('disabled')).toBeUndefined()
    await copyAll.trigger('click')
    expect(wrapper.emitted('autocomplete-exercise')).toHaveLength(1)

    await wrapper.find('button[aria-label="Copiar serie anterior"]').trigger('click')
    expect(wrapper.emitted('autocomplete-set')).toEqual([['s1']])
  })

  it('warns on loadTypeSnapshot mismatch and keeps copy-all disabled', () => {
    const wrapper = mount(SessionExerciseCard, {
      props: {
        exercise: makeExerciseDraft('total'),
        canMoveUp: false,
        canMoveDown: false,
        reference: {
          sessionId: 'prev-1',
          date: '2026-01-04',
          dayNameSnapshot: 'Pecho',
          loadTypeSnapshot: 'por_mancuerna',
          sets: [setLog({ id: 'p1', weight: 20, reps: 10, rir: 2 })],
        },
        sessionDate: '2026-01-10',
        setViews: {
          s1: {
            reference: setLog({ id: 'p1', weight: 20, reps: 10, rir: 2 }),
            referenceText: '20 kg × 10 @ RIR 2 · Por mancuerna',
            comparison: 'neutral',
            relativeDate: 'hace 6 días',
            exactDate: '4 ene 2026',
            loadTypeChanged: true,
            canAutocomplete: false,
          },
        },
      },
    })

    expect(wrapper.text()).toContain('Otro tipo de carga')
    const copyAll = wrapper.findAll('button').find((button) => button.text().includes('Copiar todas las anteriores'))!
    expect(copyAll.attributes('disabled')).toBeDefined()
  })
})
