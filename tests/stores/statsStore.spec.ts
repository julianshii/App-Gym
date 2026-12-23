import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { repositories } from '@/data'
import { db } from '@/data/db'
import { useStatsStore } from '@/stores/statsStore'
import {
  bodyWeightLog,
  exercise,
  sessionExercise,
  setLog,
  workoutSession,
} from '../data/factories'

async function clearDatabase(): Promise<void> {
  await Promise.all([
    db.exercises.clear(),
    db.workoutSessions.clear(),
    db.sessionExercises.clear(),
    db.setLogs.clear(),
    db.bodyWeightLogs.clear(),
    db.settings.clear(),
  ])
}

async function seedHistory(): Promise<void> {
  await repositories.exercises.save(exercise({ id: 'ex-1', name: 'Press banca', loadType: 'total' }))
  await repositories.workoutSessions.save(workoutSession({ id: 's-1', date: '2026-06-01', status: 'completed' }))
  await repositories.sessionExercises.save(sessionExercise({ id: 'se-1', sessionId: 's-1', exerciseId: 'ex-1', loadTypeSnapshot: 'total' }))
  await repositories.setLogs.save(setLog({ id: 'set-1', sessionExerciseId: 'se-1', weight: 100, reps: 5, rir: 2, completed: true }))

  await repositories.workoutSessions.save(workoutSession({ id: 's-2', date: '2026-05-01', status: 'completed' }))
  await repositories.sessionExercises.save(sessionExercise({ id: 'se-2', sessionId: 's-2', exerciseId: 'ex-1', loadTypeSnapshot: 'por_mancuerna' }))
  await repositories.setLogs.save(setLog({ id: 'set-2', sessionExerciseId: 'se-2', weight: 20, reps: 10, rir: 1, completed: true }))

  await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-1', date: '2026-06-01', weightKg: 80 }))
}

describe('statsStore', () => {
  beforeEach(async () => {
    await clearDatabase()
    setActivePinia(createPinia())
  })

  it('loads exercises and stats without overwriting restTimer setting', async () => {
    await seedHistory()
    await repositories.settings.set('restTimer', { startedAt: '2026-06-01T10:00:00.000Z', endsAt: '2026-06-01T10:02:00.000Z', durationSec: 120, sessionExerciseId: 'se-1' })

    const store = useStatsStore()
    await store.init('2026-06-15')

    expect(store.exercises).toHaveLength(1)
    expect(store.selectedExerciseId).toBe('ex-1')
    expect(store.stats?.exerciseId).toBe('ex-1')
    expect(await repositories.settings.get('lastStatsExerciseId')).toBe('ex-1')
    expect(await repositories.settings.get('lastStatsRange')).toBeNull()
    expect(await repositories.settings.get('restTimer')).toEqual({
      startedAt: '2026-06-01T10:00:00.000Z',
      endsAt: '2026-06-01T10:02:00.000Z',
      durationSec: 120,
      sessionExerciseId: 'se-1',
    })
  })

  it('recovers from invalid saved range and unknown exercise id', async () => {
    await seedHistory()
    await db.settings.put({ key: 'lastStatsRange', value: 'bogus', updatedAt: '2026-06-01T00:00:00.000Z' })
    await repositories.settings.set('lastStatsExerciseId', 'missing-ex')

    const store = useStatsStore()
    await store.init('2026-06-15')

    expect(store.range).toBe('1M')
    expect(store.selectedExerciseId).toBe('ex-1')
    expect(await repositories.settings.get('lastStatsExerciseId')).toBe('ex-1')
  })

  it('selectRange and selectE1rmMode recompute stats and persist range', async () => {
    await seedHistory()
    const store = useStatsStore()
    await store.init('2026-06-15')

    await store.selectRange('3M')
    expect(store.range).toBe('3M')
    expect(await repositories.settings.get('lastStatsRange')).toBe('3M')

    const rirValue = store.stats?.prs.e1rm?.value ?? 0
    await store.selectE1rmMode('classic')
    expect(store.e1rmMode).toBe('classic')
    expect(store.stats?.e1rmMode).toBe('classic')
    expect(store.stats?.prs.e1rm?.value).toBeLessThan(rirValue)
  })

  it('selectLoadType recalculates metrics only for the chosen snapshot', async () => {
    await seedHistory()
    const store = useStatsStore()
    await store.init('2026-06-15')

    await store.selectLoadType('por_mancuerna')
    expect(store.selectedLoadType).toBe('por_mancuerna')
    expect(store.stats?.loadType).toBe('por_mancuerna')
    expect(store.stats?.prs.weight?.value).toBe(20)
  })

  it('keeps the latest result when selection requests overlap', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-a', name: 'A', loadType: 'total' }))
    await repositories.exercises.save(exercise({ id: 'ex-b', name: 'B', loadType: 'total' }))
    for (const id of ['ex-a', 'ex-b']) {
      await repositories.workoutSessions.save(workoutSession({ id: `s-${id}`, date: '2026-06-01', status: 'completed' }))
      await repositories.sessionExercises.save(sessionExercise({ id: `se-${id}`, sessionId: `s-${id}`, exerciseId: id, loadTypeSnapshot: 'total' }))
      await repositories.setLogs.save(setLog({ id: `set-${id}`, sessionExerciseId: `se-${id}`, weight: 100, reps: 5, rir: 1, completed: true }))
    }

    const store = useStatsStore()
    await Promise.all([store.selectExercise('ex-a'), store.selectExercise('ex-b')])

    expect(store.selectedExerciseId).toBe('ex-b')
    expect(store.stats?.exerciseId).toBe('ex-b')
    expect(store.loadingStats).toBe(false)
  })
})
