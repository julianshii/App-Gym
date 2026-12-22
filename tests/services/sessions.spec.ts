import { beforeEach, describe, expect, it, vi } from 'vitest'
import { repositories } from '@/data'
import { db } from '@/data/db'
import { AUTOSAVE_DEBOUNCE_MS, SessionWriter } from '@/services/sessionWriter'
import {
  ActiveSessionExistsError,
  addSessionExercise,
  addSet,
  applySessionAction,
  applyTemplateSync,
  changeSetType,
  discardSession,
  finishSession,
  getActiveSession,
  loadSessionDetail,
  NoActiveSessionError,
  removeSessionExercise,
  removeSet,
  saveSessionDraft,
  SessionTemplateError,
  startSession,
} from '@/services/sessions'
import { getActiveRoutine, setActiveRoutine } from '@/services/settings'
import { exercise, inProgressSession, routine, routineDay, routineDayExercise } from '../data/factories'

async function clearDatabase(): Promise<void> {
  await Promise.all([
    db.exercises.clear(),
    db.routines.clear(),
    db.routineDays.clear(),
    db.routineDayExercises.clear(),
    db.workoutSessions.clear(),
    db.sessionExercises.clear(),
    db.setLogs.clear(),
    db.bodyWeightLogs.clear(),
    db.settings.clear(),
  ])
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function seedTemplateSession(): Promise<string> {
  await repositories.exercises.save(exercise({ id: 'ex-1', name: 'Press' }))
  await repositories.exercises.save(exercise({ id: 'ex-2', name: 'Remo' }))
  await repositories.exercises.save(exercise({ id: 'ex-3', name: 'Apertura' }))
  await repositories.routines.save(routine({ id: 'r-1', name: 'Pecho' }))
  await repositories.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1', name: 'Pecho A' }))
  await repositories.routineDayExercises.save(routineDayExercise({ id: 'rde-1', routineDayId: 'd-1', exerciseId: 'ex-1', order: 1, note: 'objetivo 1' }))
  await repositories.routineDayExercises.save(routineDayExercise({ id: 'rde-2', routineDayId: 'd-1', exerciseId: 'ex-2', order: 2, note: 'objetivo 2' }))
  const draft = await startSession({ dayId: 'd-1' })
  return draft.session.id
}

async function templateRows(): Promise<Array<{ exerciseId: string; order: number; note: string }>> {
  const rows = await repositories.routineDayExercises.listByDay('d-1')
  return rows
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
    .map((row) => ({ exerciseId: row.exerciseId, order: row.order, note: row.note }))
}

describe('sessions service', () => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    await clearDatabase()
  })

  it('starts a session from a day with exercise snapshots and precreated sets', async () => {
    const ex = exercise({ id: 'ex-1', name: 'Press banca', loadType: 'por_mancuerna', incrementKg: 2.5, restSec: 90, notes: 'nota base' })
    const ex2 = exercise({ id: 'ex-2', name: 'Apertura', restSec: 60 })
    await repositories.exercises.save(ex)
    await repositories.exercises.save(ex2)
    await repositories.routines.save(routine({ id: 'r-1', name: 'Pecho' }))
    await repositories.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1', name: 'Pecho A' }))
    await repositories.routineDayExercises.save(routineDayExercise({ id: 'rde-1', routineDayId: 'd-1', exerciseId: ex.id, order: 1, warmupSets: 2, workingSets: 3, restSec: 150, note: 'controlado' }))
    await repositories.routineDayExercises.save(routineDayExercise({ id: 'rde-2', routineDayId: 'd-1', exerciseId: ex2.id, order: 2, warmupSets: 0, workingSets: 2, restSec: null, note: '' }))

    const draft = await startSession({ dayId: 'd-1' })

    expect(draft.session.status).toBe('in_progress')
    expect(draft.session.dayNameSnapshot).toBe('Pecho A')
    expect(draft.session.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(draft.exercises).toHaveLength(2)
    const first = draft.exercises[0]!
    const second = draft.exercises[1]!
    expect(first).toMatchObject({
      exerciseId: 'ex-1',
      nameSnapshot: 'Press banca',
      loadTypeSnapshot: 'por_mancuerna',
      incrementSnapshot: 2.5,
      restSecSnapshot: 150,
      note: 'controlado',
      order: 1,
    })
    expect(second).toMatchObject({ exerciseId: 'ex-2', restSecSnapshot: 60, note: '' })
    expect(first.sets.map((s) => `${s.setType}:${s.setNumber}`)).toEqual(['warmup:1', 'warmup:2', 'working:1', 'working:2', 'working:3'])
    expect(first.sets.every((s) => s.weight === null && s.reps === null && s.rir === null && s.completed === false)).toBe(true)
  })

  it('blocks a second active session', async () => {
    await repositories.workoutSessions.save(inProgressSession({ id: 's1' }))
    await expect(startSession({ free: true })).rejects.toBeInstanceOf(ActiveSessionExistsError)
  })

  it('keeps a single active session when starts race', async () => {
    const results = await Promise.allSettled([startSession({ free: true }), startSession({ free: true })])
    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    const sessions = await repositories.workoutSessions.list()
    expect(sessions.filter((s) => s.status === 'in_progress')).toHaveLength(1)
  })

  it('autosave draft preserves ids and rest timer survives reload', async () => {
    await repositories.settings.set('restTimer', {
      startedAt: '2026-01-10T10:00:00.000Z',
      endsAt: '2026-01-10T10:01:30.000Z',
      durationSec: 90,
      sessionExerciseId: 'se-1',
    })
    const draft = await startSession({ free: true })
    const added = await addSessionExercise(draft.session.id, (await seedExercise()).id)
    draft.exercises.push(added)
    draft.session.notes = 'nota'
    const exDraft = draft.exercises[0]!
    const setDraft = exDraft.sets[0]!
    exDraft.note = 'nota ej'
    setDraft.weight = 60
    setDraft.reps = 8
    setDraft.rir = 2
    setDraft.completed = true
    setDraft.completedAt = '2026-01-10T10:05:00.000Z'

    await saveSessionDraft(draft)
    const loaded = await getActiveSession()
    const loadedSet = loaded?.exercises[0]?.sets[0]

    expect(loaded?.session.notes).toBe('nota')
    expect(loaded?.session.id).toBe(draft.session.id)
    expect(loaded?.exercises[0]?.id).toBe(draft.exercises[0]?.id)
    expect(loadedSet?.id).toBe(setDraft.id)
    expect(loadedSet).toMatchObject({ weight: 60, reps: 8, rir: 2, completed: true })
    expect(await repositories.settings.get('restTimer')).not.toBeNull()
  })

  it('saveSessionDraft deletes sets removed from the draft', async () => {
    const draft = await startSession({ free: true })
    const se = await addSessionExercise(draft.session.id, (await seedExercise()).id)
    expect(await repositories.setLogs.listBySessionExercise(se.id)).toHaveLength(1)
    const current = (await loadSessionDetail(draft.session.id))!
    await saveSessionDraft({ ...current, exercises: current.exercises.map((item) => ({ ...item, sets: [] })) })
    expect(await repositories.setLogs.listBySessionExercise(se.id)).toHaveLength(0)
  })

  it('renumbers sets per type after add, remove and type change', async () => {
    const draft = await startSession({ free: true })
    const exId = (await seedExercise()).id
    const se = await addSessionExercise(draft.session.id, exId)
    await addSet(draft.session.id, se.id, 'working')
    await addSet(draft.session.id, se.id, 'warmup')
    let loaded = await loadSessionDetail(draft.session.id)
    const sets = loaded!.exercises.find((e) => e.id === se.id)!.sets
    expect(sets.filter((s) => s.setType === 'warmup').map((s) => s.setNumber)).toEqual([1])
    expect(sets.filter((s) => s.setType === 'working').map((s) => s.setNumber)).toEqual([1, 2])
    const toChange = sets.find((s) => s.setType === 'working' && s.setNumber === 1)!
    await changeSetType(draft.session.id, toChange.id, 'drop')
    loaded = await loadSessionDetail(draft.session.id)
    const after = loaded!.exercises.find((e) => e.id === se.id)!.sets
    expect(after.filter((s) => s.setType === 'working').map((s) => s.setNumber)).toEqual([1])
    expect(after.filter((s) => s.setType === 'drop').map((s) => s.setNumber)).toEqual([1])
    await removeSet(draft.session.id, after.find((s) => s.setType === 'warmup')!.id)
    loaded = await loadSessionDetail(draft.session.id)
    expect(loaded!.exercises.find((e) => e.id === se.id)!.sets.filter((s) => s.setType === 'warmup')).toHaveLength(0)
  })

  it('finish cleans invalid sets, reorders, completes and clears rest timer', async () => {
    await repositories.settings.set('restTimer', {
      startedAt: '2026-01-10T10:00:00.000Z',
      endsAt: '2026-01-10T10:01:30.000Z',
      durationSec: 90,
      sessionExerciseId: 'se-1',
    })
    const draft = await startSession({ free: true })
    const ex1 = await seedExercise('ex-1', 'Press')
    const ex2 = await seedExercise('ex-2', 'Remo')
    const se1 = await addSessionExercise(draft.session.id, ex1.id)
    const se2 = await addSessionExercise(draft.session.id, ex2.id)
    const detail = await loadSessionDetail(draft.session.id)
    const se1set = detail!.exercises.find((e) => e.id === se1.id)!.sets[0]!
    const se2set = detail!.exercises.find((e) => e.id === se2.id)!.sets[0]!
    await repositories.setLogs.save({ ...se1set, weight: 80, reps: 8, rir: 1, completed: true, completedAt: '2026-01-10T10:10:00.000Z' })
    await repositories.setLogs.save({ ...se2set, weight: 50, reps: 0, completed: true, completedAt: '2026-01-10T10:11:00.000Z' })
    const result = await finishSession(draft.session.id)
    expect(result.kind).toBe('completed')
    const final = await loadSessionDetail(draft.session.id)
    expect(final?.session.status).toBe('completed')
    expect(final?.session.endedAt).toBeTruthy()
    expect(final?.exercises).toHaveLength(1)
    expect(final?.exercises[0]?.id).toBe(se1.id)
    expect(final?.exercises[0]?.sets).toHaveLength(1)
    expect(await repositories.settings.get('restTimer')).toBeNull()
  })

  it('finish renumbers exercise order and setNumber across multiple exercises', async () => {
    const draft = await startSession({ free: true })
    const ex1 = await seedExercise('ex-1', 'Press')
    const ex2 = await seedExercise('ex-2', 'Remo')
    const se1 = await addSessionExercise(draft.session.id, ex1.id)
    const se2 = await addSessionExercise(draft.session.id, ex2.id)
    await addSet(draft.session.id, se2.id, 'working')
    await removeSessionExercise(draft.session.id, se1.id)
    const detail = (await loadSessionDetail(draft.session.id))!
    const remaining = detail.exercises[0]!
    expect(remaining.order).toBe(1)
    const second = remaining.sets[1]!
    await repositories.setLogs.save({ ...second, weight: 60, reps: 8, rir: 1, completed: true, completedAt: '2026-01-10T10:10:00.000Z' })
    const result = await finishSession(draft.session.id)
    expect(result.kind).toBe('completed')
    const final = (await loadSessionDetail(draft.session.id))!
    expect(final.exercises).toHaveLength(1)
    expect(final.exercises[0]?.order).toBe(1)
    expect(final.exercises[0]?.sets.map((set) => set.setNumber)).toEqual([1])
    expect(final.exercises[0]?.sets[0]?.id).toBe(second.id)
  })

  it('empty finish does not complete and discard clears timer', async () => {
    await repositories.settings.set('restTimer', {
      startedAt: '2026-01-10T10:00:00.000Z',
      endsAt: '2026-01-10T10:01:30.000Z',
      durationSec: 90,
      sessionExerciseId: 'se-1',
    })
    const draft = await startSession({ free: true })
    const ex = await seedExercise()
    await addSessionExercise(draft.session.id, ex.id)
    const result = await finishSession(draft.session.id)
    expect(result.kind).toBe('empty')
    const still = await loadSessionDetail(draft.session.id)
    expect(still?.session.status).toBe('in_progress')
    await discardSession(draft.session.id)
    expect(await loadSessionDetail(draft.session.id)).toBeNull()
    expect(await repositories.settings.get('restTimer')).toBeNull()
  })

  it('writer keeps pending draft after failure and retrySave succeeds on live chain', async () => {
    const draft = await startSession({ free: true })
    const writer = new SessionWriter()
    writer.schedule(draft)
    vi.spyOn(repositories.workoutSessions, 'save').mockRejectedValueOnce(new Error('boom'))
    await expect(writer.flush()).rejects.toThrow('boom')
    expect(writer.hasPending).toBe(true)
    await writer.retrySave()
    expect(writer.hasPending).toBe(false)
    await expect(writer.runExclusive(() => Promise.resolve('alive'))).resolves.toBe('alive')
    expect((await getActiveSession())?.session.notes).toBe(draft.session.notes)
  })

  it('writer drops pending on NoActiveSessionError without poisoning next session', async () => {
    const draft = await startSession({ free: true })
    const writer = new SessionWriter()
    await discardSession(draft.session.id)
    writer.schedule(draft)
    await expect(writer.flush()).rejects.toBeInstanceOf(NoActiveSessionError)
    expect(writer.hasPending).toBe(false)
    const next = await writer.runExclusive(() => startSession({ free: true }))
    expect(next.session.status).toBe('in_progress')
    expect(next.session.id).not.toBe(draft.session.id)
  })

  it('late debounce after mutate, finish or discard never resurrects data or poisons writer', async () => {
    const writer = new SessionWriter()
    await repositories.exercises.save(exercise({ id: 'ex-1', name: 'Press' }))
    const first = await startSession({ free: true })
    const se = await addSessionExercise(first.session.id, 'ex-1')
    const firstDetail = (await loadSessionDetail(first.session.id))!
    firstDetail.session.notes = 'texto recién tipeado'
    writer.schedule(firstDetail)
    await writer.flush()
    await writer.runExclusive(() => addSet(first.session.id, se.id, 'working'))
    const mutated = (await loadSessionDetail(first.session.id))!
    expect(mutated.session.notes).toBe('texto recién tipeado')
    expect(mutated.exercises[0]!.sets).toHaveLength(2)
    const useful = mutated.exercises[0]!.sets[0]!
    await repositories.setLogs.save({ ...useful, weight: 80, reps: 8, rir: 1, completed: true, completedAt: '2026-01-10T10:10:00.000Z' })
    await writer.runExclusive(() => finishSession(first.session.id))
    writer.cancel(first.session.id)
    await waitMs(AUTOSAVE_DEBOUNCE_MS + 40)
    expect(writer.hasPending).toBe(false)
    expect((await loadSessionDetail(first.session.id))?.session.status).toBe('completed')

    const second = await writer.runExclusive(() => startSession({ free: true }))
    const stale = (await loadSessionDetail(second.session.id))!
    stale.session.notes = 'descartada'
    writer.schedule(stale)
    writer.cancel(second.session.id)
    await discardSession(second.session.id)
    await waitMs(AUTOSAVE_DEBOUNCE_MS + 40)
    expect(writer.hasPending).toBe(false)
    const third = await writer.runExclusive(() => startSession({ free: true }))
    expect(third.session.status).toBe('in_progress')
    expect(await getActiveSession()).not.toBeNull()
  })

  it('applyTemplateSync adds to template end regardless of session changes', async () => {
    const sessionId = await seedTemplateSession()
    const detail = (await loadSessionDetail(sessionId))!
    await addSet(sessionId, detail.exercises[0]!.id, 'working')
    await applyTemplateSync(sessionId, { kind: 'add', exerciseId: 'ex-3', order: 1 })
    expect(await templateRows()).toEqual([
      { exerciseId: 'ex-1', order: 1, note: 'objetivo 1' },
      { exerciseId: 'ex-2', order: 2, note: 'objetivo 2' },
      { exerciseId: 'ex-3', order: 3, note: '' },
    ])
  })

  it('applyTemplateSync replaces only the targeted occurrence and preserves objectives', async () => {
    const sessionId = await seedTemplateSession()
    await repositories.routineDayExercises.save(routineDayExercise({ id: 'rde-3', routineDayId: 'd-1', exerciseId: 'ex-1', order: 3, note: 'objetivo 3' }))
    await applyTemplateSync(sessionId, { kind: 'replace', previousExerciseId: 'ex-1', exerciseId: 'ex-3', order: 3 })
    expect(await templateRows()).toEqual([
      { exerciseId: 'ex-1', order: 1, note: 'objetivo 1' },
      { exerciseId: 'ex-2', order: 2, note: 'objetivo 2' },
      { exerciseId: 'ex-3', order: 3, note: '' },
    ])
  })

  it('applyTemplateSync reorders, removes and validates state and exercises', async () => {
    const sessionId = await seedTemplateSession()
    await applyTemplateSync(sessionId, { kind: 'reorder', orderedExerciseIds: ['ex-2', 'ex-1'] })
    expect(await templateRows()).toEqual([
      { exerciseId: 'ex-2', order: 1, note: 'objetivo 2' },
      { exerciseId: 'ex-1', order: 2, note: 'objetivo 1' },
    ])
    await applyTemplateSync(sessionId, { kind: 'remove', exerciseId: 'ex-2', order: 1 })
    expect(await templateRows()).toEqual([{ exerciseId: 'ex-1', order: 1, note: 'objetivo 1' }])

    await repositories.exercises.update('ex-3', { archived: true })
    await expect(applyTemplateSync(sessionId, { kind: 'add', exerciseId: 'ex-3', order: 2 })).rejects.toBeInstanceOf(SessionTemplateError)
    await expect(applyTemplateSync(sessionId, { kind: 'replace', previousExerciseId: 'ex-1', exerciseId: 'ex-3', order: 1 })).rejects.toBeInstanceOf(SessionTemplateError)
    await repositories.workoutSessions.update(sessionId, { status: 'completed' })
    await expect(applyTemplateSync(sessionId, { kind: 'remove', exerciseId: 'ex-1', order: 1 })).rejects.toBeInstanceOf(NoActiveSessionError)
  })

  it('applySessionAction rolls back session and template when sync fails', async () => {
    const sessionId = await seedTemplateSession()
    await repositories.exercises.save(exercise({ id: 'ex-arch', name: 'Archivada', archived: true }))
    await expect(
      applySessionAction(sessionId, { kind: 'add-exercise', exerciseId: 'ex-3' }, { kind: 'add', exerciseId: 'ex-arch', order: 3 }),
    ).rejects.toBeInstanceOf(SessionTemplateError)
    expect((await loadSessionDetail(sessionId))?.exercises).toHaveLength(2)
    expect(await templateRows()).toHaveLength(2)
  })
})

describe('settings service', () => {
  beforeEach(async () => {
    await clearDatabase()
  })

  it('returns and clears missing active routine', async () => {
    await repositories.settings.set('activeRoutineId', 'missing')
    const active = await getActiveRoutine()
    expect(active).toBeNull()
    expect(await repositories.settings.get('activeRoutineId')).toBeNull()
  })

  it('sets active routine when it exists', async () => {
    await repositories.routines.save(routine({ id: 'r-1', name: 'Rutina' }))
    await repositories.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1', name: 'Día' }))
    await setActiveRoutine('r-1')
    expect(await getActiveRoutine()).not.toBeNull()
  })
})

async function seedExercise(id = 'ex-1', name = 'Press banca') {
  const ex = exercise({ id, name })
  await repositories.exercises.save(ex)
  return ex
}
