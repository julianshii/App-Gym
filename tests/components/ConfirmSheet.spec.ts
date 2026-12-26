import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'

const globalConfig = {
  stubs: {
    teleport: true,
    transition: false,
  },
}

describe('ConfirmSheet', () => {
  it('blocks confirmation until the checkbox is acknowledged and resets on close', async () => {
    const wrapper = mount(ConfirmSheet, {
      props: {
        open: true,
        message: 'Se van a reemplazar los datos.',
        requireCheckbox: 'Entiendo el impacto',
      },
      global: globalConfig,
    })

    const confirm = () => wrapper.findAll('button').find((button) => button.text() === 'Confirmar')
    await confirm()?.trigger('click')
    expect(wrapper.emitted('confirm')).toBeUndefined()

    const checkbox = wrapper.find('input[type="checkbox"]')
    await checkbox.setValue(true)
    await confirm()?.trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false])

    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    const checkboxAgain = wrapper.find('input[type="checkbox"]')
    expect((checkboxAgain.element as HTMLInputElement).checked).toBe(false)
    await confirm()?.trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })
})
