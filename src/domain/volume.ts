import { effectiveLoad } from './load'
import type { LoadType, SetLog, SetType } from './types'

export interface VolumeSetInput {
  set: SetLog
  loadType: LoadType
  bodyWeightKg?: number | null
}

export interface SessionVolumeResult {
  total: number
  omittedSets: number
}

/**
 * Devuelve el tonelaje de una serie efectiva completada, o null si no se puede calcular.
 * `por_mancuerna` usa `weight * reps * 2` (dos mancuernas).
 * `peso_corporal_mas_lastre` usa `effectiveLoad * reps`, con `effectiveLoad = peso corporal + lastre`;
 * sin peso corporal, con datos faltantes o con carga efectiva <= 0 devuelve null (nunca 0 ni negativo).
 * Los calentamientos y las series no completadas también devuelven null.
 */
export function setVolume(
  set: SetLog,
  loadType: LoadType,
  bodyWeightKg: number | null = null,
): number | null {
  if (!set.completed || set.setType === 'warmup') return null
  if (set.weight === null || set.reps === null) return null
  if (!Number.isFinite(set.weight) || !Number.isFinite(set.reps) || set.reps <= 0) return null

  const load = effectiveLoad(loadType, set.weight, bodyWeightKg)
  if (load === null || load <= 0) return null

  return loadType === 'por_mancuerna' ? load * set.reps * 2 : load * set.reps
}

/**
 * Suma el tonelaje de las series efectivas completadas. `omittedSets` cuenta solo
 * las series efectivas completadas cuyo volumen no se pudo calcular (por ejemplo,
 * falta de peso corporal); calentamientos y series incompletas no se cuentan.
 */
export function sessionVolume(sets: readonly VolumeSetInput[]): SessionVolumeResult {
  let total = 0
  let omittedSets = 0

  for (const input of sets) {
    const { set } = input
    if (!set.completed || set.setType === 'warmup') continue

    const volume = setVolume(set, input.loadType, input.bodyWeightKg ?? null)
    if (volume === null) {
      omittedSets += 1
    } else {
      total += volume
    }
  }

  return { total, omittedSets }
}

export function renumberSets(sets: readonly SetLog[]): SetLog[] {
  const counters: Record<SetType, number> = { warmup: 0, working: 0, drop: 0 }

  return sets.map((set) => {
    counters[set.setType] += 1
    return { ...set, setNumber: counters[set.setType] }
  })
}
