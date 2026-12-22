import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BodyWeightForm from '@/components/weight/BodyWeightForm.vue'
import { bodyWeightLog } from '../data/factories'

const TODAY = '2026-03-31'

describe('BodyWeightForm', () => {
  it('inicia vacío cuando no hay registros previos y usa botón Guardar', () => {
    const wrapper = mount(BodyWeightForm, {
      props: {
        date: TODAY,
        logs: [],
        today: TODAY,
      },
    })

    const weightInput = wrapper.find<HTMLInputElement>('input[inputmode="decimal"]')
    expect(weightInput.element.value).toBe('')
    expect(wrapper.find('button[type="submit"]').text()).toBe('Guardar')
  })

  it('precarga el último peso si la fecha elegida no tiene registro', () => {
    const wrapper = mount(BodyWeightForm, {
      props: {
        date: TODAY,
        logs: [bodyWeightLog({ id: 'b1', date: '2026-03-29', weightKg: 82.4, note: 'Nota vieja' })],
        today: TODAY,
      },
    })

    const weightInput = wrapper.find<HTMLInputElement>('input[inputmode="decimal"]')
    const noteInput = wrapper.find<HTMLInputElement>('input[type="text"]:not([inputmode="decimal"])')
    expect(weightInput.element.value).toBe('82,4')
    expect(noteInput.element.value).toBe('')
    expect(wrapper.find('button[type="submit"]').text()).toBe('Guardar')
  })

  it('precarga peso y nota con botón Actualizar en fecha existente, y limpia la nota al cambiar a una fecha sin registro', async () => {
    const logs = [bodyWeightLog({ id: 'b1', date: '2026-03-29', weightKg: 81.5, note: 'En ayunas' })]
    const wrapper = mount(BodyWeightForm, {
      props: {
        date: '2026-03-29',
        logs,
        today: TODAY,
      },
    })

    const weightInput = wrapper.find<HTMLInputElement>('input[inputmode="decimal"]')
    const noteInput = wrapper.find<HTMLInputElement>('input[type="text"]:not([inputmode="decimal"])')
    expect(weightInput.element.value).toBe('81,5')
    expect(noteInput.element.value).toBe('En ayunas')
    expect(wrapper.find('button[type="submit"]').text()).toBe('Actualizar')

    await wrapper.setProps({ date: '2026-03-30' })
    expect(noteInput.element.value).toBe('')
    expect(wrapper.find('button[type="submit"]').text()).toBe('Guardar')
  })

  it('acepta coma decimal y emite submit con el valor parseado y nota', async () => {
    const wrapper = mount(BodyWeightForm, {
      props: {
        date: TODAY,
        logs: [],
        today: TODAY,
      },
    })

    const weightInput = wrapper.find<HTMLInputElement>('input[inputmode="decimal"]')
    const noteInput = wrapper.find<HTMLInputElement>('input[type="text"]:not([inputmode="decimal"])')
    await weightInput.setValue('82,5')
    await weightInput.trigger('blur')
    await noteInput.setValue('  Post entreno  ')
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('submit')).toEqual([
      [{ date: TODAY, weightKg: 82.5, note: 'Post entreno' }],
    ])
  })

  it('no clampea en silencio 15 ni 600 kg al hacer blur y muestra error inline 20–500 kg', async () => {
    const wrapper = mount(BodyWeightForm, {
      props: {
        date: TODAY,
        logs: [],
        today: TODAY,
      },
    })

    const weightInput = wrapper.find<HTMLInputElement>('input[inputmode="decimal"]')

    await weightInput.setValue('15')
    await weightInput.trigger('blur')
    expect(weightInput.element.value).toBe('15')
    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.find('[role="alert"]').text()).toContain('20 y 500')

    await weightInput.setValue('600')
    await weightInput.trigger('blur')
    expect(weightInput.element.value).toBe('600')
    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.find('[role="alert"]').text()).toContain('20 y 500')
  })

  it('bloquea fechas futuras con validación inline', async () => {
    const wrapper = mount(BodyWeightForm, {
      props: {
        date: '2026-04-01',
        logs: [bodyWeightLog({ id: 'b1', date: TODAY, weightKg: 80 })],
        today: TODAY,
      },
    })

    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.find('[role="alert"]').text()).toMatch(/futura/i)
  })

  it('emite note vacía explícita cuando el usuario borra la nota de un registro existente', async () => {
    const logs = [bodyWeightLog({ id: 'b1', date: '2026-03-29', weightKg: 81.5, note: 'En ayunas' })]
    const wrapper = mount(BodyWeightForm, {
      props: {
        date: '2026-03-29',
        logs,
        today: TODAY,
      },
    })

    const noteInput = wrapper.find<HTMLInputElement>('input[type="text"]:not([inputmode="decimal"])')
    await noteInput.setValue('')
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('submit')).toEqual([
      [{ date: '2026-03-29', weightKg: 81.5, note: '' }],
    ])
  })
})
