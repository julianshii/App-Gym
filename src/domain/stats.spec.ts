import { describe, expect, it } from 'vitest'
import { filterByRange, movingAverageByDays, parseRange, parseRepRange, parseRirTarget, trend } from './stats'
import type { TrendPoint } from './types'

function point(date: string, value: number): TrendPoint {
  return { date, value }
}

describe('trend', () => {
  it('detecta mejoría por regresión lineal sobre días calendario', () => {
    expect(
      trend([point('2026-01-01', 100), point('2026-01-11', 110), point('2026-01-21', 120)]),
    ).toBe('improving')
  })

  it('detecta caída', () => {
    expect(
      trend([point('2026-01-01', 120), point('2026-01-11', 110), point('2026-01-21', 100)]),
    ).toBe('declining')
  })

  it('detecta estancamiento dentro del umbral del 1 %', () => {
    expect(
      trend([point('2026-01-01', 100), point('2026-01-11', 100), point('2026-01-21', 101)]),
    ).toBe('flat')
  })

  it('usa el mejor valor por día', () => {
    expect(
      trend([
        point('2026-01-01', 100),
        point('2026-01-01', 90),
        point('2026-01-11', 110),
        point('2026-01-21', 120),
      ]),
    ).toBe('improving')
  })

  it('devuelve insufficient con menos de 3 días o valores no válidos', () => {
    expect(trend([point('2026-01-01', 100), point('2026-01-11', 110)])).toBe('insufficient')
    expect(
      trend([point('2026-01-01', 100), point('2026-01-01', 110), point('2026-01-02', 120)]),
    ).toBe('insufficient')
    expect(
      trend([point('2026-01-01', 0), point('2026-01-11', 0), point('2026-01-21', 0)]),
    ).toBe('insufficient')
    expect(trend([])).toBe('insufficient')
  })
})

describe('movingAverageByDays', () => {
  it('promedia por ventana de días calendario, no por cantidad de registros', () => {
    const points = Array.from({ length: 10 }, (_, index) =>
      point(`2026-01-${(index + 1).toString().padStart(2, '0')}`, index + 1),
    )
    const averaged = movingAverageByDays(points)

    expect(averaged[0]?.value).toBe(1)
    expect(averaged[1]?.value).toBe(1.5)
    expect(averaged[9]?.value).toBe(7)
    expect(points[9]?.value).toBe(10)
  })

  it('respeta huecos y tamaño de ventana personalizado', () => {
    const points = [point('2026-01-01', 10), point('2026-01-02', 20), point('2026-01-09', 30)]

    expect(movingAverageByDays(points).map((item) => item.value)).toEqual([10, 15, 30])
    expect(movingAverageByDays(points, 14).map((item) => item.value)).toEqual([10, 15, 20])
  })

  it('respeta el orden de entrada y fechas inválidas', () => {
    expect(movingAverageByDays([point('2026-02-30', 5), point('2026-01-02', 10)])).toEqual([
      point('2026-02-30', 5),
      point('2026-01-02', 10),
    ])
  })
})

describe('filterByRange', () => {
  const points = [
    point('2026-02-27', 1),
    point('2026-02-28', 2),
    point('2026-03-15', 3),
    point('2026-04-01', 4),
  ]

  it('usa el inicio de mes clampeado para 1M', () => {
    expect(filterByRange(points, '1M', '2026-03-31')).toEqual([point('2026-02-28', 2), point('2026-03-15', 3)])
  })

  it('excluye fechas futuras', () => {
    expect(filterByRange(points, 'all', '2026-03-31')).toEqual([
      point('2026-02-27', 1),
      point('2026-02-28', 2),
      point('2026-03-15', 3),
    ])
  })

  it('devuelve vacío con hoy inválido', () => {
    expect(filterByRange(points, '1M', '2026-02-30')).toEqual([])
  })
})

describe('parseRange', () => {
  it.each([
    ['1M', '1M'],
    ['3m', '3M'],
    [' 6M ', '6M'],
    ['1a', '1A'],
    ['Todo', 'all'],
    ['ALL', 'all'],
  ])('parsea %s', (input, expected) => {
    expect(parseRange(input)).toBe(expected)
  })

  it.each(['', '2M', '1A-', 'todo!', 'semanal'])('rechaza %s', (input) => {
    expect(parseRange(input)).toBeNull()
  })
})

describe('parseRirTarget', () => {
  it('parsea valores únicos y rangos', () => {
    expect(parseRirTarget('0')).toEqual({ min: 0, max: 0 })
    expect(parseRirTarget(' 1 - 2 ')).toEqual({ min: 1, max: 2 })
    expect(parseRirTarget('3')).toEqual({ min: 3, max: 3 })
  })

  it.each(['', '-1', '3-1', '1,5', '11', '1-11', 'a-b', '1 - ', '1--2'])('rechaza %s', (input) => {
    expect(parseRirTarget(input)).toBeNull()
  })
})

describe('parseRepRange', () => {
  it('parsea valores únicos y rangos', () => {
    expect(parseRepRange('8')).toEqual({ min: 8, max: 8 })
    expect(parseRepRange(' 8 - 10 ')).toEqual({ min: 8, max: 10 })
    expect(parseRepRange('10-12')).toEqual({ min: 10, max: 12 })
  })

  it.each(['', '0', '0-5', '-1', '10-8', '8,5', '8.5', '8-', 'a-b', '8--10', '1 2'])('rechaza %s', (input) => {
    expect(parseRepRange(input)).toBeNull()
  })
})
