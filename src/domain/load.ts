import type { E1rmMode, LoadType } from './types'

export interface E1rmInput {
  load: number
  reps: number
  rir: number | null
}

export interface E1rmResult {
  value: number
  lowPrecision: boolean
}

function isFiniteNumber(value: number | null): value is number {
  return value !== null && Number.isFinite(value)
}

export function effectiveLoad(
  loadType: LoadType,
  weight: number | null,
  bodyWeightKg: number | null,
): number | null {
  if (!isFiniteNumber(weight)) return null
  if (loadType === 'ladrillos') return null
  if (loadType === 'peso_corporal_mas_lastre') {
    if (!isFiniteNumber(bodyWeightKg)) return null
    return bodyWeightKg + weight
  }
  return weight
}

export function e1rm({ load, reps, rir }: E1rmInput, mode: E1rmMode): E1rmResult | null {
  if (!Number.isFinite(load) || load <= 0) return null
  if (!Number.isFinite(reps) || reps <= 0) return null
  if (rir !== null && (!Number.isFinite(rir) || rir < 0)) return null

  if (mode === 'classic' && reps === 1) return { value: load, lowPrecision: false }
  if (mode === 'rir' && reps === 1 && (rir === null || rir === 0)) {
    return { value: load, lowPrecision: false }
  }

  const effectiveRir = mode === 'rir' && rir !== null ? rir : 0
  const value = load * (1 + (reps + effectiveRir) / 30)
  return { value, lowPrecision: reps + effectiveRir > 15 }
}

export function relativeStrength(e1rmValue: number, bodyWeightKg: number): number | null {
  if (!Number.isFinite(e1rmValue) || e1rmValue <= 0) return null
  if (!Number.isFinite(bodyWeightKg) || bodyWeightKg <= 0) return null
  return e1rmValue / bodyWeightKg
}
