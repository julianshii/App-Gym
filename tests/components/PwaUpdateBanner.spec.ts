import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import PwaUpdateBanner from '@/components/ui/PwaUpdateBanner.vue'

const snapshot = ref({
  needRefresh: true,
  offlineReady: false,
  canInstall: false,
  isStandalone: false,
  online: true,
  appVersion: '0.1.0',
})

const applyUpdate = vi.fn(async () => undefined)
const dismissNeedRefresh = vi.fn()
const dismissOfflineReady = vi.fn()
const flushActiveSession = vi.fn(async () => undefined)

vi.mock('@/services/platform', () => ({
  platform: {
    pwa: {
      getSnapshot: () => snapshot.value,
      subscribe: () => () => undefined,
      start: () => undefined,
      install: vi.fn(async () => 'unavailable'),
      checkForUpdate: vi.fn(async () => false),
      applyUpdate: () => applyUpdate(),
      dismissNeedRefresh: () => dismissNeedRefresh(),
      dismissOfflineReady: () => dismissOfflineReady(),
    },
  },
}))

vi.mock('@/composables/usePwa', () => ({
  usePwa: () => ({
    snapshot,
    install: vi.fn(),
    checkForUpdate: vi.fn(),
    applyUpdate: () => applyUpdate(),
    dismissNeedRefresh: () => dismissNeedRefresh(),
    dismissOfflineReady: () => dismissOfflineReady(),
  }),
}))

vi.mock('@/stores/sessionStore', () => ({
  flushActiveSession: () => flushActiveSession(),
}))

describe('PwaUpdateBanner', () => {
  beforeEach(() => {
    snapshot.value = {
      needRefresh: true,
      offlineReady: false,
      canInstall: false,
      isStandalone: false,
      online: true,
      appVersion: '0.1.0',
    }
    applyUpdate.mockReset()
    dismissNeedRefresh.mockReset()
    dismissOfflineReady.mockReset()
    flushActiveSession.mockReset()
    flushActiveSession.mockResolvedValue(undefined)
    applyUpdate.mockResolvedValue(undefined)
  })

  it('flushes active session before applying the update', async () => {
    const wrapper = mount(PwaUpdateBanner)
    const button = wrapper.findAll('button').find((item) => item.text().includes('Actualizar'))
    await button?.trigger('click')
    await Promise.resolve()
    await Promise.resolve()

    expect(flushActiveSession).toHaveBeenCalledTimes(1)
    expect(applyUpdate).toHaveBeenCalledTimes(1)
    expect(flushActiveSession.mock.invocationCallOrder[0]).toBeLessThan(applyUpdate.mock.invocationCallOrder[0] ?? 0)
  })

  it('shows an error and does not reload when flush fails', async () => {
    flushActiveSession.mockRejectedValueOnce(new Error('db locked'))

    const wrapper = mount(PwaUpdateBanner)
    const button = wrapper.findAll('button').find((item) => item.text().includes('Actualizar'))
    await button?.trigger('click')
    await Promise.resolve()
    await Promise.resolve()

    expect(flushActiveSession).toHaveBeenCalledTimes(1)
    expect(applyUpdate).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('No se pudo guardar la sesión')
  })
})
