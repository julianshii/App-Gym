import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { repositories } from '@/data'
import { db } from '@/data/db'
import { AUTOSAVE_DEBOUNCE_MS, sessionWriter } from '@/services/sessionWriter'
import { flushActiveSession, useSessionStore } from '@/stores/sessionStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { exercise, inProgressSession, routine, routineDay, routineDayExercise, sessionExercise, setLog } from '../data/factories'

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
