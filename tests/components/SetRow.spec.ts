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

  it('renders reference text (PC and negative kg), accessible badge, loadType warning, and Copiar state', async () => {
    const wrapper = mount(SetRow, {
      props: {
        set: emptySetLog({ id: 's1', setType: 'working', setNumber: 1 }),
        loadType: 'peso_corporal_mas_lastre',
        increment: 2.5,
        view: {
          reference: emptySetLog({ id: 'p1', weight: null, reps: 10, rir: null, completed: true }),
          referenceText: 'PC × 10 @ RIR —',
          comparison: 'better',
          relativeDate: 'ayer',
          exactDate: '9 ene 2026',
          loadTypeChanged: false,
          canAutocomplete: true,
        },
      },
    })

    expect(wrapper.text()).toContain('Anterior: PC × 10 @ RIR —')
    expect(wrapper.find('[aria-label="Comparación: Mejoró"]').text()).toContain('↑')
    expect(wrapper.find('[aria-label="Comparación: Mejoró"]').text()).toContain('Mejoró')
    const copyButton = wrapper.find('button[aria-label="Copiar serie anterior"]')
    expect(copyButton.classes()).toContain('min-h-12')
    expect(copyButton.attributes('disabled')).toBeUndefined()
    await copyButton.trigger('click')
    expect(wrapper.emitted('autocomplete')).toHaveLength(1)

    await wrapper.setProps({
      view: {
        reference: emptySetLog({ id: 'p2', weight: -15, reps: 8, rir: null, completed: true }),
        referenceText: '-15 kg × 8 @ RIR — · Carga total',
        comparison: 'neutral',
        relativeDate: 'hace 6 días',
        exactDate: '4 ene 2026',
        loadTypeChanged: true,
        canAutocomplete: false,
      },
    })

    expect(wrapper.text()).toContain('Anterior: -15 kg × 8 @ RIR —')
    expect(wrapper.text()).toContain('Otro tipo de carga')
    expect(wrapper.find('[aria-label="Comparación: Sin comparar"]').text()).toContain('–')
    expect(wrapper.find('button[aria-label="Copiar serie anterior"]').attributes('disabled')).toBeDefined()
    expect(wrapper.html()).toContain('flex-wrap')
    expect(wrapper.html()).toContain('min-w-0')
  })
})
