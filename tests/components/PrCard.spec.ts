import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PrCard from '@/components/stats/PrCard.vue'
import type { ExercisePrSummary } from '@/services/statsService'
import type { PRResult } from '@/domain/prs'

function pr(overrides: Partial<PRResult>): PRResult {
  return {
    exerciseId: 'ex-1',
    sessionId: 's-1',
    date: '2026-06-01',
    setLogId: 'set-1',
    kind: 'weight',
    value: 100,
    weight: 100,
    reps: 5,
    ...overrides,
  }
}

function summary(maxRepsCount = 9): ExercisePrSummary {
  return {
    weight: pr({ kind: 'weight', value: 100, weight: 100 }),
    e1rm: pr({ kind: 'e1rm', value: 123.33, weight: 100 }),
    setVolume: pr({ kind: 'setVolume', value: 500, weight: 100 }),
    maxRepsAtWeight: Array.from({ length: maxRepsCount }, (_, index) =>
      pr({
        kind: 'maxRepsAtWeight',
        setLogId: `set-${index}`,
        weight: 100 - index * 10,
        value: 10 - index,
      }),
    ),
    omittedMissingBw: false,
    omittedNonPositiveLoad: false,
  }
}

describe('PrCard', () => {
  it('shows compact load type label and e1RM mode label', async () => {
    const wrapper = mount(PrCard, {
      props: {
        prs: summary(),
        loadType: 'peso_corporal_mas_lastre',
        e1rmMode: 'rir',
      },
    })

    expect(wrapper.text()).toContain('Histórico · PC + lastre')
    expect(wrapper.text()).toContain('e1RM (Ajustado por RIR)')

    await wrapper.setProps({ e1rmMode: 'classic' })
    expect(wrapper.text()).toContain('e1RM (Clásico)')
  })

  it('collapses long maxRepsAtWeight list and expands on "Ver todos (N)"', async () => {
    const wrapper = mount(PrCard, {
      props: {
        prs: summary(9),
        loadType: 'total',
        e1rmMode: 'rir',
      },
    })

    expect(wrapper.findAll('li')).toHaveLength(3 + 8)
    const toggle = wrapper.find('button')
    expect(toggle.text()).toBe('Ver todos (9)')

    await toggle.trigger('click')
    expect(wrapper.findAll('li')).toHaveLength(3 + 9)
    expect(wrapper.find('button').text()).toBe('Ver menos')
  })

  it('renders omissions warnings for missing BW and non-positive load', () => {
    const wrapper = mount(PrCard, {
      props: {
        prs: { ...summary(0), omittedMissingBw: true, omittedNonPositiveLoad: true },
        loadType: 'peso_corporal_mas_lastre',
        e1rmMode: 'rir',
      },
    })

    expect(wrapper.text()).toContain('sin peso corporal registrado')
    expect(wrapper.text()).toContain('carga efectiva ≤ 0 kg')
  })
})
