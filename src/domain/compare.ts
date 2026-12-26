import { e1rm, effectiveLoad } from './load'
import type { ComparisonResult, E1rmMode, LoadType, SetLog } from './types'

export interface CompareContext {
  loadType: LoadType
  bodyWeightKg: number | null
}

type ComparableSet = SetLog & { weight: number; reps: number }

const TOLERANCE = 0.005

function hasLoadData(set: SetLog): set is ComparableSet {
  return (
    set.weight !== null &&
    set.reps !== null &&
    Number.isFinite(set.weight) &&
    Number.isFinite(set.reps) &&
    set.reps > 0
  )
}

function compareAssistance(current: ComparableSet, previous: ComparableSet): ComparisonResult {
  const weightTrend = Math.sign(current.weight - previous.weight)
  const repsTrend = Math.sign(current.reps - previous.reps)

  if (weightTrend === 0 && repsTrend === 0) return 'same'
  if (weightTrend >= 0 && repsTrend >= 0) return 'better'
  if (weightTrend <= 0 && repsTrend <= 0) return 'worse'
  return 'neutral'
}

export function compareSets(
  current: SetLog,
  previous: SetLog,
  { loadType, bodyWeightKg }: CompareContext,
): ComparisonResult {
  if (!hasLoadData(current) || !hasLoadData(previous)) return 'neutral'

  // Ladrillos: unidad propia (no kg). Compara cantidad+reps; nunca contra otros load types.
  if (loadType === 'ladrillos') return compareAssistance(current, previous)

  const currentLoad = effectiveLoad(loadType, current.weight, bodyWeightKg)
  const previousLoad = effectiveLoad(loadType, previous.weight, bodyWeightKg)
  const needsAssistanceComparison =
    currentLoad === null || previousLoad === null || currentLoad <= 0 || previousLoad <= 0

  if (needsAssistanceComparison) {
    if (loadType !== 'peso_corporal_mas_lastre') return 'neutral'
    return compareAssistance(current, previous)
  }

  const mode: E1rmMode = current.rir !== null && previous.rir !== null ? 'rir' : 'classic'
  const currentEstimate = e1rm(
    { load: currentLoad, reps: current.reps, rir: mode === 'rir' ? current.rir : null },
    mode,
  )
  const previousEstimate = e1rm(
    { load: previousLoad, reps: previous.reps, rir: mode === 'rir' ? previous.rir : null },
    mode,
  )
  if (currentEstimate === null || previousEstimate === null) return 'neutral'

  const delta = (currentEstimate.value - previousEstimate.value) / Math.abs(previousEstimate.value)
  if (!Number.isFinite(delta)) return 'neutral'
  if (Math.abs(delta) <= TOLERANCE) return 'same'
  return delta > 0 ? 'better' : 'worse'
}
