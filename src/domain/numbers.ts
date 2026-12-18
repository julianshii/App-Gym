const DECIMAL_PATTERN = /^-?\d+(?:[.,]\d{1,2})?$/

export function parseDecimal(input: string): number | null {
  const trimmed = input.trim()
  if (!DECIMAL_PATTERN.test(trimmed)) return null

  const value = Number(trimmed.replace(',', '.'))
  if (!Number.isFinite(value)) return null

  return value === 0 ? 0 : value
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: 2,
  }).format(value)
}

export function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return value

  const factor = 10 ** decimalPlaces(step)
  const rounded = Math.round((value + Math.sign(value) * Number.EPSILON) * factor) / factor
  return rounded === 0 ? 0 : rounded
}

function decimalPlaces(value: number): number {
  const normalized = value.toFixed(10).replace(/0+$/, '').replace(/\.$/, '')
  const dot = normalized.indexOf('.')
  return dot === -1 ? 0 : normalized.length - dot - 1
}
