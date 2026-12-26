import { repositories as defaultRepositories, type Repositories } from '@/data'
import { isCalendarDate, localDateISO } from '@/domain/dates'
import type { CalendarDate, SessionExercise, SetLog } from '@/domain/types'
import { renumberSets } from '@/domain/volume'
import { loadSessionDetail, type SessionDraft, type SessionExerciseDraft } from './sessions'

export class HistoryValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HistoryValidationError'
  }
}

export interface HistorySessionSummary {
  id: string
  date: CalendarDate
  dayNameSnapshot: string
  notes: string
  exerciseNames: string[]
  exerciseCount: number
  setCount: number
  durationSec: number | null
}

function byDateDesc(a: { date: string; startedAt: string; id: string }, b: { date: string; startedAt: string; id: string }): number {
  return (
    (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) ||
    (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  )
}

function nowIso(): string {
  return new Date().toISOString()
}

function normalizeOrders<T extends { order: number }>(items: readonly T[]): T[] {
  return items.map((item, index) => ({ ...item, order: index + 1 }))
}

function validateDraft(draft: SessionDraft): void {
  const { session, exercises } = draft
  if (session.status !== 'completed') {
    throw new HistoryValidationError('Solo se pueden editar sesiones completadas.')
  }
  if (!isCalendarDate(session.date)) {
    throw new HistoryValidationError('La fecha de la sesión no es válida.')
  }
  if (session.date > localDateISO(new Date())) {
    throw new HistoryValidationError('No se puede asignar una fecha futura a la sesión.')
  }
  if (session.startedAt && session.endedAt) {
    const started = Date.parse(session.startedAt)
    const ended = Date.parse(session.endedAt)
    if (Number.isNaN(started) || Number.isNaN(ended)) {
      throw new HistoryValidationError('Los horarios de la sesión no son válidos.')
    }
    if (ended < started) {
      throw new HistoryValidationError('La hora de fin no puede ser anterior a la hora de inicio.')
    }
  }

  for (const exercise of exercises) {
    for (const set of exercise.sets) {
      if (set.weight !== null && !Number.isFinite(set.weight)) {
        throw new HistoryValidationError('El peso de una serie no es válido.')
      }
      if (set.reps !== null && (!Number.isInteger(set.reps) || set.reps < 0)) {
        throw new HistoryValidationError('Las repeticiones deben ser un número entero ≥ 0.')
      }
      if (set.rir !== null && (!Number.isInteger(set.rir) || set.rir < 0)) {
        throw new HistoryValidationError('El RIR debe ser un número entero ≥ 0.')
      }
      if (set.completedAt !== null && Number.isNaN(Date.parse(set.completedAt))) {
        throw new HistoryValidationError('La marca de tiempo de una serie no es válida.')
      }
    }
  }
}

export async function listHistorySessions(
  repos: Repositories = defaultRepositories,
): Promise<HistorySessionSummary[]> {
  const sessions = (await repos.workoutSessions.list())
    .filter((session) => session.status === 'completed')
    .sort(byDateDesc)
  const summaries: HistorySessionSummary[] = []
  for (const session of sessions) {
    const exercises = await repos.sessionExercises.listBySession(session.id)
    let setCount = 0
    for (const exercise of exercises) {
      setCount += (await repos.setLogs.listBySessionExercise(exercise.id)).length
    }
    const durationSec =
      session.startedAt && session.endedAt
        ? Math.max(0, Math.floor((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000))
        : null
    summaries.push({
      id: session.id,
      date: session.date,
      dayNameSnapshot: session.dayNameSnapshot,
      notes: session.notes,
      exerciseNames: exercises.map((exercise) => exercise.nameSnapshot),
      exerciseCount: exercises.length,
      setCount,
      durationSec,
    })
  }
  return summaries
}

export async function loadCompletedSession(
  id: string,
  repos: Repositories = defaultRepositories,
): Promise<SessionDraft | null> {
  const draft = await loadSessionDetail(id, repos)
  return draft !== null && draft.session.status === 'completed' ? draft : null
}

function preservedExercise(existing: SessionExercise, draft: SessionExerciseDraft, now: string): SessionExercise {
  return {
    ...existing,
    order: draft.order,
    note: draft.note,
    updatedAt: now,
  }
}

function preservedSet(existing: SetLog | undefined, draft: SetLog, sessionExerciseId: string, now: string): SetLog {
  const completedAt = draft.completed
    ? (draft.completedAt ?? existing?.completedAt ?? now)
    : null
  return {
    id: existing?.id ?? draft.id,
    createdAt: existing?.createdAt ?? draft.createdAt,
    updatedAt: now,
    sessionExerciseId,
    setType: draft.setType,
    setNumber: draft.setNumber,
    weight: draft.weight,
    reps: draft.reps,
    rir: draft.rir,
    completed: draft.completed,
    completedAt,
    isSample: existing?.isSample ?? draft.isSample,
  }
}

export async function updateCompletedSession(
  draft: SessionDraft,
  repos: Repositories = defaultRepositories,
): Promise<SessionDraft> {
  validateDraft(draft)

  await repos.transaction(['workoutSessions', 'sessionExercises', 'setLogs'], async () => {
    const existingSession = await repos.workoutSessions.get(draft.session.id)
    if (!existingSession || existingSession.status !== 'completed') {
      throw new HistoryValidationError('No se encontró la sesión completada.')
    }
    const now = nowIso()
    const existingExercises = await repos.sessionExercises.listBySession(existingSession.id)
    const exercisesById = new Map(existingExercises.map((item) => [item.id, item]))
    const draftExerciseIds = new Set(draft.exercises.map((item) => item.id))

    for (const exercise of draft.exercises) {
      if (!exercisesById.has(exercise.id)) {
        throw new HistoryValidationError('No se pueden agregar ejercicios nuevos a una sesión completada.')
      }
    }

    const removedExerciseIds = existingExercises
      .filter((item) => !draftExerciseIds.has(item.id))
      .map((item) => item.id)
    if (removedExerciseIds.length > 0) {
      await repos.setLogs.deleteBySessionExercises(removedExerciseIds)
      for (const id of removedExerciseIds) await repos.sessionExercises.delete(id)
    }

    const exercises = normalizeOrders(draft.exercises)
    await repos.sessionExercises.saveMany(
      exercises.map((item) => {
        const existing = exercisesById.get(item.id)
        if (!existing) {
          throw new HistoryValidationError('No se encontró el ejercicio de la sesión.')
        }
        return preservedExercise(existing, item, now)
      }),
    )

    const allSets: SetLog[] = []
    for (const exercise of exercises) {
      const existingSets = await repos.setLogs.listBySessionExercise(exercise.id)
      const existingById = new Map(existingSets.map((set) => [set.id, set]))
      const draftSetIds = new Set(exercise.sets.map((set) => set.id))
      for (const existingSet of existingSets) {
        if (!draftSetIds.has(existingSet.id)) await repos.setLogs.delete(existingSet.id)
      }
      const updated = renumberSets(exercise.sets).map((set) =>
        preservedSet(existingById.get(set.id), set, exercise.id, now),
      )
      allSets.push(...updated)
    }
    await repos.setLogs.saveMany(allSets)

    await repos.workoutSessions.save({
      ...existingSession,
      date: draft.session.date,
      notes: draft.session.notes,
      updatedAt: now,
    })
  })

  const updated = await loadCompletedSession(draft.session.id, repos)
  if (!updated) throw new HistoryValidationError('No se encontró la sesión actualizada.')
  return updated
}

export async function deleteCompletedSession(
  id: string,
  repos: Repositories = defaultRepositories,
): Promise<void> {
  const session = await repos.workoutSessions.get(id)
  if (!session || session.status !== 'completed') {
    throw new HistoryValidationError('Solo se pueden borrar sesiones completadas.')
  }
  await repos.workoutSessions.deleteCascade(id)
}
