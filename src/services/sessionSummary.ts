import { repositories as defaultRepositories, type Repositories } from '@/data'
import { nearestBodyWeight } from '@/domain/bodyWeight'
import { compareCalendarDates, formatCalendarDate } from '@/domain/dates'
import { formatLoadValue } from '@/domain/labels'
import { formatNumber } from '@/domain/numbers'
import { detectNewPRs, type PRSetInput } from '@/domain/prs'
import type { BodyWeightLog, CalendarDate, LoadType, PRKind, WorkoutSession } from '@/domain/types'
import { sessionVolume, setVolume } from '@/domain/volume'
import { formatDuration } from '@/composables/useSessionClock'
import { upsertBodyWeight } from '@/services/bodyWeight'

export interface SummaryPRItem {
  exerciseId: string
  exerciseName: string
  kind: PRKind
  value: number
  weight: number | null
  reps: number | null
  date: CalendarDate
  loadType: LoadType
}

export interface SessionSummaryData {
  session: WorkoutSession
  durationSec: number
  completedSets: number
  totalVolume: number
  omittedVolumeSets: number
  hasDumbbellSets: boolean
  hasLadrillosSets: boolean
  hasKgVolumeSets: boolean
  newPRs: SummaryPRItem[]
  todayBodyWeight: BodyWeightLog | null
}

const PR_KIND_LABELS: Record<PRKind, string> = {
  weight: 'Mayor peso',
  e1rm: 'Mayor e1RM',
  setVolume: 'Mayor volumen en serie',
  maxRepsAtWeight: 'Más reps por peso',
}

export function getPrKindLabel(kind: PRKind): string {
  return PR_KIND_LABELS[kind]
}

function prGroupKey(exerciseId: string, loadType: LoadType): string {
  // Comparar PRs solo dentro del mismo loadType (evita mezclar kg con ladrillos si el ejercicio cambió de tipo).
  return `${exerciseId}|${loadType}`
}

function isBeforeSession(candidate: WorkoutSession, current: WorkoutSession): boolean {
  const dateDiff = compareCalendarDates(candidate.date, current.date)
  if (dateDiff < 0) return true
  if (dateDiff > 0) return false
  const candidateTime = Date.parse(candidate.endedAt ?? candidate.startedAt)
  const currentTime = Date.parse(current.endedAt ?? current.startedAt)
  if (!Number.isFinite(candidateTime) || !Number.isFinite(currentTime)) return false
  return candidateTime < currentTime
}

export async function buildSessionSummary(
  sessionId: string,
  repos: Repositories = defaultRepositories,
): Promise<SessionSummaryData | null> {
  const session = await repos.workoutSessions.get(sessionId)
  if (!session || session.status !== 'completed') return null

  const [bwLogs, exercises, todayBodyWeight] = await Promise.all([
    repos.bodyWeightLogs.listDescending(),
    repos.sessionExercises.listBySession(session.id),
    repos.bodyWeightLogs.getByDate(session.date),
  ])

  const sessionBwKg = nearestBodyWeight(bwLogs, session.date)?.log.weightKg ?? null
  const exerciseNames = new Map<string, string>()
  const currentVolumeInputs = []
  const currentByGroup = new Map<string, PRSetInput[]>()
  let completedSets = 0
  let hasDumbbellSets = false
  let hasLadrillosSets = false
  let hasKgVolumeSets = false

  for (const exercise of exercises) {
    const key = prGroupKey(exercise.exerciseId, exercise.loadTypeSnapshot)
    exerciseNames.set(exercise.exerciseId, exercise.nameSnapshot)
    const sets = await repos.setLogs.listBySessionExercise(exercise.id)
    for (const set of sets) {
      if (set.completed && set.reps !== null && set.reps > 0) {
        completedSets += 1
      }
      currentVolumeInputs.push({
        set,
        loadType: exercise.loadTypeSnapshot,
        bodyWeightKg: sessionBwKg,
      })
      if (exercise.loadTypeSnapshot === 'ladrillos' && set.completed && set.setType !== 'warmup') {
        hasLadrillosSets = true
      }
      const vol = setVolume(set, exercise.loadTypeSnapshot, sessionBwKg)
      if (vol !== null) {
        hasKgVolumeSets = true
        if (exercise.loadTypeSnapshot === 'por_mancuerna') hasDumbbellSets = true
      }
      const list = currentByGroup.get(key) ?? []
      list.push({
        set,
        exerciseId: exercise.exerciseId,
        sessionId: session.id,
        date: session.date,
        loadType: exercise.loadTypeSnapshot,
        bodyWeightKg: sessionBwKg,
      })
      currentByGroup.set(key, list)
    }
  }

  const volume = sessionVolume(currentVolumeInputs)
  const uniqueExerciseIds = [...new Set(exercises.map((exercise) => exercise.exerciseId))]
  const previousSessionMap = new Map<string, WorkoutSession>()

  for (const exerciseId of uniqueExerciseIds) {
    const completed = await repos.workoutSessions.listCompletedByExercise(exerciseId)
    for (const prev of completed) {
      if (prev.id !== session.id && isBeforeSession(prev, session)) {
        previousSessionMap.set(prev.id, prev)
      }
    }
  }

  const previousByGroup = new Map<string, PRSetInput[]>()

  for (const prevSession of previousSessionMap.values()) {
    const prevBwKg = nearestBodyWeight(bwLogs, prevSession.date)?.log.weightKg ?? null
    const prevExercises = await repos.sessionExercises.listBySession(prevSession.id)
    for (const prevExercise of prevExercises) {
      const key = prGroupKey(prevExercise.exerciseId, prevExercise.loadTypeSnapshot)
      if (!currentByGroup.has(key)) continue
      const prevSets = await repos.setLogs.listBySessionExercise(prevExercise.id)
      const list = previousByGroup.get(key) ?? []
      for (const prevSet of prevSets) {
        list.push({
          set: prevSet,
          exerciseId: prevExercise.exerciseId,
          sessionId: prevSession.id,
          date: prevSession.date,
          loadType: prevExercise.loadTypeSnapshot,
          bodyWeightKg: prevBwKg,
        })
      }
      previousByGroup.set(key, list)
    }
  }

  const newPRs: SummaryPRItem[] = []
  for (const [key, currentInputs] of currentByGroup.entries()) {
    const detected = detectNewPRs(currentInputs, previousByGroup.get(key) ?? [], 'rir')
    for (const result of detected) {
      const loadType = currentInputs[0]?.loadType ?? 'total'
      newPRs.push({
        exerciseId: result.exerciseId,
        exerciseName: exerciseNames.get(result.exerciseId) ?? 'Ejercicio',
        kind: result.kind,
        value: result.value,
        weight: result.weight,
        reps: result.reps,
        date: result.date,
        loadType,
      })
    }
  }

  const durationSec = session.endedAt
    ? Math.max(0, Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000))
    : 0

  return {
    session,
    durationSec,
    completedSets,
    totalVolume: volume.total,
    omittedVolumeSets: volume.omittedSets,
    hasDumbbellSets,
    hasLadrillosSets,
    hasKgVolumeSets,
    newPRs,
    todayBodyWeight,
  }
}

export async function upsertTodayBodyWeight(
  date: CalendarDate,
  weightKg: number,
  repos: Repositories = defaultRepositories,
): Promise<BodyWeightLog> {
  return upsertBodyWeight({ date, weightKg }, repos)
}

export function formatPrValue(
  pr: Pick<SummaryPRItem, 'kind' | 'value' | 'weight'>,
  loadType: LoadType = 'total',
): string {
  if (pr.kind === 'maxRepsAtWeight') {
    const weightText = pr.weight === null ? '—' : formatLoadValue(loadType, pr.weight)
    return `${formatNumber(pr.value)} reps con ${weightText}`
  }
  if (pr.kind === 'setVolume') {
    return `${formatNumber(Math.round(pr.value))} kg`
  }
  if (loadType === 'ladrillos') return formatLoadValue('ladrillos', pr.value)
  return `${formatNumber(Number(pr.value.toFixed(1)))} kg`
}

export function formatSummaryShareText(summary: SessionSummaryData): string {
  const lines = [
    `GymTracker — ${summary.session.dayNameSnapshot}`,
    `Fecha: ${formatCalendarDate(summary.session.date)}`,
    `Duración: ${formatDuration(summary.durationSec * 1000)}`,
    `Series completadas: ${summary.completedSets}`,
  ]
  if (summary.hasKgVolumeSets || !summary.hasLadrillosSets) {
    const mixedNote = summary.hasLadrillosSets ? ' (solo series en kg; excluye ladrillos)' : ''
    const dbNote = summary.hasDumbbellSets ? ' (cuenta 2 mancuernas)' : ''
    lines.push(`Tonelaje total: ${formatNumber(Math.round(summary.totalVolume))} kg${dbNote}${mixedNote}`)
  } else {
    lines.push('Tonelaje total: No aplica (ladrillos)')
  }
  if (summary.omittedVolumeSets > 0) {
    lines.push(`Series omitidas del tonelaje: ${summary.omittedVolumeSets}`)
  }
  if (summary.newPRs.length > 0) {
    lines.push('', 'Nuevos PRs:')
    for (const pr of summary.newPRs) {
      lines.push(`- ${pr.exerciseName}: ${PR_KIND_LABELS[pr.kind]} (${formatPrValue(pr, pr.loadType)})`)
    }
  }
  return lines.join('\n')
}
