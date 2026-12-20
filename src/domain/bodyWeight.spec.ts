import { describe, expect, it } from 'vitest'
import { nearestBodyWeight } from './bodyWeight'
import type { BodyWeightLog } from './types'

function log(date: string, weightKg: number): BodyWeightLog {
  return {
    id: `bw-${date}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    date,
    weightKg,
    note: '',
    isSample: false,
  }
}

describe('nearestBodyWeight', () => {
  it('devuelve null sin registros', () => {
    expect(nearestBodyWeight([], '2026-01-10')).toBeNull()
  })

  it('elige el registro más cercano por días calendario', () => {
    const older = log('2026-01-01', 80)
    const nearer = log('2026-01-08', 81)

    const result = nearestBodyWeight([older, nearer], '2026-01-10')

    expect(result?.log).toBe(nearer)
    expect(result?.diffDays).toBe(2)
    expect(result?.isStale).toBe(false)
  })

  it('en empate elige el anterior aunque el array esté desordenado', () => {
    const previous = log('2026-01-01', 80)
    const next = log('2026-01-05', 82)

    const result = nearestBodyWeight([next, previous], '2026-01-03')

    expect(result?.log).toBe(previous)
    expect(result?.diffDays).toBe(2)
  })

  it('marca stale solo por encima de 14 días', () => {
    const exactly14 = log('2026-01-01', 80)
    const stale = log('2025-12-31', 79)

    expect(nearestBodyWeight([exactly14], '2026-01-15')).toMatchObject({
      diffDays: 14,
      isStale: false,
    })
    expect(nearestBodyWeight([stale], '2026-01-15')).toMatchObject({
      diffDays: 15,
      isStale: true,
    })
  })

  it('ignora fechas inválidas', () => {
    expect(nearestBodyWeight([log('2026-02-30', 80)], '2026-03-01')).toBeNull()
  })
})
