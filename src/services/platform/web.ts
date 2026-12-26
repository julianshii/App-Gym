import { PwaPlatform } from './pwa'
import type { FileShareResult, KeepAwakeOptions, PlatformAdapter, PlatformCapabilities, PwaPlatformPort } from './types'

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
}

export class WebPlatform implements PlatformAdapter {
  readonly pwa: PwaPlatformPort = new PwaPlatform()
  private notificationTimer: ReturnType<typeof setTimeout> | null = null

  get capabilities(): PlatformCapabilities {
    const hasNavigator = typeof navigator !== 'undefined'
    return {
      vibration: hasNavigator && typeof navigator.vibrate === 'function',
      wakeLock:
        hasNavigator &&
        'wakeLock' in navigator &&
        typeof navigator.wakeLock?.request === 'function',
      backgroundAlerts: false,
      share: hasNavigator && typeof navigator.share === 'function',
      persistStorage:
        hasNavigator && typeof navigator.storage?.persist === 'function' && typeof navigator.storage.persisted === 'function',
    }
  }

  vibrate(pattern: number | number[]): boolean {
    if (!this.capabilities.vibration) return false
    try {
      return Boolean(navigator.vibrate(pattern))
    } catch {
      return false
    }
  }

  async keepAwake(options?: KeepAwakeOptions): Promise<() => Promise<void>> {
    if (!this.capabilities.wakeLock) {
      throw new Error('Wake Lock no disponible en este navegador.')
    }
    const sentinel = await navigator.wakeLock.request('screen')
    let released = false
    const handleRelease = () => {
      if (released) return
      released = true
      options?.onRelease?.()
    }
    if (typeof sentinel.addEventListener === 'function' && options?.onRelease) {
      sentinel.addEventListener('release', handleRelease)
    }
    return async () => {
      if (released) return
      released = true
      if (typeof sentinel.removeEventListener === 'function' && options?.onRelease) {
        sentinel.removeEventListener('release', handleRelease)
      }
      try {
        await sentinel.release()
      } catch {
        return
      }
    }
  }

  async scheduleRestNotification(endsAt: number, title: string, body: string): Promise<boolean> {
    await this.cancelRestNotification()
    if (typeof Notification === 'undefined') return false

    try {
      let permission = Notification.permission
      if (permission === 'default' && typeof Notification.requestPermission === 'function') {
        permission = await Notification.requestPermission()
      }
      if (permission !== 'granted') return false

      const delay = Math.max(0, endsAt - Date.now())
      this.notificationTimer = setTimeout(() => {
        this.notificationTimer = null
        try {
          new Notification(title, { body })
        } catch {
          return
        }
      }, delay)
      return true
    } catch {
      return false
    }
  }

  async cancelRestNotification(): Promise<void> {
    if (this.notificationTimer !== null) {
      clearTimeout(this.notificationTimer)
      this.notificationTimer = null
    }
  }

  async saveOrShareFile(file: File): Promise<FileShareResult> {
    if (this.capabilities.share) {
      const canShareFiles =
        typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] })
      if (canShareFiles) {
        try {
          await navigator.share({ files: [file], title: file.name })
          return 'shared'
        } catch (error) {
          if (isAbortError(error)) return 'cancelled'
          throw error
        }
      }
      if (file.type.startsWith('text/')) {
        try {
          const text = await file.text()
          await navigator.share({ title: file.name, text })
          return 'shared'
        } catch (error) {
          if (isAbortError(error)) return 'cancelled'
          throw error
        }
      }
    }

    if (typeof URL === 'undefined' || typeof document === 'undefined') return 'downloaded'
    const url = URL.createObjectURL(file)
    try {
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.name
      anchor.style.display = 'none'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      return 'downloaded'
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  async isStoragePersisted(): Promise<boolean> {
    try {
      if (typeof navigator === 'undefined' || !navigator.storage) return false
      if (typeof navigator.storage.persisted !== 'function') return false
      return (await navigator.storage.persisted()) === true
    } catch {
      return false
    }
  }

  async requestPersistentStorage(): Promise<boolean> {
    try {
      if (typeof navigator === 'undefined' || !navigator.storage) return false
      if (typeof navigator.storage.persist !== 'function') return false
      return (await navigator.storage.persist()) === true
    } catch {
      return false
    }
  }
}

export function createWebPlatform(): PlatformAdapter {
  return new WebPlatform()
}
