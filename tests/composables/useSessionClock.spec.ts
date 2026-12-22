import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { formatDuration, useSessionClock } from '@/composables/useSessionClock'

describe('useSessionClock', () => {
  const startIso = '2026-03-10T10:00:00.000Z'
  let currentNow = Date.parse(startIso)

  beforeEach(() => {
    vi.useFakeTimers()
    currentNow = Date.parse(startIso)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('tracks elapsed time from startedAt and warns after 60 minutes', async () => {
    const started = ref<string | null>(startIso)
    const clock = useSessionClock(() => started.value, { now: () => currentNow })
    expect(clock.formattedElapsed.value).toBe('00:00')
    expect(clock.overSixtyMinutes.value).toBe(false)

    currentNow += 60 * 60 * 1000
    clock.sync()
    expect(clock.formattedElapsed.value).toBe('01:00:00')
    expect(clock.overSixtyMinutes.value).toBe(false)

    currentNow += 1000
    await vi.advanceTimersByTimeAsync(1000)
    expect(clock.formattedElapsed.value).toBe('01:00:01')
    expect(clock.overSixtyMinutes.value).toBe(true)

    clock.dispose()
  })

  it('recalculates immediately on visibilitychange', () => {
    const clock = useSessionClock(() => startIso, { now: () => currentNow })
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))

    currentNow += 125_000
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(clock.formattedElapsed.value).toBe('02:05')
    expect(formatDuration(3_723_000)).toBe('01:02:03')
    clock.dispose()
  })
})
