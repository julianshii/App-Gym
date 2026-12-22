import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SetRow from '@/components/session/SetRow.vue'
import { emptySetLog } from '../data/factories'

describe('SetRow', () => {
  it('shows load label and quick RIR controls', async () => {
    const wrapper = mount(SetRow, {
      props: {
        set: emptySetLog({ id: 's1', setType: 'working', setNumber: 1 }),
        loadType: 'por_mancuerna',
        increment: 2.5,
        targetText: 'Descanso 90 s',
      },
    })
    expect(wrapper.text()).toContain('Por mancuerna')
    expect(wrapper.find('button[aria-label="RIR 0"]').text()).toBe('0')
    expect(wrapper.find('button[aria-label="RIR 5"]').text()).toBe('5')
    expect(wrapper.find('button[aria-label="Sin RIR"]').text()).toBe('—')
    await wrapper.find('button[aria-label="RIR 2"]').trigger('click')
    expect(wrapper.emitted('patch')?.[0]).toEqual([{ rir: 2 }])
  })

  it('accepts negative decimal load "-12,5" and toggles assisted sign', async () => {
    const wrapper = mount(SetRow, {
      props: {
        set: emptySetLog({ id: 's1', setType: 'working', setNumber: 1, weight: null }),
        loadType: 'peso_corporal_mas_lastre',
        increment: 2.5,
      },
    })
    const weight = wrapper.find('input[aria-label="Peso corporal + lastre"]')
    expect(weight.attributes('inputmode')).toBe('decimal')
    await weight.setValue('-12,5')
    expect(wrapper.emitted('patch')?.[0]).toEqual([{ weight: -12.5 }])

    const asistido = wrapper.findAll('button').find((button) => button.text() === 'Asistido (−)')!
    await asistido.trigger('click')
    expect(asistido.attributes('aria-pressed')).toBe('true')
    await wrapper.setProps({ set: emptySetLog({ id: 's1', setType: 'working', setNumber: 1, weight: -12.5 }) })
    const lastre = wrapper.findAll('button').find((button) => button.text() === 'Lastre (+)')!
    await lastre.trigger('click')
    expect(wrapper.emitted('patch')?.at(-1)).toEqual([{ weight: 12.5 }])
  })

  it('uses numeric keyboard and >=48px targets, and toggles Hecha', async () => {
    const wrapper = mount(SetRow, {
      props: {
        set: emptySetLog({ id: 's1', setType: 'working', setNumber: 1 }),
        loadType: 'total',
        increment: 2.5,
      },
    })
    expect(wrapper.find('input[aria-label="Repeticiones"]').attributes('inputmode')).toBe('numeric')
    for (const button of wrapper.findAll('button')) {
      expect(button.classes()).toContain('min-h-12')
    }
    for (const input of wrapper.findAll('input')) {
      expect(input.classes()).toContain('min-h-12')
    }
    const done = wrapper.findAll('button').find((button) => button.text().includes('Hecha'))!
    await done.trigger('click')
    expect(wrapper.emitted('patch')?.[0]).toEqual([{ completed: true }])
    await wrapper.setProps({ set: emptySetLog({ id: 's1', setType: 'working', setNumber: 1, completed: true }) })
    await wrapper.findAll('button').find((button) => button.text().includes('Hecha'))!.trigger('click')
    expect(wrapper.emitted('patch')?.at(-1)).toEqual([{ completed: false }])
  })
})
