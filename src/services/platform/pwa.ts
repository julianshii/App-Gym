import type { RegisterSWOptions } from 'vite-plugin-pwa/types'

export interface PwaSnapshot {
  needRefresh: boolean
  offlineReady: boolean
  canInstall: boolean
  isStandalone: boolean
  online: boolean
  appVersion: string
}

export interface BeforeInstallPromptEventLike {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

type PwaListener = (snapshot: PwaSnapshot) => void

interface PwaPlatformOptions {
  registerSW?: (options?: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void>
}

function getStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const byDisplayMode =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { standalone?: boolean }) : undefined
  return byDisplayMode || nav?.standalone === true
}

function getOnline(): boolean {
  if (typeof navigator === 'undefined') return true
  return navigator.onLine !== false
}

export class PwaPlatform {
  private readonly listeners = new Set<PwaListener>()
  private snapshot: PwaSnapshot = {
    needRefresh: false,
    offlineReady: false,
    canInstall: false,
    isStandalone: getStandalone(),
    online: getOnline(),
    appVersion: __APP_VERSION__,
  }

  private deferredPrompt: BeforeInstallPromptEventLike | null = null
  private updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null
  private registration: ServiceWorkerRegistration | undefined
  private started = false

  private readonly options: PwaPlatformOptions

  constructor(options: PwaPlatformOptions = {}) {
    this.options = options
  }

  getSnapshot(): PwaSnapshot {
    return this.snapshot
  }

  subscribe(listener: PwaListener): () => void {
    this.listeners.add(listener)
    listener(this.snapshot)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private setSnapshot(patch: Partial<PwaSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const listener of this.listeners) listener(this.snapshot)
  }

  start(): void {
    if (this.started || typeof window === 'undefined') return
    this.started = true

    window.addEventListener('beforeinstallprompt', (event: Event) => {
      const promptEvent = event as Event & BeforeInstallPromptEventLike
      if (typeof promptEvent.prompt !== 'function') return
      event.preventDefault()
      this.deferredPrompt = promptEvent
      this.setSnapshot({ canInstall: true })
    })

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null
      this.setSnapshot({ canInstall: false, isStandalone: true })
    })

    window.addEventListener('online', () => this.setSnapshot({ online: true }))
    window.addEventListener('offline', () => this.setSnapshot({ online: false }))

    if (typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(display-mode: standalone)')
      const onChange = () => this.setSnapshot({ isStandalone: getStandalone() })
      if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange)
      else if (typeof media.addListener === 'function') media.addListener(onChange)
    }

    void this.registerServiceWorker()
  }

  private async registerServiceWorker(): Promise<void> {
    try {
      const registerSW =
        this.options.registerSW ??
        (await import('virtual:pwa-register')).registerSW
      this.updateSW = registerSW({
        immediate: true,
        onNeedRefresh: () => this.setSnapshot({ needRefresh: true }),
        onOfflineReady: () => this.setSnapshot({ offlineReady: true }),
        onRegisteredSW: (_swScriptUrl, registration) => {
          this.registration = registration
        },
        onRegisterError: () => undefined,
      })
    } catch {
      // PWA unavailable (unsupported browser or failed registration) — app keeps working.
    }
  }

  async install(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    const promptEvent = this.deferredPrompt
    if (!promptEvent) return 'unavailable'
    this.deferredPrompt = null
    this.setSnapshot({ canInstall: false })
    await promptEvent.prompt()
    try {
      const choice = await promptEvent.userChoice
      if (choice.outcome === 'accepted') {
        this.setSnapshot({ isStandalone: getStandalone() })
      }
      return choice.outcome
    } catch {
      return 'dismissed'
    }
  }

  async checkForUpdate(): Promise<boolean> {
    try {
      if (!this.registration || typeof this.registration.update !== 'function') return false
      await this.registration.update()
      return true
    } catch {
      return false
    }
  }

  async applyUpdate(): Promise<void> {
    if (!this.updateSW) return
    await this.updateSW(true)
  }

  dismissNeedRefresh(): void {
    this.setSnapshot({ needRefresh: false })
  }

  dismissOfflineReady(): void {
    this.setSnapshot({ offlineReady: false })
  }
}
