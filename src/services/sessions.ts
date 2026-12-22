import { repositories as defaultRepositories, type Repositories } from '@/data'
import { generateId } from '@/domain/ids'
import { localDateISO } from '@/domain/dates'
import { renumberSets } from '@/domain/volume'
import type {
  Exercise,
  RoutineDayExercise,
  SessionExercise,
  SetLog,
  SetType,
  WorkoutSession,
} from '@/domain/types'

export class ActiveSessionExistsError extends Error {
  constructor() {
    super('Ya hay una sesión en curso.')
    this.name = 'ActiveSessionExistsError'
  }
}

export class NoActiveSessionError extends Error {
  constructor() {
    super('No hay una sesión en curso.')
    this.name = 'NoActiveSessionError'
  }
}

export class SessionTemplateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SessionTemplateError'
  }
}

export interface SessionExerciseDraft extends SessionExercise {
  sets: SetLog[]
}

export interface SessionDraft {
  session: WorkoutSession
  exercises: SessionExerciseDraft[]
}

export type StartSessionInput = { dayId: string } | { free: true }

export type FinishResult =
  | { kind: 'completed'; session: WorkoutSession }
  | { kind: 'empty'; sessionId: string }

export type SessionAction =
  | { kind: 'add-set'; sessionExerciseId: string; setType: SetType }
  | { kind: 'remove-set'; setId: string }
  | { kind: 'change-set-type'; setId: string; setType: SetType }
  | { kind: 'add-exercise'; exerciseId: string }
  | { kind: 'replace-exercise'; sessionExerciseId: string; exerciseId: string }
  | { kind: 'remove-exercise'; sessionExerciseId: string }
  | { kind: 'reorder-exercises'; orderedIds: readonly string[] }

export type TemplateChange =
  | { kind: 'add'; exerciseId: string; order: number }
  | { kind: 'replace'; previousExerciseId: string; exerciseId: string; order: number }
  | { kind: 'remove'; exerciseId: string; order: number }
  | { kind: 'reorder'; orderedExerciseIds: string[] }

export type TemplateSyncMode = 'session-only' | 'also-routine' | 'cancel'

const SET_TYPE_ORDER: Record<SetType, number> = { warmup: 0, working: 1, drop: 2 }

function nowIso(): string {
  return new Date().toISOString()
}

function normalizeOrders<T extends { order: number }>(items: readonly T[]): T[] {
  return items.map((item, index) => ({ ...item, order: index + 1 }))
}

function sortExercises(items: readonly SessionExercise[]): SessionExercise[] {
  return [...items].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

function sortSets(items: readonly SetLog[]): SetLog[] {
  return [...items].sort(
    (a, b) =>
      SET_TYPE_ORDER[a.setType] - SET_TYPE_ORDER[b.setType] ||
      a.setNumber - b.setNumber ||
      a.id.localeCompare(b.id),
  )
}

function emptySet(sessionExerciseId: string, setType: SetType, setNumber: number, now: string): SetLog {
  return {
    id: generateId(),
    createdAt: now,
    updatedAt: now,
    sessionExerciseId,
    setType,
    setNumber,
    weight: null,
    reps: null,
    rir: null,
    completed: false,
    completedAt: null,
    isSample: false,
  }
}

function templateSets(sessionExerciseId: string, warmupSets: number, workingSets: number, now: string): SetLog[] {
  const sets: SetLog[] = []
  for (let index = 0; index < Math.max(0, Math.floor(warmupSets)); index += 1) {
    sets.push(emptySet(sessionExerciseId, 'warmup', sets.length + 1, now))
  }
  for (let index = 0; index < Math.max(0, Math.floor(workingSets)); index += 1) {
    sets.push(emptySet(sessionExerciseId, 'working', sets.length + 1, now))
  }
  return renumberSets(sets)
}

function sessionExerciseFrom(
  exercise: Exercise,
  sessionId: string,
  order: number,
  note: string,
  restSec: number,
  now: string,
): SessionExercise {
  return {
    id: generateId(),
    createdAt: now,
    updatedAt: now,
    sessionId,
    exerciseId: exercise.id,
    order,
    nameSnapshot: exercise.name,
    loadTypeSnapshot: exercise.loadType,
    incrementSnapshot: exercise.incrementKg,
    restSecSnapshot: restSec,
    note,
    isSample: exercise.isSample,
  }
}

export function isUsefulSet(set: SetLog): boolean {
  return set.completed === true && set.reps !== null && set.reps > 0
}

async function assertInProgress(sessionId: string, repos: Repositories): Promise<WorkoutSession> {
  const session = await repos.workoutSessions.get(sessionId)
  if (!session || session.status !== 'in_progress') throw new NoActiveSessionError()
  return session
}

export async function startSession(input: StartSessionInput, repos: Repositories = defaultRepositories): Promise<SessionDraft> {
  const now = nowIso()
  return repos.transaction(
    ['workoutSessions', 'sessionExercises', 'setLogs', 'routines', 'routineDays', 'routineDayExercises', 'exercises'],
    async () => {
      if (await repos.workoutSessions.getInProgress()) throw new ActiveSessionExistsError()
      const free = 'free' in input && input.free === true
      let dayId: string | null = null
      let dayNameSnapshot = 'Libre'
      let dayExercises: RoutineDayExercise[] = []
      if (!free) {
        const day = await repos.routineDays.get((input as { dayId: string }).dayId)
        if (!day) throw new SessionTemplateError('No se encontró el día de la rutina.')
        dayId = day.id
        dayNameSnapshot = day.name
        dayExercises = (await repos.routineDayExercises.listByDay(day.id))
          .map((item) => ({ ...item }))
          .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      }
      const session: WorkoutSession = {
        id: generateId(),
        createdAt: now,
        updatedAt: now,
        date: localDateISO(new Date()),
        status: 'in_progress',
        dayId,
        dayNameSnapshot,
        startedAt: now,
        endedAt: null,
        notes: '',
        bodyWeightKg: null,
        isSample: false,
      }
      await repos.workoutSessions.save(session)
      const exercises: SessionExerciseDraft[] = []
      for (const template of dayExercises) {
        const exercise = await repos.exercises.get(template.exerciseId)
        if (!exercise) continue
        const item = sessionExerciseFrom(
          exercise,
          session.id,
          exercises.length + 1,
          template.note || exercise.notes,
          template.restSec ?? exercise.restSec,
          now,
        )
        const sets = templateSets(item.id, template.warmupSets, template.workingSets, now)
        await repos.sessionExercises.save(item)
        await repos.setLogs.saveMany(sets)
        exercises.push({ ...item, sets })
      }
      return { session, exercises }
    },
  )
}

export async function loadSessionDetail(id: string, repos: Repositories = defaultRepositories): Promise<SessionDraft | null> {
  return repos.transaction(['workoutSessions', 'sessionExercises', 'setLogs'], async () => {
    const session = await repos.workoutSessions.get(id)
    if (!session) return null
    const exercises: SessionExerciseDraft[] = []
    for (const exercise of sortExercises(await repos.sessionExercises.listBySession(id))) {
      exercises.push({ ...exercise, sets: sortSets(await repos.setLogs.listBySessionExercise(exercise.id)) })
    }
    return { session, exercises }
  })
}

export async function getActiveSession(repos: Repositories = defaultRepositories): Promise<SessionDraft | null> {
  const active = await repos.workoutSessions.getInProgress()
  return active ? loadSessionDetail(active.id, repos) : null
}

export async function saveSessionDraft(draft: SessionDraft, repos: Repositories = defaultRepositories): Promise<void> {
  await repos.transaction(['workoutSessions', 'sessionExercises', 'setLogs'], async () => {
    const session = await assertInProgress(draft.session.id, repos)
    const now = nowIso()
    await repos.workoutSessions.save({ ...draft.session, status: session.status, updatedAt: now })
    const existingExercises = await repos.sessionExercises.listBySession(session.id)
    if (existingExercises.length > 0) {
      await repos.setLogs.deleteBySessionExercises(existingExercises.map((exercise) => exercise.id))
    }
    await repos.sessionExercises.deleteBySession(session.id)
    const exercises = normalizeOrders(draft.exercises).map((exercise) => ({
      ...exercise,
      sessionId: session.id,
      updatedAt: now,
    }))
    await repos.sessionExercises.saveMany(
      exercises.map((exercise) => ({
        id: exercise.id,
        createdAt: exercise.createdAt,
        updatedAt: exercise.updatedAt,
        sessionId: exercise.sessionId,
        exerciseId: exercise.exerciseId,
        order: exercise.order,
        nameSnapshot: exercise.nameSnapshot,
        loadTypeSnapshot: exercise.loadTypeSnapshot,
        incrementSnapshot: exercise.incrementSnapshot,
        restSecSnapshot: exercise.restSecSnapshot,
        note: exercise.note,
        isSample: exercise.isSample,
      })),
    )
    const sets = exercises.flatMap((exercise) =>
      renumberSets(exercise.sets).map((set) => ({ ...set, sessionExerciseId: exercise.id, updatedAt: now })),
    )
    await repos.setLogs.saveMany(sets)
  })
}

export async function addSet(
  sessionId: string,
  sessionExerciseId: string,
  setType: SetType,
  repos: Repositories = defaultRepositories,
): Promise<SetLog> {
  return repos.transaction(['workoutSessions', 'setLogs'], async () => {
    await assertInProgress(sessionId, repos)
    const now = nowIso()
    const existing = await repos.setLogs.listBySessionExercise(sessionExerciseId)
    const created = emptySet(sessionExerciseId, setType, existing.length + 1, now)
    const updated = renumberSets([...sortSets(existing), created])
    await repos.setLogs.saveMany(updated)
    return updated.find((set) => set.id === created.id) ?? created
  })
}

export async function removeSet(sessionId: string, setId: string, repos: Repositories = defaultRepositories): Promise<void> {
  await repos.transaction(['workoutSessions', 'setLogs'], async () => {
    await assertInProgress(sessionId, repos)
    const target = await repos.setLogs.get(setId)
    if (!target) return
    await repos.setLogs.delete(setId)
    const remaining = await repos.setLogs.listBySessionExercise(target.sessionExerciseId)
    await repos.setLogs.saveMany(renumberSets(sortSets(remaining)))
  })
}

export async function changeSetType(
  sessionId: string,
  setId: string,
  setType: SetType,
  repos: Repositories = defaultRepositories,
): Promise<SetLog | null> {
  return repos.transaction(['workoutSessions', 'setLogs'], async () => {
    await assertInProgress(sessionId, repos)
    const target = await repos.setLogs.get(setId)
    if (!target) return null
    const changed = { ...target, setType, updatedAt: nowIso() }
    const existing = (await repos.setLogs.listBySessionExercise(target.sessionExerciseId)).map((set) =>
      set.id === setId ? changed : set,
    )
    const updated = renumberSets(sortSets(existing))
    await repos.setLogs.saveMany(updated)
    return updated.find((set) => set.id === setId) ?? null
  })
}

export async function addSessionExercise(
  sessionId: string,
  exerciseId: string,
  repos: Repositories = defaultRepositories,
): Promise<SessionExerciseDraft> {
  return repos.transaction(['workoutSessions', 'sessionExercises', 'setLogs', 'exercises'], async () => {
    await assertInProgress(sessionId, repos)
    const exercise = await repos.exercises.get(exerciseId)
    if (!exercise || exercise.archived) throw new SessionTemplateError('No se encontró el ejercicio activo.')
    const now = nowIso()
    const existing = await repos.sessionExercises.listBySession(sessionId)
    const item = sessionExerciseFrom(exercise, sessionId, existing.length + 1, exercise.notes, exercise.restSec, now)
    const sets = [emptySet(item.id, 'working', 1, now)]
    await repos.sessionExercises.save(item)
    await repos.setLogs.saveMany(sets)
    return { ...item, sets }
  })
}

export async function replaceSessionExercise(
  sessionId: string,
  sessionExerciseId: string,
  exerciseId: string,
  repos: Repositories = defaultRepositories,
): Promise<SessionExerciseDraft> {
  return repos.transaction(['workoutSessions', 'sessionExercises', 'setLogs', 'exercises'], async () => {
    const session = await assertInProgress(sessionId, repos)
    const existing = await repos.sessionExercises.get(sessionExerciseId)
    if (!existing) throw new NoActiveSessionError()
    const exercise = await repos.exercises.get(exerciseId)
    if (!exercise || exercise.archived) throw new SessionTemplateError('No se encontró el ejercicio activo.')
    const now = nowIso()
    const item: SessionExercise = {
      ...sessionExerciseFrom(exercise, session.id, existing.order, exercise.notes, exercise.restSec, now),
      id: existing.id,
      createdAt: existing.createdAt,
    }
    await repos.setLogs.deleteBySessionExercises([existing.id])
    const sets = [emptySet(item.id, 'working', 1, now)]
    await repos.sessionExercises.save(item)
    await repos.setLogs.saveMany(sets)
    return { ...item, sets }
  })
}

export async function removeSessionExercise(
  sessionId: string,
  sessionExerciseId: string,
  repos: Repositories = defaultRepositories,
): Promise<void> {
  await repos.transaction(['workoutSessions', 'sessionExercises', 'setLogs'], async () => {
    await assertInProgress(sessionId, repos)
    await repos.setLogs.deleteBySessionExercises([sessionExerciseId])
    await repos.sessionExercises.delete(sessionExerciseId)
    const remaining = normalizeOrders(await repos.sessionExercises.listBySession(sessionId))
    await repos.sessionExercises.saveMany(remaining)
  })
}

export async function reorderSessionExercises(
  sessionId: string,
  orderedIds: readonly string[],
  repos: Repositories = defaultRepositories,
): Promise<void> {
  await repos.transaction(['workoutSessions', 'sessionExercises'], async () => {
    await assertInProgress(sessionId, repos)
    const existing = await repos.sessionExercises.listBySession(sessionId)
    const byId = new Map(existing.map((item) => [item.id, item]))
    const ordered: SessionExercise[] = []
    for (const id of orderedIds) {
      const item = byId.get(id)
      if (item) {
        ordered.push(item)
        byId.delete(id)
      }
    }
    for (const item of existing) {
      if (byId.has(item.id)) {
        ordered.push(item)
        byId.delete(item.id)
      }
    }
    await repos.sessionExercises.saveMany(normalizeOrders(ordered))
  })
}

export async function applySessionAction(
  sessionId: string,
  action: SessionAction,
  templateChange: TemplateChange | null,
  repos: Repositories = defaultRepositories,
): Promise<void> {
  await repos.transaction(
    ['workoutSessions', 'sessionExercises', 'setLogs', 'exercises', 'routines', 'routineDays', 'routineDayExercises'],
    async () => {
      await assertInProgress(sessionId, repos)
      switch (action.kind) {
        case 'add-set':
          await addSet(sessionId, action.sessionExerciseId, action.setType, repos)
          break
        case 'remove-set':
          await removeSet(sessionId, action.setId, repos)
          break
        case 'change-set-type':
          await changeSetType(sessionId, action.setId, action.setType, repos)
          break
        case 'add-exercise':
          await addSessionExercise(sessionId, action.exerciseId, repos)
          break
        case 'replace-exercise':
          await replaceSessionExercise(sessionId, action.sessionExerciseId, action.exerciseId, repos)
          break
        case 'remove-exercise':
          await removeSessionExercise(sessionId, action.sessionExerciseId, repos)
          break
        case 'reorder-exercises':
          await reorderSessionExercises(sessionId, action.orderedIds, repos)
          break
      }
      if (templateChange) await applyTemplateSync(sessionId, templateChange, repos)
    },
  )
}

export async function getTemplateSyncTarget(
  sessionId: string,
  repos: Repositories = defaultRepositories,
): Promise<{ dayId: string | null; available: boolean }> {
  return repos.transaction(['workoutSessions', 'routineDays'], async () => {
    const session = await repos.workoutSessions.get(sessionId)
    if (!session?.dayId) return { dayId: null, available: false }
    const day = await repos.routineDays.get(session.dayId)
    return { dayId: session.dayId, available: day !== null }
  })
}

function defaultTemplateRow(dayId: string, exerciseId: string, order: number, now: string): RoutineDayExercise {
  return {
    id: generateId(),
    createdAt: now,
    updatedAt: now,
    routineDayId: dayId,
    exerciseId,
    order,
    warmupSets: 0,
    workingSets: 3,
    repRange: { min: 8, max: 10 },
    rirTarget: { min: 1, max: 2 },
    restSec: null,
    note: '',
    isSample: false,
  }
}

async function assertActiveExercise(exerciseId: string, repos: Repositories): Promise<Exercise> {
  const exercise = await repos.exercises.get(exerciseId)
  if (!exercise || exercise.archived) throw new SessionTemplateError('No se encontró el ejercicio activo.')
  return exercise
}

function findTemplateRowIndex(rows: readonly RoutineDayExercise[], exerciseId: string, order: number): number {
  const exact = rows.findIndex((row) => row.exerciseId === exerciseId && row.order === order)
  return exact !== -1 ? exact : rows.findIndex((row) => row.exerciseId === exerciseId)
}

export async function applyTemplateSync(
  sessionId: string,
  change: TemplateChange,
  repos: Repositories = defaultRepositories,
): Promise<void> {
  await repos.transaction(['workoutSessions', 'routineDays', 'routineDayExercises', 'exercises'], async () => {
    await assertInProgress(sessionId, repos)
    const session = await repos.workoutSessions.get(sessionId)
    if (!session?.dayId) return
    const day = await repos.routineDays.get(session.dayId)
    if (!day) return
    const now = nowIso()
    const rows = (await repos.routineDayExercises.listByDay(day.id)).sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    )
    let next: RoutineDayExercise[] = rows
    if (change.kind === 'add') {
      await assertActiveExercise(change.exerciseId, repos)
      next = [...rows, defaultTemplateRow(day.id, change.exerciseId, rows.length + 1, now)]
    } else if (change.kind === 'replace') {
      await assertActiveExercise(change.exerciseId, repos)
      const index = findTemplateRowIndex(rows, change.previousExerciseId, change.order)
      if (index !== -1) {
        const target = rows[index]!
        next = rows.map((row, position) =>
          position === index
            ? { ...defaultTemplateRow(day.id, change.exerciseId, target.order, now), id: target.id, createdAt: target.createdAt, isSample: target.isSample }
            : row,
        )
      }
    } else if (change.kind === 'remove') {
      const index = findTemplateRowIndex(rows, change.exerciseId, change.order)
      if (index !== -1) {
        next = rows.filter((_, position) => position !== index)
        await repos.routineDayExercises.delete(rows[index]!.id)
      }
    } else {
      const remaining = [...rows]
      const ordered: RoutineDayExercise[] = []
      for (const exerciseId of change.orderedExerciseIds) {
        const index = remaining.findIndex((row) => row.exerciseId === exerciseId)
        if (index !== -1) ordered.push(remaining.splice(index, 1)[0]!)
      }
      next = [...ordered, ...remaining]
    }
    next = normalizeOrders(next).map((row) => ({ ...row, updatedAt: now }))
    for (const row of next) await repos.routineDayExercises.save(row)
  })
}

export async function finishSession(id: string, repos: Repositories = defaultRepositories): Promise<FinishResult> {
  return repos.transaction(['workoutSessions', 'sessionExercises', 'setLogs', 'settings'], async () => {
    const session = await assertInProgress(id, repos)
    const exercises = await repos.sessionExercises.listBySession(id)
    const allSets: SetLog[] = []
    for (const exercise of exercises) {
      allSets.push(...(await repos.setLogs.listBySessionExercise(exercise.id)))
    }
    const kept = allSets.filter(isUsefulSet)
    if (kept.length === 0) return { kind: 'empty', sessionId: id }
    const now = nowIso()
    const keptIds = new Set(kept.map((set) => set.id))
    for (const set of allSets) {
      if (!keptIds.has(set.id)) await repos.setLogs.delete(set.id)
    }
    const byExercise = new Map<string, SetLog[]>()
    for (const set of kept) {
      const list = byExercise.get(set.sessionExerciseId) ?? []
      list.push(set)
      byExercise.set(set.sessionExerciseId, list)
    }
    const remainingExercises = normalizeOrders(
      exercises.filter((exercise) => (byExercise.get(exercise.id)?.length ?? 0) > 0),
    ).map((exercise) => ({ ...exercise, updatedAt: now }))
    const removedExerciseIds = exercises.filter((exercise) => !remainingExercises.some((item) => item.id === exercise.id)).map((exercise) => exercise.id)
    for (const exerciseId of removedExerciseIds) await repos.sessionExercises.delete(exerciseId)
    await repos.sessionExercises.saveMany(remainingExercises)
    const sets = remainingExercises.flatMap((exercise) =>
      renumberSets(sortSets(byExercise.get(exercise.id) ?? [])).map((set) => ({ ...set, updatedAt: now })),
    )
    await repos.setLogs.saveMany(sets)
    const finished: WorkoutSession = { ...session, status: 'completed', endedAt: now, updatedAt: now }
    await repos.workoutSessions.save(finished)
    await repos.settings.set('restTimer', null)
    return { kind: 'completed', session: finished }
  })
}

export async function discardSession(id: string, repos: Repositories = defaultRepositories): Promise<void> {
  await repos.workoutSessions.deleteCascade(id)
  await repos.settings.set('restTimer', null)
}
