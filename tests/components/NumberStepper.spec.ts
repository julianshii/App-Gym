import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import NumberStepper from '@/components/ui/NumberStepper.vue'

describe('NumberStepper (integer)', () => {
  it('uses integer step and numeric inputmode', async () => {
    const wrapper = mount(NumberStepper, {
      props: { modelValue: 2, label: 'Ladrillos', step: 1, min: 0, integer: true, inputmode: 'numeric' },
    })
    const input = wrapper.find('input')
    expect(input.attributes('inputmode')).toBe('numeric')
    await wrapper.find('button[aria-label="Aumentar Ladrillos"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([3])
    await wrapper.find('button[aria-label="Disminuir Ladrillos"]').trigger('click')
    // draft avanzó a 3 tras el aumento, entonces baja a 2
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([2])
  })

  it('does not parse "7,5" or "7.5" as 75 and does not mutate value', async () => {
    const wrapper = mount(NumberStepper, {
      props: { modelValue: 7, label: 'Ladrillos', step: 1, min: 0, integer: true, inputmode: 'numeric' },
    })
    const input = wrapper.find('input')
    await input.setValue('7,5')
    // no emit on invalid integer input
    expect(wrapper.emitted('update:modelValue')).toBeFalsy()
    await input.trigger('blur')
    expect(wrapper.emitted('update:modelValue')).toBeFalsy()
    expect((input.element as HTMLInputElement).value).toBe('7')

    await input.setValue('7.5')
    expect(wrapper.emitted('update:modelValue')).toBeFalsy()
    await input.trigger('blur')
    expect((input.element as HTMLInputElement).value).toBe('7')
  })
})
