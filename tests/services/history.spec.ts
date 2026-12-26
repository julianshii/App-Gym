import { beforeEach, describe, expect, it } from 'vitest'
import { repositories } from '@/data'
import { db } from '@/data/db'
import { addCalendarDays, localDateISO } from '@/domain/dates'
import {
  deleteCompletedSession,
  HistoryValidationError,
  listHistorySessions,
  loadCompletedSession,
  updateCompletedSession,
} from '@/services/history'
import { exercise, sessionExercise, setLog, workoutSession } from '../data/factories'
import { loadExerciseStats } from '@/services/statsService'

async function clearDatabase(): Promise<void> {
  await Promise.all([
    db.exercises.clear(),
    db.workoutSessions.clear(),
    db.sessionExercises.clear(),
    db.setLogs.clear(),
    db.bodyWeightLogs.clear(),
  ])
}

async function seedCompletedSession(): Promise<{ sessionId: string; exerciseId: string; seId: string }> {
  const exerciseId = 'ex-history'
  const sessionId = 'session-history'
  const seId = 'se-history'
  await repositories.exercises.save(exercise({ id: exerciseId, name: 'Press banca' }))
  await repositories.workoutSessions.save(
    workoutSession({
      id: sessionId,
      date: '2026-03-10',
      startedAt: '2026-03-10T10:00:00.000Z',
      endedAt: '2026-03-10T10:45:00.000Z',
      notes: 'Original',
    }),
  )
  await repositories.sessionExercises.save(
    sessionExercise({
      id: seId,
      sessionId,
      exerciseId,
      nameSnapshot: 'Press banca',
      loadTypeSnapshot: 'por_mancuerna',
    }),
  )
  await repositories.setLogs.saveMany([
    setLog({
      id: 'set-h1',
      sessionExerciseId: seId,
      setType: 'working',
      setNumber: 1,
      weight: 20,
      reps: 10,
      rir: 2,
    }),
    setLog({
      id: 'set-h2',
      sessionExerciseId: seId,
      setType: 'working',
      setNumber: 2,
      weight: 22.5,
      reps: 8,
      rir: 1,
    }),
  ])
  return { sessionId, exerciseId, seId }
}

describe('history service', () => {
  beforeEach(async () => {
    await clearDatabase()
  })

  it('lists completed sessions chronologically with searchable exercise names', async () => {
    const { sessionId } = await seedCompletedSession()
    const summaries = await listHistorySessions()
    expect(summaries).toEqual([
      {
        id: sessionId,
        date: '2026-03-10',
        dayNameSnapshot: 'Libre',
        notes: 'Original',
        exerciseNames: ['Press banca'],
        exerciseCount: 1,
        setCount: 2,
        durationSec: 2700,
      },
    ])
    expect(await loadCompletedSession(sessionId)).not.toBeNull()
  })

  it('edits date, notes and sets, preserves snapshots, renumbers by type and recalculates stats', async () => {
    const { sessionId } = await seedCompletedSession()
    const draft = await loadCompletedSession(sessionId)
    expect(draft).not.toBeNull()
    if (!draft) return

    const updated = await updateCompletedSession({
      session: { ...draft.session, date: '2026-03-08', notes: 'Editada' },
      exercises: [
        {
          ...draft.exercises[0]!,
          sets: [
            { ...draft.exercises[0]!.sets[0]!, setType: 'drop', weight: 25, reps: 6, rir: 0 },
            { ...draft.exercises[0]!.sets[1]!, completed: false, completedAt: null },
          ],
        },
      ],
    })

    expect(updated.session.date).toBe('2026-03-08')
    expect(updated.session.notes).toBe('Editada')
    expect(updated.session.startedAt).toBe('2026-03-10T10:00:00.000Z')
    expect(updated.session.endedAt).toBe('2026-03-10T10:45:00.000Z')
    expect(updated.exercises[0]?.nameSnapshot).toBe('Press banca')
    expect(updated.exercises[0]?.loadTypeSnapshot).toBe('por_mancuerna')
    expect(updated.exercises[0]?.sets.map((set) => `${set.setType}:${set.setNumber}`)).toEqual([
      'working:1',
      'drop:1',
    ])
    expect(updated.exercises[0]?.sets[0]?.completed).toBe(false)
    expect(updated.exercises[0]?.sets[0]?.weight).toBe(22.5)
    expect(updated.exercises[0]?.sets[1]?.weight).toBe(25)
    expect(await repositories.setLogs.get('set-h1')).not.toBeNull()
    expect(await repositories.setLogs.get('set-h2')).not.toBeNull()

    const stats = await loadExerciseStats({
      exerciseId: 'ex-history',
      range: 'all',
      e1rmMode: 'rir',
      today: '2026-03-15',
    })
    expect(stats?.sessionCount).toBe(1)
    expect(stats?.e1rmPoints[0]?.date).toBe('2026-03-08')
  })

  it('rejects future dates, invalid endedAt and non-completed sessions without mutating', async () => {
    const { sessionId } = await seedCompletedSession()
    const draft = await loadCompletedSession(sessionId)
    if (!draft) throw new Error('missing draft')
    const future = addCalendarDays(localDateISO(new Date()), 2)
    if (future === null) throw new Error('invalid future date')

    await expect(
      updateCompletedSession({ ...draft, session: { ...draft.session, date: future } }),
    ).rejects.toBeInstanceOf(HistoryValidationError)
    await expect(
      updateCompletedSession({
        ...draft,
        session: { ...draft.session, endedAt: '2026-03-10T09:00:00.000Z' },
      }),
    ).rejects.toThrow(/hora de fin/)
    await expect(
      updateCompletedSession({
        ...draft,
        session: { ...draft.session, status: 'in_progress', endedAt: null },
      }),
    ).rejects.toThrow(/completadas/)

    const unchanged = await loadCompletedSession(sessionId)
    expect(unchanged?.session.date).toBe('2026-03-10')
    expect(unchanged?.session.notes).toBe('Original')
    expect(unchanged?.exercises[0]?.sets).toHaveLength(2)
  })

  it('deletes removed exercises with cascade and preserves the exercise catalog', async () => {
    const { sessionId, seId } = await seedCompletedSession()
    const draft = await loadCompletedSession(sessionId)
    if (!draft) throw new Error('missing draft')

    const updated = await updateCompletedSession({ ...draft, exercises: [] })
    expect(updated.exercises).toHaveLength(0)
    expect(await repositories.sessionExercises.get(seId)).toBeNull()
    expect(await repositories.setLogs.get('set-h1')).toBeNull()
    expect(await repositories.setLogs.get('set-h2')).toBeNull()
    expect(await repositories.exercises.get('ex-history')).not.toBeNull()

    await deleteCompletedSession(sessionId)
    expect(await repositories.workoutSessions.get(sessionId)).toBeNull()
    expect(await repositories.exercises.get('ex-history')).not.toBeNull()
  })
})
