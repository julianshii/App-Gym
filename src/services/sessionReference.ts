import { repositories as defaultRepositories, type Repositories } from '@/data'
import { compareSets } from '@/domain/compare'
import { nearestBodyWeight } from '@/domain/bodyWeight'
import { LOAD_TYPE_LABELS, formatLoadUnit } from '@/domain/labels'
import { formatNumber } from '@/domain/numbers'
import type { CalendarDate, ComparisonResult, LoadType, SetLog, SetType } from '@/domain/types'
import { isUsefulSet } from '@/services/sessions'

export interface LastTimeReference {
  sessionId: string
  date: CalendarDate
  dayNameSnapshot: string
  loadTypeSnapshot: LoadType
  sets: SetLog[]
}

export async function resolveSessionBodyWeightKg(
  date: CalendarDate,
  repos: Repositories = defaultRepositories,
): Promise<number | null> {
  const logs = await repos.bodyWeightLogs.listDescending()
  return nearestBodyWeight(logs, date)?.log.weightKg ?? null
}

export async function getLastTimeReference(
  exerciseId: string,
  activeSessionId: string,
  repos: Repositories = defaultRepositories,
): Promise<LastTimeReference | null> {
  const session = await repos.workoutSessions.getLastCompletedByExercise(exerciseId, activeSessionId)
  if (!session) return null

  const entries = (await repos.sessionExercises.listBySession(session.id))
    .filter((item) => item.exerciseId === exerciseId)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  const entry = entries[0]
  if (!entry) return null

  const sets = (await repos.setLogs.listBySessionExercise(entry.id)).filter(isUsefulSet)
  if (sets.length === 0) return null

  return {
    sessionId: session.id,
    date: session.date,
    dayNameSnapshot: session.dayNameSnapshot,
    loadTypeSnapshot: entry.loadTypeSnapshot,
    sets,
  }
}

export function matchSetReference(
  sets: readonly SetLog[],
  setType: SetType,
  setNumber: number,
): SetLog | null {
  return sets.find((set) => set.setType === setType && set.setNumber === setNumber) ?? null
}

export function compareWithReference(
  current: SetLog,
  reference: LastTimeReference | null,
  loadType: LoadType,
  bodyWeightKg: number | null,
): ComparisonResult {
  if (!reference) return 'neutral'
  if (reference.loadTypeSnapshot !== loadType) return 'neutral'
  const previous = matchSetReference(reference.sets, current.setType, current.setNumber)
  if (!previous || !isUsefulSet(current)) return 'neutral'
  return compareSets(current, previous, { loadType, bodyWeightKg })
}

export function formatSetReferenceText(
  set: SetLog,
  referenceLoadType: LoadType,
  loadTypeChanged = false,
): string {
  const isBodyWeight = referenceLoadType === 'peso_corporal_mas_lastre'
  let weightText = '—'
  if (set.weight === null) {
    weightText = isBodyWeight ? 'PC' : '—'
  } else if (referenceLoadType === 'ladrillos') {
    weightText = `${formatNumber(set.weight)} ${formatLoadUnit('ladrillos', set.weight)}`
  } else {
    weightText = `${formatNumber(set.weight)} kg`
  }
  const repsText = set.reps === null ? '—' : formatNumber(set.reps)
  const rirText = set.rir === null ? '—' : formatNumber(set.rir)
  const text = `${weightText} × ${repsText} @ RIR ${rirText}`
  return loadTypeChanged ? `${text} · ${LOAD_TYPE_LABELS[referenceLoadType]}` : text
}
