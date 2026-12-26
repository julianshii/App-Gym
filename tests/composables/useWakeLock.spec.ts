import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useWakeLock } from '@/composables/useWakeLock'
import type { PlatformAdapter } from '@/services/platform'

function makePlatform(keepAwakeImpl: PlatformAdapter['keepAwake'], wakeLock = true): PlatformAdapter {
  return {
    capabilities: { vibration: false, wakeLock, backgroundAlerts: false, share: false, persistStorage: false },
    pwa: {
      getSnapshot: () => ({ needRefresh: false, offlineReady: false, canInstall: false, isStandalone: false, online: true, appVersion: '0.0.0' }),
      subscribe: () => () => undefined,
      start: () => undefined,
      install: async () => 'unavailable',
      checkForUpdate: async () => false,
      applyUpdate: async () => undefined,
      dismissNeedRefresh: () => undefined,
      dismissOfflineReady: () => undefined,
    },
    vibrate: () => false,
    keepAwake: keepAwakeImpl,
    scheduleRestNotification: async () => false,
    cancelRestNotification: async () => undefined,
    saveOrShareFile: async () => 'downloaded',
    isStoragePersisted: async () => false,
    requestPersistentStorage: async () => false,
  }
}

describe('useWakeLock', () => {
  beforeEach(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('acquires on toggle, re-acquires on visibilitychange, and releases on disable', async () => {
    const release = vi.fn(async () => undefined)
    const keepAwake = vi.fn(async () => release)
    const wakeLock = useWakeLock({ platform: makePlatform(keepAwake) })

    await wakeLock.toggle()
    expect(wakeLock.enabled.value).toBe(true)
    expect(wakeLock.active.value).toBe(true)
    expect(keepAwake).toHaveBeenCalledTimes(1)

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(wakeLock.active.value).toBe(false)

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => {
      expect(keepAwake).toHaveBeenCalledTimes(2)
      expect(wakeLock.active.value).toBe(true)
    })

    await wakeLock.disable()
    expect(wakeLock.enabled.value).toBe(false)
    expect(wakeLock.active.value).toBe(false)
    expect(release).toHaveBeenCalled()
    wakeLock.dispose()
  })

  it('handles keepAwake rejection gracefully without crashing', async () => {
    const wakeLock = useWakeLock({
      platform: makePlatform(async () => {
        throw new Error('Permiso denegado')
      }),
    })
    await wakeLock.toggle()
    expect(wakeLock.active.value).toBe(false)
    expect(wakeLock.error.value).toBe('Permiso denegado')
    wakeLock.dispose()
  })

  it('releases late sentinel if disabled while keepAwake is pending', async () => {
    const release = vi.fn(async () => undefined)
    let resolveKeepAwake!: (fn: () => Promise<void>) => void
    const pending = new Promise<() => Promise<void>>((resolve) => {
      resolveKeepAwake = resolve
    })
    const wakeLock = useWakeLock({ platform: makePlatform(() => pending) })

    const toggling = wakeLock.toggle()
    await wakeLock.disable()
    resolveKeepAwake(release)
    await toggling

    expect(release).toHaveBeenCalledTimes(1)
    expect(wakeLock.active.value).toBe(false)
    wakeLock.dispose()
  })

  it('marks active=false when sentinel triggers onRelease while tab is visible', async () => {
    let triggerRelease: (() => void) | undefined
    const wakeLock = useWakeLock({
      platform: makePlatform(async (options) => {
        triggerRelease = options?.onRelease
        return async () => undefined
      }),
    })
    await wakeLock.toggle()
    expect(wakeLock.active.value).toBe(true)
    triggerRelease?.()
    expect(wakeLock.active.value).toBe(false)
    wakeLock.dispose()
  })
})
