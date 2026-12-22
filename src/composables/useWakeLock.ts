import { computed, getCurrentInstance, onUnmounted, ref } from 'vue'
import { platform as defaultPlatform, type PlatformAdapter } from '@/services/platform'

export interface UseWakeLockOptions {
  platform?: PlatformAdapter
}

export function useWakeLock(options: UseWakeLockOptions = {}) {
  const adapter = options.platform ?? defaultPlatform
  const supported = computed(() => adapter.capabilities.wakeLock)
  const enabled = ref(false)
  const active = ref(false)
  const error = ref<string | null>(null)

  let releaseSentinel: (() => Promise<void>) | null = null
  let requestToken = 0
  let disposed = false

  async function releaseCurrent(): Promise<void> {
    const release = releaseSentinel
    releaseSentinel = null
    active.value = false
    if (!release) return
    try {
      await release()
    } catch {
      return
    }
  }

  async function acquire(): Promise<void> {
    if (disposed || !enabled.value) return
    const token = ++requestToken
    error.value = null
    try {
      const release = await adapter.keepAwake({
        onRelease: () => {
          if (disposed || token !== requestToken) return
          releaseSentinel = null
          active.value = false
        },
      })
      if (disposed || !enabled.value || token !== requestToken) {
        await release().catch(() => undefined)
        return
      }
      await releaseCurrent()
      releaseSentinel = release
      active.value = true
    } catch (err) {
      if (token !== requestToken) return
      active.value = false
      releaseSentinel = null
      error.value =
        err instanceof Error ? err.message : 'No se pudo mantener la pantalla encendida.'
    }
  }

  async function toggle(): Promise<void> {
    if (enabled.value) {
      await disable()
      return
    }
    enabled.value = true
    await acquire()
  }

  async function disable(): Promise<void> {
    enabled.value = false
    requestToken += 1
    error.value = null
    await releaseCurrent()
  }

  function handleVisibilityChange(): void {
    if (disposed) return
    if (document.visibilityState === 'visible' && enabled.value && !active.value) {
      acquire().catch(() => undefined)
    } else if (document.visibilityState === 'hidden' && active.value) {
      active.value = false
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }

  function dispose(): void {
    disposed = true
    enabled.value = false
    requestToken += 1
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
    releaseCurrent().catch(() => undefined)
  }

  if (getCurrentInstance()) {
    onUnmounted(dispose)
  }

  return {
    supported,
    enabled,
    active,
    error,
    toggle,
    disable,
    acquire,
    dispose,
  }
}
