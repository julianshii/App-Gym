import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWebPlatform } from '@/services/platform'

describe('WebPlatform', () => {
  const originalVibrate = navigator.vibrate
  const originalWakeLock = navigator.wakeLock
  const originalShare = navigator.share
  const originalCanShare = navigator.canShare
  const originalNotification = globalThis.Notification

  beforeEach(() => {
    vi.useFakeTimers()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(navigator, 'vibrate', { value: originalVibrate, configurable: true })
    Object.defineProperty(navigator, 'wakeLock', { value: originalWakeLock, configurable: true })
    Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: originalCanShare, configurable: true })
    Object.defineProperty(globalThis, 'Notification', { value: originalNotification, configurable: true })
  })

  it('reports capabilities accurately with backgroundAlerts always false on web', () => {
    Object.defineProperty(navigator, 'vibrate', { value: vi.fn(() => true), configurable: true })
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request: vi.fn() },
      configurable: true,
    })
    Object.defineProperty(navigator, 'share', { value: vi.fn(), configurable: true })

    const platform = createWebPlatform()
    expect(platform.capabilities).toEqual({
      vibration: true,
      wakeLock: true,
      backgroundAlerts: false,
      share: true,
    })
  })

  it('vibrates safely and returns false when unsupported', () => {
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true })
    const platform = createWebPlatform()
    expect(platform.vibrate(200)).toBe(false)

    const vibrate = vi.fn(() => true)
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    expect(platform.vibrate([100, 50])).toBe(true)
    expect(vibrate).toHaveBeenCalledWith([100, 50])
  })

  it('acquires and releases wake lock idempotently', async () => {
    const release = vi.fn(async () => undefined)
    const request = vi.fn(async () => ({ release }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })

    const platform = createWebPlatform()
    const unlock = await platform.keepAwake()
    expect(request).toHaveBeenCalledWith('screen')
    await unlock()
    await unlock()
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('rejects keepAwake when wakeLock is unavailable', async () => {
    Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true })
    const platform = createWebPlatform()
    await expect(platform.keepAwake()).rejects.toThrow(/no disponible/i)
  })

  it('schedules and cancels rest notification when permission granted', async () => {
    const created: Array<{ title: string; options: NotificationOptions | undefined }> = []
    class MockNotification {
      static permission: NotificationPermission = 'granted'
      static requestPermission = vi.fn(async () => 'granted' as NotificationPermission)
      constructor(title: string, options?: NotificationOptions) {
        created.push({ title, options })
      }
    }
    Object.defineProperty(globalThis, 'Notification', { value: MockNotification, configurable: true })

    const platform = createWebPlatform()
    const ok = await platform.scheduleRestNotification(Date.now() + 5000, 'Descanso', 'Seguí')
    expect(ok).toBe(true)
    await platform.cancelRestNotification()
    vi.advanceTimersByTime(6000)
    expect(created).toHaveLength(0)

    await platform.scheduleRestNotification(Date.now() + 3000, 'Listo', 'Próxima serie')
    vi.advanceTimersByTime(3000)
    expect(created).toEqual([{ title: 'Listo', options: { body: 'Próxima serie' } }])
  })

  it('shares via navigator.share when supported and ignores AbortError', async () => {
    const share = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })

    const platform = createWebPlatform()
    const file = new File(['hola'], 'resumen.txt', { type: 'text/plain' })
    await platform.saveOrShareFile(file)
    expect(share).toHaveBeenCalledTimes(1)

    share.mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'))
    await expect(platform.saveOrShareFile(file)).resolves.toBeUndefined()

    share.mockRejectedValueOnce({ name: 'AbortError' })
    await expect(platform.saveOrShareFile(file)).resolves.toBeUndefined()
  })

  it('falls back to text share when canShare(files) is false for text files', async () => {
    const share = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true })

    const platform = createWebPlatform()
    const file = new File(['Resumen de pecho'], 'resumen.txt', { type: 'text/plain;charset=utf-8' })
    await platform.saveOrShareFile(file)
    expect(share).toHaveBeenCalledWith({ title: 'resumen.txt', text: 'Resumen de pecho' })
  })

  it('falls back to anchor download when navigator.share is unavailable', async () => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock')
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const platform = createWebPlatform()
    const file = new File(['hola'], 'resumen.txt', { type: 'text/plain' })
    await platform.saveOrShareFile(file)
    expect(createUrl).toHaveBeenCalledWith(file)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeUrl).toHaveBeenCalledWith('blob:mock')
  })
})
