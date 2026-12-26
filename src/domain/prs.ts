import { compareCalendarDates } from './dates'
import { e1rm, effectiveLoad } from './load'
import type { CalendarDate, E1rmMode, LoadType, PRKind, SetLog } from './types'
import { setVolume } from './volume'

export interface PRSetInput {
  set: SetLog
  exerciseId: string
  sessionId: string
  date: CalendarDate
  loadType: LoadType
  bodyWeightKg: number | null
}

export interface PRResult {
  exerciseId: string
  sessionId: string
  date: CalendarDate
  setLogId: string
  kind: PRKind
  value: number
  weight: number | null
  reps: number | null
}

const KIND_ORDER: Record<PRKind, number> = {
  weight: 0,
  e1rm: 1,
  setVolume: 2,
  maxRepsAtWeight: 3,
}

function prKey(exerciseId: string, kind: PRKind, weight: number | null): string {
  return `${exerciseId}|${kind}|${weight === null ? 'null' : String(weight)}`
}

function resultKey(result: PRResult): string {
  return prKey(result.exerciseId, result.kind, result.kind === 'maxRepsAtWeight' ? result.weight : null)
}

function consider(
  best: Map<string, PRResult>,
  input: PRSetInput,
  kind: PRKind,
  value: number,
  weight: number | null,
): void {
  const key = prKey(input.exerciseId, kind, kind === 'maxRepsAtWeight' ? weight : null)
  const existing = best.get(key)
  if (existing !== undefined && existing.value >= value) return

  best.set(key, {
    exerciseId: input.exerciseId,
    sessionId: input.sessionId,
    date: input.date,
    setLogId: input.set.id,
    kind,
    value,
    weight,
    reps: input.set.reps,
  })
}

export function findPRs(sets: readonly PRSetInput[], mode: E1rmMode = 'rir'): PRResult[] {
  const best = new Map<string, PRResult>()
  const sorted = [...sets].sort(
    (a, b) =>
      compareCalendarDates(a.date, b.date) ||
      a.set.setNumber - b.set.setNumber ||
      (a.set.id < b.set.id ? -1 : a.set.id > b.set.id ? 1 : 0),
  )

  for (const input of sorted) {
    const { set } = input
    if (!set.completed || set.setType === 'warmup') continue
    if (set.weight === null || set.reps === null) continue
    if (!Number.isFinite(set.weight) || !Number.isFinite(set.reps) || set.reps <= 0) continue

    // Ladrillos: unidad propia (no kg). Solo PR de carga (cantidad) y reps-por-carga.
    if (input.loadType === 'ladrillos') {
      consider(best, input, 'weight', set.weight, set.weight)
      consider(best, input, 'maxRepsAtWeight', set.reps, set.weight)
      continue
    }

    consider(best, input, 'weight', set.weight, set.weight)

    const load = effectiveLoad(input.loadType, set.weight, input.bodyWeightKg)
    if (load !== null && load > 0) {
      const estimate = e1rm(
        { load, reps: set.reps, rir: mode === 'rir' ? set.rir : null },
        mode,
      )
      if (estimate !== null) consider(best, input, 'e1rm', estimate.value, set.weight)

      const volume = setVolume(set, input.loadType, input.bodyWeightKg)
      if (volume !== null) consider(best, input, 'setVolume', volume, set.weight)
    }

    consider(best, input, 'maxRepsAtWeight', set.reps, set.weight)
  }

  return [...best.values()].sort(
    (a, b) =>
      (a.exerciseId < b.exerciseId ? -1 : a.exerciseId > b.exerciseId ? 1 : 0) ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      (a.weight ?? 0) - (b.weight ?? 0),
  )
}

export function detectNewPRs(
  current: readonly PRSetInput[],
  previous: readonly PRSetInput[],
  mode: E1rmMode = 'rir',
): PRResult[] {
  const previousBest = new Map(findPRs(previous, mode).map((result) => [resultKey(result), result]))

  return findPRs(current, mode).filter((result) => {
    const old = previousBest.get(resultKey(result))
    return old === undefined || result.value > old.value
  })
}
