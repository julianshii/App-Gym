import { describe, expect, it } from 'vitest'
import { formatNumber, parseDecimal, roundToStep } from './numbers'

describe('parseDecimal', () => {
  it.each([
    ['82,5', 82.5],
    ['82.5', 82.5],
    ['-3,25', -3.25],
    ['0', 0],
    [' 7 ', 7],
  ])('acepta %s', (input, expected) => {
    expect(parseDecimal(input)).toBe(expected)
  })

  it.each([
    '',
    ' ',
    'abc',
    '-',
    '+1',
    '--1',
    '1.',
    '1,',
    '.5',
    ',5',
    '0,123',
    '1.000',
    '1,000',
    '1.000,5',
    '1,000.5',
    '1.2.3',
    '1,2,3',
    '1e3',
  ])('rechaza %s', (input) => {
    expect(parseDecimal(input)).toBeNull()
  })

  it('normaliza -0 a 0', () => {
    const result = parseDecimal('-0')
    expect(result).toBe(0)
    expect(Object.is(result, -0)).toBe(false)
  })
})

describe('formatNumber', () => {
  it('usa formato es-AR', () => {
    expect(formatNumber(82.5)).toBe('82,5')
    expect(formatNumber(1234.5)).toBe('1.234,5')
  })
})

describe('roundToStep', () => {
  it('redondea según la precisión del step', () => {
    expect(roundToStep(82.50000000001, 0.5)).toBe(82.5)
    expect(roundToStep(82.24, 0.1)).toBe(82.2)
    expect(roundToStep(82.25, 0.1)).toBe(82.3)
  })

  it('normaliza -0 a 0', () => {
    expect(Object.is(roundToStep(-0.001, 0.5), -0)).toBe(false)
  })
})
