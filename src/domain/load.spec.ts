import { describe, expect, it } from 'vitest'
import { e1rm, effectiveLoad, relativeStrength } from './load'

describe('effectiveLoad', () => {
  it('usa el peso registrado en total y por_mancuerna', () => {
    expect(effectiveLoad('total', 100, 80)).toBe(100)
    expect(effectiveLoad('por_mancuerna', 20, 80)).toBe(20)
  })

  it('suma peso corporal y lastre, incluso negativo', () => {
    expect(effectiveLoad('peso_corporal_mas_lastre', -20, 80)).toBe(60)
    expect(effectiveLoad('peso_corporal_mas_lastre', 10, 80)).toBe(90)
  })

  it('devuelve null si faltan datos', () => {
    expect(effectiveLoad('total', null, 80)).toBeNull()
    expect(effectiveLoad('peso_corporal_mas_lastre', -20, null)).toBeNull()
    expect(effectiveLoad('total', Number.NaN, 80)).toBeNull()
    expect(effectiveLoad('total', Number.POSITIVE_INFINITY, 80)).toBeNull()
  })
})

describe('e1rm', () => {
  it('aplica Epley ajustado por RIR', () => {
    const result = e1rm({ load: 100, reps: 5, rir: 2 }, 'rir')
    expect(result?.value).toBeCloseTo(100 * (1 + 7 / 30), 10)
    expect(result?.lowPrecision).toBe(false)
  })

  it('aplica Epley clásico', () => {
    const result = e1rm({ load: 100, reps: 5, rir: 2 }, 'classic')
    expect(result?.value).toBeCloseTo(100 * (1 + 5 / 30), 10)
    expect(result?.lowPrecision).toBe(false)
  })

  it('usa la carga para reps=1 con RIR=0 en modo rir y para reps=1 en clásico', () => {
    expect(e1rm({ load: 100, reps: 1, rir: 0 }, 'rir')).toEqual({ value: 100, lowPrecision: false })
    expect(e1rm({ load: 100, reps: 1, rir: null }, 'rir')).toEqual({ value: 100, lowPrecision: false })
    expect(e1rm({ load: 100, reps: 1, rir: 3 }, 'classic')).toEqual({ value: 100, lowPrecision: false })
  })

  it('no ignora un RIR positivo con reps=1 en modo rir', () => {
    const result = e1rm({ load: 100, reps: 1, rir: 2 }, 'rir')
    expect(result?.value).toBeCloseTo(110, 10)
    expect(result?.lowPrecision).toBe(false)
  })

  it('marca baja precisión cuando reps + RIR supera 15', () => {
    expect(e1rm({ load: 50, reps: 12, rir: 5 }, 'rir')?.lowPrecision).toBe(true)
    expect(e1rm({ load: 50, reps: 15, rir: 0 }, 'rir')?.lowPrecision).toBe(false)
    expect(e1rm({ load: 50, reps: 16, rir: 0 }, 'rir')?.lowPrecision).toBe(true)
  })

  it('trata rir=null como 0 en modo rir', () => {
    const result = e1rm({ load: 100, reps: 5, rir: null }, 'rir')
    expect(result?.value).toBeCloseTo(100 * (1 + 5 / 30), 10)
  })

  it.each([
    { load: 0, reps: 5, rir: 1 },
    { load: -100, reps: 5, rir: 1 },
    { load: 100, reps: 0, rir: 1 },
    { load: 100, reps: -5, rir: 1 },
    { load: 100, reps: 5, rir: -1 },
    { load: Number.NaN, reps: 5, rir: 1 },
    { load: 100, reps: Number.POSITIVE_INFINITY, rir: 1 },
    { load: 100, reps: 5, rir: Number.NaN },
  ])('devuelve null para entradas inválidas %o', (input) => {
    expect(e1rm(input, 'rir')).toBeNull()
    expect(e1rm(input, 'classic')).toBeNull()
  })
})

describe('relativeStrength', () => {
  it('divide e1RM por peso corporal', () => {
    expect(relativeStrength(125, 80)).toBeCloseTo(1.5625, 10)
  })

  it.each([
    [0, 80],
    [-125, 80],
    [125, 0],
    [125, -80],
    [Number.NaN, 80],
    [125, Number.POSITIVE_INFINITY],
  ])('devuelve null para %o', (e1rmValue, bodyWeightKg) => {
    expect(relativeStrength(e1rmValue, bodyWeightKg)).toBeNull()
  })
})
