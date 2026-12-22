import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { repositories } from '@/data'
import { db } from '@/data/db'
import { AUTOSAVE_DEBOUNCE_MS, sessionWriter } from '@/services/sessionWriter'
import * as sessionReference from '@/services/sessionReference'
import { flushActiveSession, useSessionStore } from '@/stores/sessionStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { bodyWeightLog, exercise, inProgressSession, routine, routineDay, routineDayExercise, sessionExercise, setLog, workoutSession } from '../data/factories'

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

describe('sessionStore', () => {
  beforeEach(async () => {
    await clearDatabase()
    setActivePinia(createPinia())
    sessionWriter.cancel()
    vi.restoreAllMocks()
  })

  it('serializes structural mutation before dirty flush', async () => {
    const ex = exercise({ id: 'ex-1' })
    await repositories.exercises.save(ex)
    await repositories.workoutSessions.save(inProgressSession({ id: 's1' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-1', sessionId: 's1', exerciseId: 'ex-1' }))
    await repositories.setLogs.save(setLog({ id: 'set-1', sessionExerciseId: 'se-1', completed: false, weight: null, reps: null, rir: null, completedAt: null }))
    const store = useSessionStore()
    await store.loadActive()

    store.patchSession({ notes: 'dirty' })
    await store.addSetAction('se-1', 'working')

    const loaded = await repositories.workoutSessions.get('s1')
    const sets = await repositories.setLogs.listBySessionExercise('se-1')
    expect(loaded?.notes).toBe('dirty')
    expect(sets).toHaveLength(2)
    expect(store.draft?.session.notes).toBe('dirty')
    expect(store.draft?.exercises[0]?.sets).toHaveLength(2)
  })

  it('blocks patches during mutation and ignores late debounce after reload', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1' }))
    const store = useSessionStore()
    await store.start({ free: true })
    await store.addExerciseAction('ex-1')
    const seId = store.draft!.exercises[0]!.id
    store.patchSession({ notes: 'guardado' })
    await store.saveNow()

    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const originalSaveMany = repositories.setLogs.saveMany.bind(repositories.setLogs)
    vi.spyOn(repositories.setLogs, 'saveMany').mockImplementationOnce(async (items) => {
      await gate
      await originalSaveMany(items)
    })
    const mutation = store.addSetAction(seId, 'working')
    store.patchSession({ notes: 'durante mutación' })
    release()
    await mutation
    await waitMs(AUTOSAVE_DEBOUNCE_MS + 40)
    expect((await repositories.workoutSessions.get(store.draft!.session.id))?.notes).toBe('guardado')
    expect(store.draft?.exercises[0]?.sets).toHaveLength(2)
  })

  it('reports autosave failure as error and retrySave recovers', async () => {
    const store = useSessionStore()
    await store.start({ free: true })
    vi.spyOn(repositories.workoutSessions, 'save').mockRejectedValueOnce(new Error('boom'))
    store.patchSession({ notes: 'sin guardar' })
    await waitMs(AUTOSAVE_DEBOUNCE_MS + 40)
    expect(store.saveState).toBe('error')
    expect(store.saveError).toBe('boom')
    expect(store.error).toBe('boom')
    await store.retrySave()
    expect(store.saveState).toBe('saved')
    expect(store.saveError).toBeNull()
    expect((await repositories.workoutSessions.get(store.draft!.session.id))?.notes).toBe('sin guardar')
  })

  it('finish does not complete on save failure', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1' }))
    const store = useSessionStore()
    await store.start({ free: true })
    await store.addExerciseAction('ex-1')
    store.patchSession({ notes: 'nota' })
    vi.spyOn(repositories.workoutSessions, 'save').mockRejectedValueOnce(new Error('boom'))
    await expect(store.finish()).rejects.toThrow()
    expect(store.saveState).toBe('error')
    expect(store.saveError).toBe('boom')
    const sessions = await repositories.workoutSessions.list()
    expect(sessions[0]?.status).toBe('in_progress')
  })

  it('discard cancels pending debounce so next start works cleanly', async () => {
    const store = useSessionStore()
    await store.start({ free: true })
    const oldId = store.draft!.session.id
    store.patchSession({ notes: 'descartada' })
    await store.discard()
    await waitMs(AUTOSAVE_DEBOUNCE_MS + 40)
    const next = await store.start({ free: true })
    expect(next.session.id).not.toBe(oldId)
    expect(store.saveState).toBe('saved')
    expect(store.saveError).toBeNull()
  })

  it('flushActiveSession is safe without active Pinia or active session', async () => {
    setActivePinia(undefined)
    await expect(flushActiveSession()).resolves.toBeUndefined()
    setActivePinia(createPinia())
    await expect(flushActiveSession()).resolves.toBeUndefined()
  })

  it('applyAction rolls back session mutation if template sync fails', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1', name: 'Press' }))
    await repositories.exercises.save(exercise({ id: 'ex-2', name: 'Remo' }))
    await repositories.exercises.save(exercise({ id: 'ex-3', name: 'Apertura', archived: true }))
    await repositories.routines.save(routine({ id: 'r-1' }))
    await repositories.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1' }))
    await repositories.routineDayExercises.save(routineDayExercise({ id: 'rde-1', routineDayId: 'd-1', exerciseId: 'ex-1', order: 1 }))
    const store = useSessionStore()
    await store.start({ dayId: 'd-1' })
    const before = store.draft!.exercises.length
    await expect(store.applyAction({ kind: 'add-exercise', exerciseId: 'ex-2' }, { kind: 'add', exerciseId: 'ex-3', order: 2 })).rejects.toThrow()
    expect(store.draft!.exercises).toHaveLength(before)
    expect(store.saveState).toBe('error')
    expect(await repositories.routineDayExercises.listByDay('d-1')).toHaveLength(1)
  })

  it('patchSet sets completedAt ISO on completion and null when unchecked', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1' }))
    const store = useSessionStore()
    await store.start({ free: true })
    await store.addExerciseAction('ex-1')
    const seId = store.draft!.exercises[0]!.id
    const setId = store.draft!.exercises[0]!.sets[0]!.id
    store.patchSet(seId, setId, { completed: true })
    expect(store.draft!.exercises[0]!.sets[0]!.completedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    store.patchSet(seId, setId, { completed: false })
    expect(store.draft!.exercises[0]!.sets[0]!.completedAt).toBeNull()
  })

  it('resolves bodyWeightKg once on loadActive/start and resets on finish/discard', async () => {
    await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-1', date: '2026-01-09', weightKg: 78.5 }))
    await repositories.exercises.save(exercise({ id: 'ex-1' }))
    await repositories.workoutSessions.save(inProgressSession({ id: 's-1', date: '2026-01-10' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-1', sessionId: 's-1', exerciseId: 'ex-1' }))
    await repositories.setLogs.save(setLog({ id: 'set-1', sessionExerciseId: 'se-1', weight: 80, reps: 8, rir: 1, completed: true }))

    const listBwSpy = vi.spyOn(repositories.bodyWeightLogs, 'listDescending')
    const store = useSessionStore()
    await store.loadActive()
    expect(store.bodyWeightKg).toBe(78.5)
    expect(listBwSpy).toHaveBeenCalledTimes(1)

    const result = await store.finish()
    expect(result?.kind).toBe('completed')
    expect(store.bodyWeightKg).toBeNull()
    expect(store.references).toEqual({})

    await store.start({ free: true })
    expect(store.bodyWeightKg).toBe(78.5)
    expect(listBwSpy).toHaveBeenCalledTimes(2)

    await store.discard()
    expect(store.bodyWeightKg).toBeNull()
    expect(store.references).toEqual({})
  })

  it('ignores stale loadReference result when active session changes during await', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1' }))
    const store = useSessionStore()
    await store.start({ free: true })
    await store.addExerciseAction('ex-1')
    const firstSessionId = store.draft!.session.id

    let resolveFirst!: (value: sessionReference.LastTimeReference | null) => void
    const firstPromise = new Promise<sessionReference.LastTimeReference | null>((resolve) => { resolveFirst = resolve })
    const refSpy = vi.spyOn(sessionReference, 'getLastTimeReference').mockImplementationOnce(() => firstPromise)

    const pendingFirst = store.loadReference('ex-1')
    expect(store.loadingReferences['ex-1']).toBe(true)

    await store.discard()
    await store.start({ free: true })
    await store.addExerciseAction('ex-1')
    const secondRef: sessionReference.LastTimeReference = {
      sessionId: 'prev-2',
      date: '2026-01-05',
      dayNameSnapshot: 'Pecho',
      loadTypeSnapshot: 'total',
      sets: [setLog({ id: 'prev-s1', weight: 90, reps: 6, rir: 1 })],
    }
    refSpy.mockResolvedValueOnce(secondRef)
    await store.loadReference('ex-1')

    resolveFirst({
      sessionId: firstSessionId,
      date: '2026-01-01',
      dayNameSnapshot: 'Vieja',
      loadTypeSnapshot: 'total',
      sets: [setLog({ id: 'stale-s1', weight: 40, reps: 10, rir: 3 })],
    })
    await pendingFirst

    expect(store.references['ex-1']).toEqual(secondRef)
    expect(store.loadingReferences['ex-1']).toBeUndefined()
  })

  it('computes setViews with loadType mismatch, PC/negative text, and canAutocomplete guards', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1', name: 'Press banca', loadType: 'total' }))
    await repositories.exercises.save(exercise({ id: 'ex-bw', name: 'Fondos', loadType: 'peso_corporal_mas_lastre' }))
    await repositories.workoutSessions.save(workoutSession({ id: 'prev', date: '2026-01-04', dayNameSnapshot: 'Pecho' }))
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-prev-1', sessionId: 'prev', exerciseId: 'ex-1', order: 1, loadTypeSnapshot: 'por_mancuerna' }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'p-1', sessionExerciseId: 'se-prev-1', setType: 'working', setNumber: 1, weight: 20, reps: 10, rir: 2 }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-prev-bw', sessionId: 'prev', exerciseId: 'ex-bw', order: 2, loadTypeSnapshot: 'peso_corporal_mas_lastre' }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'p-bw-1', sessionExerciseId: 'se-prev-bw', setType: 'working', setNumber: 1, weight: null, reps: 10, rir: null }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'p-bw-2', sessionExerciseId: 'se-prev-bw', setType: 'working', setNumber: 2, weight: -15, reps: 8, rir: null }),
    )

    await repositories.workoutSessions.save(inProgressSession({ id: 'cur', date: '2026-01-10' }))
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-cur-1', sessionId: 'cur', exerciseId: 'ex-1', order: 1, loadTypeSnapshot: 'total' }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'c-1', sessionExerciseId: 'se-cur-1', setType: 'working', setNumber: 1, weight: 80, reps: 10, rir: 2, completed: true }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-cur-bw', sessionId: 'cur', exerciseId: 'ex-bw', order: 2, loadTypeSnapshot: 'peso_corporal_mas_lastre' }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'c-bw-1', sessionExerciseId: 'se-cur-bw', setType: 'working', setNumber: 1, weight: null, reps: 10, rir: null, completed: false, completedAt: null }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'c-bw-2', sessionExerciseId: 'se-cur-bw', setType: 'working', setNumber: 2, weight: null, reps: null, rir: null, completed: false, completedAt: null }),
    )

    const store = useSessionStore()
    await store.loadActive()
    await Promise.all([store.loadReference('ex-1'), store.loadReference('ex-bw')])

    expect(store.setViews['c-1']).toMatchObject({
      comparison: 'neutral',
      loadTypeChanged: true,
      canAutocomplete: false,
      relativeDate: 'hace 6 días',
      exactDate: '4 ene 2026',
    })
    expect(store.setViews['c-1']?.referenceText).toContain('20 kg × 10 @ RIR 2')
    expect(store.setViews['c-1']?.referenceText).not.toContain('null')

    expect(store.setViews['c-bw-1']).toMatchObject({
      referenceText: 'PC × 10 @ RIR —',
      canAutocomplete: false,
    })
    expect(store.setViews['c-bw-2']).toMatchObject({
      referenceText: '-15 kg × 8 @ RIR —',
      canAutocomplete: true,
    })
  })

  it('autocompleteExercise batches updates with one scheduleSave, skips completed, and respects mutating', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1' }))
    await repositories.workoutSessions.save(workoutSession({ id: 'prev', date: '2026-01-05' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-prev', sessionId: 'prev', exerciseId: 'ex-1', order: 1 }))
    await repositories.setLogs.saveMany([
      setLog({ id: 'p1', sessionExerciseId: 'se-prev', setType: 'working', setNumber: 1, weight: 80, reps: 10, rir: 2 }),
      setLog({ id: 'p2', sessionExerciseId: 'se-prev', setType: 'working', setNumber: 2, weight: 80, reps: 9, rir: 1 }),
      setLog({ id: 'p3', sessionExerciseId: 'se-prev', setType: 'working', setNumber: 3, weight: 75, reps: 8, rir: 0 }),
    ])

    await repositories.workoutSessions.save(inProgressSession({ id: 'cur', date: '2026-01-10' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-cur', sessionId: 'cur', exerciseId: 'ex-1', order: 1 }))
    await repositories.setLogs.saveMany([
      setLog({ id: 'c1', sessionExerciseId: 'se-cur', setType: 'working', setNumber: 1, weight: 100, reps: 5, rir: 0, completed: true }),
      setLog({ id: 'c2', sessionExerciseId: 'se-cur', setType: 'working', setNumber: 2, weight: null, reps: null, rir: null, completed: false, completedAt: null }),
      setLog({ id: 'c3', sessionExerciseId: 'se-cur', setType: 'working', setNumber: 3, weight: null, reps: null, rir: null, completed: false, completedAt: null }),
    ])

    const store = useSessionStore()
    await store.loadActive()
    await store.loadReference('ex-1')
    const scheduleSpy = vi.spyOn(sessionWriter, 'schedule')

    store.mutating = true
    expect(store.autocompleteExercise('se-cur')).toBe(0)
    expect(store.autocompleteSet('se-cur', 'c2')).toBe(false)
    expect(scheduleSpy).not.toHaveBeenCalled()
    store.mutating = false

    expect(store.autocompleteExercise('se-cur')).toBe(2)
    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    const sets = store.draft!.exercises[0]!.sets
    expect(sets.find((s) => s.id === 'c1')).toMatchObject({ weight: 100, reps: 5, completed: true })
    expect(sets.find((s) => s.id === 'c2')).toMatchObject({ weight: 80, reps: 9, rir: 1, completed: false, completedAt: null })
    expect(sets.find((s) => s.id === 'c3')).toMatchObject({ weight: 75, reps: 8, rir: 0, completed: false, completedAt: null })
    expect(sets).toHaveLength(3)
  })
})

describe('settingsStore', () => {
  beforeEach(async () => {
    await clearDatabase()
    setActivePinia(createPinia())
  })

  it('picks first routine when active is missing', async () => {
    await repositories.routines.save(routine({ id: 'r-1', name: 'A' }))
    await repositories.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1', name: 'Día' }))
    const store = useSettingsStore()
    await store.load()
    expect(store.activeRoutine?.id).toBe('r-1')
  })
})
