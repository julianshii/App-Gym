import { computed, getCurrentInstance, onUnmounted, ref } from 'vue'
import { repositories as defaultRepositories, type Repositories } from '@/data'
import type { RestTimerState } from '@/domain/types'
import { platform as defaultPlatform, type PlatformAdapter } from '@/services/platform'

export interface UseRestTimerOptions {
  platform?: PlatformAdapter
  repos?: Pick<Repositories, 'settings'>
  now?: () => number
  tickMs?: number
}

export type RestTimerStatus = 'idle' | 'running' | 'finished'

const DEFAULT_DURATION_SEC = 90
const MIN_DURATION_SEC = 5
const DEFAULT_TICK_MS = 250

function clampDuration(durationSec: number): number {
  if (!Number.isFinite(durationSec)) return DEFAULT_DURATION_SEC
  return Math.max(MIN_DURATION_SEC, Math.round(durationSec))
}

function formatMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSec / 60)
  const seconds = totalSec % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden'
}

export function useRestTimer(options: UseRestTimerOptions = {}) {
  const adapter = options.platform ?? defaultPlatform
  const repos = options.repos ?? defaultRepositories
  const now = options.now ?? (() => Date.now())
  const tickMs = options.tickMs ?? DEFAULT_TICK_MS

  const timer = ref<RestTimerState | null>(null)
  const remainingMs = ref(0)
  const status = ref<RestTimerStatus>('idle')
  const expiredInBackground = ref(false)
  const lastDurationSec = ref(DEFAULT_DURATION_SEC)
  const lastSessionExerciseId = ref('')
  const error = ref<string | null>(null)

  let intervalId: ReturnType<typeof setInterval> | null = null
  let disposed = false
  let opId = 0
  let persistChain: Promise<void> = Promise.resolve()

  function isStale(token: number): boolean {
    return disposed || token !== opId
  }

  function enqueuePersist(work: () => Promise<void>): Promise<void> {
    const next = persistChain.then(work, work)
    persistChain = next.catch(() => undefined)
    return next
  }

  const isRunning = computed(() => status.value === 'running' && timer.value !== null && remainingMs.value > 0)
  const remainingSec = computed(() => Math.max(0, Math.ceil(remainingMs.value / 1000)))
  const formattedRemaining = computed(() => formatMmSs(remainingMs.value))
  const showBackgroundAlertNotice = computed(() => !adapter.capabilities.backgroundAlerts)

  function stopTick() {
    if (intervalId !== null) {
      clearInterval(intervalId)
      intervalId = null
    }
  }

  function startTick() {
    stopTick()
    if (disposed || !timer.value || !isDocumentVisible()) return
    intervalId = setInterval(() => {
      syncRemaining(false).catch(() => undefined)
    }, tickMs)
  }

  async function clearPersistedTimer() {
    try {
      await repos.settings.set('restTimer', null)
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'No se pudo limpiar el temporizador.'
    }
  }

  async function persistTimer(next: RestTimerState | null): Promise<boolean> {
    try {
      await repos.settings.set('restTimer', next)
      error.value = null
      return true
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'No se pudo guardar el temporizador.'
      return false
    }
  }

  async function finish(fromBackground: boolean) {
    const token = ++opId
    stopTick()
    timer.value = null
    remainingMs.value = 0
    status.value = 'finished'
    expiredInBackground.value = fromBackground
    await adapter.cancelRestNotification()
    await enqueuePersist(async () => {
      if (token !== opId) return
      await clearPersistedTimer()
    })
    if (!fromBackground && !disposed && token === opId) {
      adapter.vibrate([200, 100, 200])
    }
  }

  async function syncRemaining(fromBackground: boolean) {
    const current = timer.value
    if (!current) {
      stopTick()
      return
    }
    const endsAtMs = Date.parse(current.endsAt)
    if (!Number.isFinite(endsAtMs)) {
      await finish(true)
      return
    }
    const left = Math.max(0, endsAtMs - now())
    remainingMs.value = left
    if (left <= 0) {
      await finish(fromBackground)
    } else if (isDocumentVisible() && intervalId === null) {
      startTick()
    }
  }

  async function restore(isValidExerciseId?: (id: string) => boolean): Promise<void> {
    const token = ++opId
    error.value = null
    try {
      const saved = await repos.settings.get('restTimer')
      if (isStale(token)) return
      if (!saved) {
        stopTick()
        timer.value = null
        remainingMs.value = 0
        if (status.value === 'running') status.value = 'idle'
        return
      }
      if (isValidExerciseId && saved.sessionExerciseId && !isValidExerciseId(saved.sessionExerciseId)) {
        stopTick()
        timer.value = null
        remainingMs.value = 0
        status.value = 'idle'
        expiredInBackground.value = false
        await adapter.cancelRestNotification()
        await enqueuePersist(async () => {
          if (token !== opId) return
          await clearPersistedTimer()
        })
        return
      }
      lastDurationSec.value = clampDuration(saved.durationSec)
      lastSessionExerciseId.value = saved.sessionExerciseId
      const endsAtMs = Date.parse(saved.endsAt)
      if (!Number.isFinite(endsAtMs) || endsAtMs <= now()) {
        timer.value = saved
        await finish(true)
        return
      }
      timer.value = saved
      status.value = 'running'
      expiredInBackground.value = false
      remainingMs.value = endsAtMs - now()
      startTick()
    } catch (err) {
      if (!isStale(token)) {
        error.value = err instanceof Error ? err.message : 'No se pudo restaurar el temporizador.'
      }
    }
  }

  async function start(durationSec: number, sessionExerciseId: string): Promise<void> {
    const token = ++opId
    const safeDuration = clampDuration(durationSec)
    const startMs = now()
    const endsAtMs = startMs + safeDuration * 1000
    const next: RestTimerState = {
      startedAt: new Date(startMs).toISOString(),
      endsAt: new Date(endsAtMs).toISOString(),
      durationSec: safeDuration,
      sessionExerciseId,
    }
    lastDurationSec.value = safeDuration
    lastSessionExerciseId.value = sessionExerciseId
    timer.value = next
    remainingMs.value = endsAtMs - startMs
    status.value = 'running'
    expiredInBackground.value = false
    startTick()
    await enqueuePersist(async () => {
      if (isStale(token)) return
      await persistTimer(next)
    })
    if (isStale(token)) return
    await adapter.scheduleRestNotification(
      endsAtMs,
      'Descanso terminado',
      'Hora de arrancar la próxima serie.',
    )
  }

  async function adjust(deltaSec: number): Promise<void> {
    const current = timer.value
    if (!current || status.value !== 'running') return
    const currentEndsAt = Date.parse(current.endsAt)
    const nextEndsAt = currentEndsAt + deltaSec * 1000
    const left = nextEndsAt - now()
    if (left <= 0) {
      await finish(false)
      return
    }
    const token = ++opId
    const nextDuration = Math.max(MIN_DURATION_SEC, Math.round((nextEndsAt - Date.parse(current.startedAt)) / 1000))
    const next: RestTimerState = {
      ...current,
      endsAt: new Date(nextEndsAt).toISOString(),
      durationSec: nextDuration,
    }
    timer.value = next
    lastDurationSec.value = nextDuration
    remainingMs.value = left
    startTick()
    await enqueuePersist(async () => {
      if (isStale(token)) return
      await persistTimer(next)
    })
    if (isStale(token)) return
    await adapter.scheduleRestNotification(
      nextEndsAt,
      'Descanso terminado',
      'Hora de arrancar la próxima serie.',
    )
  }

  async function stopPendingWrites(): Promise<void> {
    opId += 1
    await persistChain
  }

  async function setDuration(durationSec: number): Promise<void> {
    const safeDuration = clampDuration(durationSec)
    lastDurationSec.value = safeDuration
    if (timer.value && status.value === 'running') {
      await start(safeDuration, timer.value.sessionExerciseId)
    }
  }

  async function restart(): Promise<void> {
    const duration = timer.value?.durationSec ?? lastDurationSec.value
    const exerciseId = timer.value?.sessionExerciseId ?? lastSessionExerciseId.value
    await start(duration, exerciseId)
  }

  async function cancel(): Promise<void> {
    const token = ++opId
    stopTick()
    timer.value = null
    remainingMs.value = 0
    status.value = 'idle'
    expiredInBackground.value = false
    error.value = null
    await adapter.cancelRestNotification()
    await enqueuePersist(async () => {
      if (token !== opId) return
      await clearPersistedTimer()
    })
  }

  function dismissFinished(): void {
    if (status.value === 'finished') {
      status.value = 'idle'
      expiredInBackground.value = false
    }
  }

  function handleVisibilityChange(): void {
    if (disposed) return
    if (document.visibilityState === 'hidden') {
      stopTick()
      return
    }
    syncRemaining(true).catch(() => undefined)
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }

  function dispose(): void {
    disposed = true
    opId += 1
    stopTick()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }

  if (getCurrentInstance()) {
    onUnmounted(dispose)
  }

  return {
    timer,
    remainingMs,
    remainingSec,
    formattedRemaining,
    status,
    isRunning,
    expiredInBackground,
    lastDurationSec,
    showBackgroundAlertNotice,
    error,
    restore,
    start,
    adjust,
    setDuration,
    restart,
    cancel,
    stopPendingWrites,
    dismissFinished,
    syncRemaining,
    dispose,
  }
}
