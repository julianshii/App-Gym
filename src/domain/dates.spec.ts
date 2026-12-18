import { describe, expect, it, vi } from 'vitest'
import { localDateISO } from './dates'

describe('localDateISO', () => {
  it('usa componentes locales', () => {
    expect(localDateISO(new Date(2026, 0, 2, 23, 30))).toBe('2026-01-02')
  })

  it('rellena con ceros mes y día', () => {
    expect(localDateISO(new Date(2024, 2, 4, 12, 0))).toBe('2024-03-04')
  })

  it('no depende de toISOString', () => {
    const date = new Date(2025, 11, 31, 0, 5)
    const toISOString = vi.spyOn(date, 'toISOString').mockReturnValue('1970-01-01T00:00:00.000Z')

    expect(localDateISO(date)).toBe('2025-12-31')
    expect(toISOString).not.toHaveBeenCalled()
  })
})
