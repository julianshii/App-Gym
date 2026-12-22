import { describe, expect, it, vi } from 'vitest'
import { addCalendarDays, addCalendarMonths, compareCalendarDates, diffCalendarDays, formatCalendarDate, formatRelativeCalendarDate, formatShortCalendarDate, isCalendarDate, localDateISO } from './dates'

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

describe('isCalendarDate', () => {
  it.each(['2026-01-01', '2024-02-29', '0001-12-31'])('acepta %s', (value) => {
    expect(isCalendarDate(value)).toBe(true)
  })

  it.each(['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-1-01', '2026-01-1', '2026/01/01', ''])(
    'rechaza %s',
    (value) => {
      expect(isCalendarDate(value)).toBe(false)
    },
  )
})

describe('diffCalendarDays', () => {
  it('devuelve días con signo', () => {
    expect(diffCalendarDays('2026-03-10', '2026-03-24')).toBe(14)
    expect(diffCalendarDays('2026-03-24', '2026-03-10')).toBe(-14)
    expect(diffCalendarDays('2026-03-10', '2026-03-10')).toBe(0)
  })

  it('cruza meses y años bisiestos', () => {
    expect(diffCalendarDays('2024-02-28', '2024-03-01')).toBe(2)
    expect(diffCalendarDays('2025-12-31', '2026-01-01')).toBe(1)
  })

  it('devuelve null para fechas inválidas', () => {
    expect(diffCalendarDays('2026-02-30', '2026-03-01')).toBeNull()
  })
})

describe('compareCalendarDates', () => {
  it('ordena fechas YYYY-MM-DD', () => {
    expect(compareCalendarDates('2026-01-09', '2026-01-10')).toBe(-1)
    expect(compareCalendarDates('2026-01-10', '2026-01-10')).toBe(0)
    expect(compareCalendarDates('2026-02-01', '2026-01-31')).toBe(1)
  })
})

describe('addCalendarDays', () => {
  it('suma y resta días calendario por UTC', () => {
    expect(addCalendarDays('2026-03-10', 14)).toBe('2026-03-24')
    expect(addCalendarDays('2026-03-10', -14)).toBe('2026-02-24')
    expect(addCalendarDays('2026-01-01', -1)).toBe('2025-12-31')
  })

  it('devuelve null para entradas inválidas', () => {
    expect(addCalendarDays('2026-02-30', 1)).toBeNull()
    expect(addCalendarDays('2026-01-01', 1.5)).toBeNull()
  })
})

describe('addCalendarMonths', () => {
  it('suma y resta meses', () => {
    expect(addCalendarMonths('2026-01-15', 2)).toBe('2026-03-15')
    expect(addCalendarMonths('2026-03-15', -2)).toBe('2026-01-15')
    expect(addCalendarMonths('2026-12-15', 2)).toBe('2027-02-15')
  })

  it('clampea al último día válido del mes destino', () => {
    expect(addCalendarMonths('2026-03-31', -1)).toBe('2026-02-28')
    expect(addCalendarMonths('2024-03-31', -1)).toBe('2024-02-29')
    expect(addCalendarMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addCalendarMonths('2026-01-30', 1)).toBe('2026-02-28')
  })

  it('devuelve null para entradas inválidas', () => {
    expect(addCalendarMonths('2026-02-30', 1)).toBeNull()
    expect(addCalendarMonths('2026-01-01', 1.5)).toBeNull()
  })
})

describe('formatCalendarDate', () => {
  it('formatea meses cortos es-AR sin corrimiento de huso', () => {
    expect(formatCalendarDate('2026-01-10')).toBe('10 ene 2026')
    expect(formatCalendarDate('2026-12-01')).toBe('1 dic 2026')
  })

  it('devuelve la entrada si es inválida', () => {
    expect(formatCalendarDate('2026-02-30')).toBe('2026-02-30')
  })
})

describe('formatShortCalendarDate', () => {
  it('formatea día y mes corto es-AR', () => {
    expect(formatShortCalendarDate('2026-01-10')).toBe('10 ene')
    expect(formatShortCalendarDate('2026-12-01')).toBe('1 dic')
  })

  it('devuelve la entrada si es inválida', () => {
    expect(formatShortCalendarDate('2026-02-30')).toBe('2026-02-30')
  })
})

describe('formatRelativeCalendarDate(refDate, currentDate)', () => {
  it('calcula hoy, ayer y hace N días', () => {
    expect(formatRelativeCalendarDate('2026-03-10', '2026-03-10')).toBe('hoy')
    expect(formatRelativeCalendarDate('2026-03-09', '2026-03-10')).toBe('ayer')
    expect(formatRelativeCalendarDate('2026-03-04', '2026-03-10')).toBe('hace 6 días')
    expect(formatRelativeCalendarDate('2025-12-22', '2026-03-10')).toBe('hace 78 días')
  })

  it('hace fallback a fecha exacta si diff < 0 o fecha inválida', () => {
    expect(formatRelativeCalendarDate('2026-03-11', '2026-03-10')).toBe('11 mar 2026')
    expect(formatRelativeCalendarDate('2026-02-30', '2026-03-10')).toBe('2026-02-30')
  })
})
