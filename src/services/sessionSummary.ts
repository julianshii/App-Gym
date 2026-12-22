import { repositories as defaultRepositories, type Repositories } from '@/data'
import { nearestBodyWeight } from '@/domain/bodyWeight'
import { compareCalendarDates, formatCalendarDate } from '@/domain/dates'
import { generateId } from '@/domain/ids'
import { formatNumber } from '@/domain/numbers'
import { detectNewPRs, type PRSetInput } from '@/domain/prs'
import type { BodyWeightLog, CalendarDate, LoadType, PRKind, WorkoutSession } from '@/domain/types'
import { sessionVolume, setVolume } from '@/domain/volume'
import { formatDuration } from '@/composables/useSessionClock'

export interface SummaryPRItem {
  exerciseId: string
  exerciseName: string
  kind: PRKind
  value: number
  weight: number | null
  reps: number | null
  date: CalendarDate
}

export interface SessionSummaryData {
  session: WorkoutSession
  durationSec: number
  completedSets: number
  totalVolume: number
  omittedVolumeSets: number
  hasDumbbellSets: boolean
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
      if (
        exercise.loadTypeSnapshot === 'por_mancuerna' &&
        setVolume(set, exercise.loadTypeSnapshot, sessionBwKg) !== null
      ) {
        hasDumbbellSets = true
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
      newPRs.push({
        exerciseId: result.exerciseId,
        exerciseName: exerciseNames.get(result.exerciseId) ?? 'Ejercicio',
        kind: result.kind,
        value: result.value,
        weight: result.weight,
        reps: result.reps,
        date: result.date,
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
    newPRs,
    todayBodyWeight,
  }
}

export async function upsertTodayBodyWeight(
  date: CalendarDate,
  weightKg: number,
  repos: Repositories = defaultRepositories,
): Promise<BodyWeightLog> {
  if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 500) {
    throw new Error('Ingresá un peso corporal entre 20 y 500 kg.')
  }
  const now = new Date().toISOString()
  return repos.bodyWeightLogs.upsertByDate({
    id: generateId(),
    createdAt: now,
    updatedAt: now,
    date,
    weightKg,
    note: '',
    isSample: false,
  })
}

export function formatPrValue(pr: SummaryPRItem): string {
  if (pr.kind === 'maxRepsAtWeight') {
    const weightText = pr.weight === null ? '—' : `${formatNumber(pr.weight)} kg`
    return `${formatNumber(pr.value)} reps con ${weightText}`
  }
  if (pr.kind === 'setVolume') {
    return `${formatNumber(Math.round(pr.value))} kg`
  }
  return `${formatNumber(Number(pr.value.toFixed(1)))} kg`
}

export function formatSummaryShareText(summary: SessionSummaryData): string {
  const lines = [
    `GymTracker — ${summary.session.dayNameSnapshot}`,
    `Fecha: ${formatCalendarDate(summary.session.date)}`,
    `Duración: ${formatDuration(summary.durationSec * 1000)}`,
    `Series completadas: ${summary.completedSets}`,
    `Tonelaje total: ${formatNumber(Math.round(summary.totalVolume))} kg${summary.hasDumbbellSets ? ' (cuenta 2 mancuernas)' : ''}`,
  ]
  if (summary.omittedVolumeSets > 0) {
    lines.push(`Series omitidas del tonelaje: ${summary.omittedVolumeSets}`)
  }
  if (summary.newPRs.length > 0) {
    lines.push('', 'Nuevos PRs:')
    for (const pr of summary.newPRs) {
      lines.push(`- ${pr.exerciseName}: ${PR_KIND_LABELS[pr.kind]} (${formatPrValue(pr)})`)
    }
  }
  return lines.join('\n')
}
