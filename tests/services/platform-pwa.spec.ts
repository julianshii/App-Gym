import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PwaPlatform } from '@/services/platform/pwa'

class MockBeforeInstallPromptEvent extends Event {
  prompt = vi.fn(async () => undefined)
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>

  constructor(outcome: 'accepted' | 'dismissed' = 'accepted') {
    super('beforeinstallprompt')
    this.userChoice = Promise.resolve({ outcome, platform: 'web' })
  }
}

describe('PwaPlatform', () => {
  const originalMatchMedia = window.matchMedia
  const originalOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')

  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => true,
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: originalMatchMedia,
    })
    if (originalOnLine) {
      Object.defineProperty(Navigator.prototype, 'onLine', originalOnLine)
    }
    vi.restoreAllMocks()
  })

  it('reports standalone mode from display-mode media query', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(display-mode: standalone)',
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })

    const platform = new PwaPlatform({ registerSW: () => async () => undefined })
    expect(platform.getSnapshot().isStandalone).toBe(true)
  })

  it('captures install prompt and clears it after appinstalled', async () => {
    const registerSW = vi.fn(() => async () => undefined)
    const platform = new PwaPlatform({ registerSW })
    platform.start()

    const promptEvent = new MockBeforeInstallPromptEvent('accepted')
    window.dispatchEvent(promptEvent)
    expect(platform.getSnapshot().canInstall).toBe(true)

    const outcome = await platform.install()
    expect(outcome).toBe('accepted')
    expect(promptEvent.prompt).toHaveBeenCalledTimes(1)
    expect(platform.getSnapshot().canInstall).toBe(false)

    const promptEvent2 = new MockBeforeInstallPromptEvent('dismissed')
    window.dispatchEvent(promptEvent2)
    expect(platform.getSnapshot().canInstall).toBe(true)
    window.dispatchEvent(new Event('appinstalled'))
    expect(platform.getSnapshot().canInstall).toBe(false)
    expect(platform.getSnapshot().isStandalone).toBe(true)
  })

  it('checks for SW updates when a registration is available', async () => {
    const update = vi.fn(async () => undefined)
    const registration = { update } as unknown as ServiceWorkerRegistration
    const registerSW = vi.fn((options?: { onRegisteredSW?: (swScriptUrl: string, registration?: ServiceWorkerRegistration) => void }) => {
      options?.onRegisteredSW?.('/sw.js', registration)
      return async () => undefined
    })

    const platform = new PwaPlatform({ registerSW })
    platform.start()
    await Promise.resolve()

    await expect(platform.checkForUpdate()).resolves.toBe(true)
    expect(update).toHaveBeenCalledTimes(1)
  })
})
