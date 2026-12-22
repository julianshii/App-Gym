import { computed, getCurrentInstance, onUnmounted, ref, watch } from 'vue'

export interface UseSessionClockOptions {
  now?: () => number
  tickMs?: number
}

const SIXTY_MINUTES_MS = 60 * 60 * 1000

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden'
}

export function useSessionClock(
  startedAt: () => string | null,
  options: UseSessionClockOptions = {},
) {
  const now = options.now ?? (() => Date.now())
  const tickMs = options.tickMs ?? 1000
  const elapsedMs = ref(0)

  let intervalId: ReturnType<typeof setInterval> | null = null
  let disposed = false

  const elapsedSec = computed(() => Math.max(0, Math.floor(elapsedMs.value / 1000)))
  const formattedElapsed = computed(() => formatDuration(elapsedMs.value))
  const overSixtyMinutes = computed(() => elapsedMs.value > SIXTY_MINUTES_MS)

  function stopTick() {
    if (intervalId !== null) {
      clearInterval(intervalId)
      intervalId = null
    }
  }

  function sync() {
    const startIso = startedAt()
    if (!startIso) {
      elapsedMs.value = 0
      stopTick()
      return
    }
    const startMs = Date.parse(startIso)
    if (!Number.isFinite(startMs)) {
      elapsedMs.value = 0
      stopTick()
      return
    }
    elapsedMs.value = Math.max(0, now() - startMs)
  }

  function startTick() {
    stopTick()
    if (disposed || !startedAt() || !isDocumentVisible()) return
    intervalId = setInterval(sync, tickMs)
  }

  const stopWatch = watch(
    startedAt,
    () => {
      sync()
      startTick()
    },
    { immediate: true },
  )

  function handleVisibilityChange() {
    if (disposed) return
    if (document.visibilityState === 'hidden') {
      stopTick()
      return
    }
    sync()
    startTick()
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }

  function dispose() {
    disposed = true
    stopWatch()
    stopTick()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }

  if (getCurrentInstance()) {
    onUnmounted(dispose)
  }

  return {
    elapsedMs,
    elapsedSec,
    formattedElapsed,
    overSixtyMinutes,
    sync,
    dispose,
  }
}
