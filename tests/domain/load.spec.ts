import { describe, expect, it } from 'vitest'
import { effectiveLoad } from '@/domain/load'

describe('effectiveLoad', () => {
  it('returns null for ladrillos (not kg)', () => {
    expect(effectiveLoad('ladrillos', 8, null)).toBeNull()
    expect(effectiveLoad('ladrillos', 1, 80)).toBeNull()
  })

  it('keeps kg behavior', () => {
    expect(effectiveLoad('total', 100, null)).toBe(100)
    expect(effectiveLoad('por_mancuerna', 20, null)).toBe(20)
    expect(effectiveLoad('peso_corporal_mas_lastre', 10, 80)).toBe(90)
    expect(effectiveLoad('peso_corporal_mas_lastre', 10, null)).toBeNull()
  })
})
