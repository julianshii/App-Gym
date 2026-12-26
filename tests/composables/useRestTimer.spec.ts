import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { type Repositories } from '@/data'
import { db } from '@/data/db'
import { useRestTimer } from '@/composables/useRestTimer'
import type { RestTimerState, Settings } from '@/domain/types'
import type { PlatformAdapter } from '@/services/platform'
import { useSessionStore } from '@/stores/sessionStore'

function createMockPlatform(): PlatformAdapter & {
  vibrate: ReturnType<typeof vi.fn<PlatformAdapter['vibrate']>>
  scheduleRestNotification: ReturnType<typeof vi.fn<PlatformAdapter['scheduleRestNotification']>>
  cancelRestNotification: ReturnType<typeof vi.fn<PlatformAdapter['cancelRestNotification']>>
} {
  return {
    capabilities: { vibration: true, wakeLock: true, backgroundAlerts: false, share: true, persistStorage: true },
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
    vibrate: vi.fn<PlatformAdapter['vibrate']>(() => true),
    keepAwake: vi.fn(async () => async () => undefined),
    scheduleRestNotification: vi.fn<PlatformAdapter['scheduleRestNotification']>(async () => true),
    cancelRestNotification: vi.fn<PlatformAdapter['cancelRestNotification']>(async () => undefined),
    saveOrShareFile: vi.fn<PlatformAdapter['saveOrShareFile']>(async () => 'downloaded'),
    isStoragePersisted: vi.fn(async () => false),
    requestPersistentStorage: vi.fn(async () => false),
  }
}

function createFakeRepos(): {
  repos: Pick<Repositories, 'settings'>
  getStoredTimer: () => RestTimerState | null
} {
  let state: Settings = {
    activeRoutineId: null,
    lastStatsExerciseId: null,
    lastStatsRange: '1M',
    restTimer: null,
    seedDismissed: false,
    lastBackupAt: null,
  }
  const fakeSettings: Repositories['settings'] = {
    async get<K extends keyof Settings>(key: K): Promise<Settings[K] | null> {
      return state[key]
    },
    async set<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
      state = { ...state, [key]: value }
    },
    async getAll(): Promise<Settings> {
      return { ...state }
    },
    async remove<K extends keyof Settings>(key: K): Promise<void> {
      if (key === 'restTimer') state = { ...state, restTimer: null }
    },
  }
  return {
    repos: { settings: fakeSettings },
    getStoredTimer: () => state.restTimer,
  }
}

describe('useRestTimer', () => {
  let currentNow = Date.parse('2026-03-10T12:00:00.000Z')
  const now = () => currentNow

  beforeEach(async () => {
    vi.useRealTimers()
    currentNow = Date.parse('2026-03-10T12:00:00.000Z')
    await db.settings.clear()
    await db.workoutSessions.clear()
    setActivePinia(createPinia())
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('persists timer by timestamps, survives reload, and derives remaining from endsAt - now', async () => {
    vi.useFakeTimers()
    const mockPlatform = createMockPlatform()
    const { repos, getStoredTimer } = createFakeRepos()
    const first = useRestTimer({ platform: mockPlatform, repos, now })
    await first.start(90, 'se-1')
    expect(mockPlatform.scheduleRestNotification).toHaveBeenCalledTimes(1)
    expect(getStoredTimer()?.durationSec).toBe(90)
    expect(first.formattedRemaining.value).toBe('01:30')
    first.dispose()

    currentNow += 30_000
    const reloaded = useRestTimer({ platform: mockPlatform, repos, now })
    await reloaded.restore()
    expect(reloaded.isRunning.value).toBe(true)
    expect(reloaded.remainingSec.value).toBe(60)
    expect(reloaded.formattedRemaining.value).toBe('01:00')
    reloaded.dispose()
  })

  it('handles foreground expiration with vibration and clears persisted restTimer', async () => {
    vi.useFakeTimers()
    const mockPlatform = createMockPlatform()
    const { repos, getStoredTimer } = createFakeRepos()
    const timer = useRestTimer({ platform: mockPlatform, repos, now })
    await timer.start(10, 'se-1')

    currentNow += 10_000
    await vi.advanceTimersByTimeAsync(250)

    expect(timer.status.value).toBe('finished')
    expect(timer.expiredInBackground.value).toBe(false)
    expect(mockPlatform.vibrate).toHaveBeenCalledTimes(1)
    expect(mockPlatform.cancelRestNotification).toHaveBeenCalled()
    expect(getStoredTimer()).toBeNull()
    timer.dispose()
  })

  it('handles background expiration on restore and visibilitychange without vibrating', async () => {
    vi.useFakeTimers()
    const mockPlatform = createMockPlatform()
    const { repos, getStoredTimer } = createFakeRepos()
    const first = useRestTimer({ platform: mockPlatform, repos, now })
    await first.start(30, 'se-1')
    first.dispose()

    currentNow += 45_000
    const second = useRestTimer({ platform: mockPlatform, repos, now })
    await second.restore()
    expect(second.status.value).toBe('finished')
    expect(second.expiredInBackground.value).toBe(true)
    expect(mockPlatform.vibrate).not.toHaveBeenCalled()
    expect(getStoredTimer()).toBeNull()
    second.dispose()

    const third = useRestTimer({ platform: mockPlatform, repos, now })
    await third.start(20, 'se-1')
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    currentNow += 25_000
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => {
      expect(third.status.value).toBe('finished')
    })
    expect(third.expiredInBackground.value).toBe(true)
    expect(mockPlatform.vibrate).not.toHaveBeenCalled()
    third.dispose()
  })

  it('supports +15, -15, setDuration, restart, and cancel without affecting sessionStore', async () => {
    const mockPlatform = createMockPlatform()
    const store = useSessionStore()
    await store.start({ free: true })
    expect(store.saveState).toBe('saved')

    vi.useFakeTimers()
    const { repos, getStoredTimer } = createFakeRepos()
    const timer = useRestTimer({ platform: mockPlatform, repos, now })
    await timer.start(30, 'se-1')
    await timer.adjust(15)
    expect(timer.remainingSec.value).toBe(45)
    await timer.adjust(-15)
    expect(timer.remainingSec.value).toBe(30)
    await timer.setDuration(60)
    expect(timer.remainingSec.value).toBe(60)
    currentNow += 20_000
    await timer.restart()
    expect(timer.remainingSec.value).toBe(60)
    await timer.cancel()
    expect(timer.status.value).toBe('idle')
    expect(getStoredTimer()).toBeNull()
    expect(store.saveState).toBe('saved')
    expect(store.error).toBeNull()
    timer.dispose()
  })

  it('finishes cleanly when -15 s drops remaining to <= 0 without sticking at 00:00', async () => {
    vi.useFakeTimers()
    const mockPlatform = createMockPlatform()
    const { repos, getStoredTimer } = createFakeRepos()
    const timer = useRestTimer({ platform: mockPlatform, repos, now })
    await timer.start(10, 'se-1')
    await timer.adjust(-15)

    expect(timer.status.value).toBe('finished')
    expect(timer.remainingMs.value).toBe(0)
    expect(timer.expiredInBackground.value).toBe(false)
    expect(getStoredTimer()).toBeNull()
    expect(mockPlatform.vibrate).toHaveBeenCalledTimes(1)
    timer.dispose()
  })

  it('prevents stale start/adjust writes and notifications after cancel or stopPendingWrites', async () => {
    vi.useFakeTimers()
    const mockPlatform = createMockPlatform()
    let releaseWrite!: () => void
    const writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve
    })
    let storedTimer: RestTimerState | null = null
    let firstSet = true
    const repos: Pick<Repositories, 'settings'> = {
      settings: {
        async get<K extends keyof Settings>(key: K): Promise<Settings[K] | null> {
          return key === 'restTimer' ? (storedTimer as Settings[K] | null) : null
        },
        async set<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
          if (key !== 'restTimer') return
          if (firstSet && value !== null) {
            firstSet = false
            await writeGate
          }
          storedTimer = value as RestTimerState | null
        },
        async getAll(): Promise<Settings> {
          return {
            activeRoutineId: null,
            lastStatsExerciseId: null,
            lastStatsRange: '1M',
            restTimer: storedTimer,
            seedDismissed: false,
            lastBackupAt: null,
          }
        },
        async remove<K extends keyof Settings>(key: K): Promise<void> {
          if (key === 'restTimer') storedTimer = null
        },
      },
    }

    const timer = useRestTimer({ platform: mockPlatform, repos, now })
    const startPromise = timer.start(60, 'se-1')
    const cancelPromise = timer.cancel()
    releaseWrite()
    await Promise.all([startPromise, cancelPromise])

    expect(storedTimer).toBeNull()
    expect(timer.status.value).toBe('idle')
    expect(mockPlatform.scheduleRestNotification).not.toHaveBeenCalled()
    timer.dispose()
  })

  it('clears orphaned restTimer belonging to a different session on restore', async () => {
    vi.useFakeTimers()
    const mockPlatform = createMockPlatform()
    const { repos, getStoredTimer } = createFakeRepos()
    const first = useRestTimer({ platform: mockPlatform, repos, now })
    await first.start(60, 'se-old')
    first.dispose()

    const next = useRestTimer({ platform: mockPlatform, repos, now })
    await next.restore((id) => id === 'se-current')
    expect(next.status.value).toBe('idle')
    expect(next.timer.value).toBeNull()
    expect(getStoredTimer()).toBeNull()
    expect(mockPlatform.vibrate).not.toHaveBeenCalled()
    next.dispose()
  })
})
