import { beforeEach, describe, expect, it } from 'vitest'
import { repositories } from '@/data'
import { db } from '@/data/db'
import {
  buildSessionSummary,
  formatSummaryShareText,
  upsertTodayBodyWeight,
} from '@/services/sessionSummary'
import { bodyWeightLog, exercise, inProgressSession, sessionExercise, setLog, workoutSession } from '../data/factories'

async function clearDatabase(): Promise<void> {
  await Promise.all([
    db.exercises.clear(),
    db.workoutSessions.clear(),
    db.sessionExercises.clear(),
    db.setLogs.clear(),
    db.bodyWeightLogs.clear(),
  ])
}

describe('sessionSummary service', () => {
  beforeEach(async () => {
    await clearDatabase()
  })

  it('computes duration, dumbbell volume x2, omitted sets, and detects new PRs against previous sessions', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-db', name: 'Press mancuernas', loadType: 'por_mancuerna' }))
    await repositories.exercises.save(exercise({ id: 'ex-as', name: 'Fondos asistidos', loadType: 'peso_corporal_mas_lastre' }))

    await repositories.workoutSessions.save(
      workoutSession({ id: 'prev', date: '2026-03-01', startedAt: '2026-03-01T10:00:00.000Z', endedAt: '2026-03-01T10:45:00.000Z' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-prev', sessionId: 'prev', exerciseId: 'ex-db', nameSnapshot: 'Press mancuernas', loadTypeSnapshot: 'por_mancuerna' }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'ps-1', sessionExerciseId: 'se-prev', weight: 20, reps: 10, rir: 2 }),
    )

    await repositories.workoutSessions.save(
      workoutSession({
        id: 'cur',
        date: '2026-03-10',
        dayNameSnapshot: 'Pecho',
        startedAt: '2026-03-10T10:00:00.000Z',
        endedAt: '2026-03-10T10:50:00.000Z',
      }),
    )
    await repositories.sessionExercises.saveMany([
      sessionExercise({ id: 'se-cur-db', sessionId: 'cur', exerciseId: 'ex-db', order: 1, nameSnapshot: 'Press mancuernas', loadTypeSnapshot: 'por_mancuerna' }),
      sessionExercise({ id: 'se-cur-as', sessionId: 'cur', exerciseId: 'ex-as', order: 2, nameSnapshot: 'Fondos asistidos', loadTypeSnapshot: 'peso_corporal_mas_lastre' }),
    ])
    await repositories.setLogs.saveMany([
      setLog({ id: 'cs-warm', sessionExerciseId: 'se-cur-db', setType: 'warmup', setNumber: 1, weight: 10, reps: 12, rir: 3 }),
      setLog({ id: 'cs-db', sessionExerciseId: 'se-cur-db', setType: 'working', setNumber: 1, weight: 22.5, reps: 10, rir: 2 }),
      setLog({ id: 'cs-as', sessionExerciseId: 'se-cur-as', setType: 'working', setNumber: 1, weight: -15, reps: 8, rir: null }),
    ])

    const summary = await buildSessionSummary('cur')
    expect(summary).not.toBeNull()
    expect(summary!.durationSec).toBe(3000)
    expect(summary!.completedSets).toBe(3)
    expect(summary!.totalVolume).toBe(450)
    expect(summary!.hasDumbbellSets).toBe(true)
    expect(summary!.omittedVolumeSets).toBe(1)

    expect(summary!.newPRs.some((pr) => pr.exerciseId === 'ex-db' && pr.kind === 'weight' && pr.value === 22.5)).toBe(true)
    expect(summary!.newPRs.some((pr) => pr.exerciseId === 'ex-db' && pr.kind === 'e1rm')).toBe(true)
    expect(summary!.newPRs.some((pr) => pr.exerciseId === 'ex-db' && pr.kind === 'setVolume' && pr.value === 450)).toBe(true)
    expect(summary!.newPRs.some((pr) => pr.exerciseId === 'ex-as' && pr.kind === 'weight' && pr.value === -15)).toBe(true)
    expect(summary!.newPRs.some((pr) => pr.exerciseId === 'ex-as' && pr.kind === 'maxRepsAtWeight' && pr.value === 8)).toBe(true)
    expect(summary!.newPRs.some((pr) => pr.exerciseId === 'ex-as' && (pr.kind === 'e1rm' || pr.kind === 'setVolume'))).toBe(false)

    const text = formatSummaryShareText(summary!)
    expect(text).toContain('Pecho')
    expect(text).toContain('cuenta 2 mancuernas')
    expect(text).toContain('450 kg')
    expect(text).toContain('Nuevos PRs:')
  })

  it('upserts body weight preserving id and existing note on same date and validates range', async () => {
    await expect(upsertTodayBodyWeight('2026-03-10', 10)).rejects.toThrow(/20 y 500/)
    await expect(upsertTodayBodyWeight('2026-03-10', 600)).rejects.toThrow(/20 y 500/)

    await repositories.bodyWeightLogs.save(
      bodyWeightLog({ id: 'bw-existing', date: '2026-03-10', weightKg: 80, note: 'En ayunas' }),
    )
    const updated = await upsertTodayBodyWeight('2026-03-10', 79.6)
    expect(updated.id).toBe('bw-existing')
    expect(updated.weightKg).toBe(79.6)
    expect(updated.note).toBe('En ayunas')
    expect(await repositories.bodyWeightLogs.list()).toHaveLength(1)
  })

  it('returns null for in_progress sessions', async () => {
    await repositories.workoutSessions.save(inProgressSession({ id: 'active-1', date: '2026-03-10' }))
    expect(await buildSessionSummary('active-1')).toBeNull()
  })

  it('does not mix PRs across different loadTypeSnapshot values and ignores later sessions', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1', name: 'Press', loadType: 'total' }))

    // Older session with higher weight under por_mancuerna (different loadType)
    await repositories.workoutSessions.save(
      workoutSession({ id: 'prev-db', date: '2026-03-01', startedAt: '2026-03-01T10:00:00.000Z', endedAt: '2026-03-01T11:00:00.000Z' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-db', sessionId: 'prev-db', exerciseId: 'ex-1', nameSnapshot: 'Press', loadTypeSnapshot: 'por_mancuerna' }),
    )
    await repositories.setLogs.save(setLog({ id: 's-db', sessionExerciseId: 'se-db', weight: 60, reps: 10, rir: 1 }))

    // Target session under total (should NOT be hidden by por_mancuerna 60 kg, and should NOT compare against future session)
    await repositories.workoutSessions.save(
      workoutSession({ id: 'cur', date: '2026-03-10', startedAt: '2026-03-10T10:00:00.000Z', endedAt: '2026-03-10T11:00:00.000Z' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-cur', sessionId: 'cur', exerciseId: 'ex-1', nameSnapshot: 'Press', loadTypeSnapshot: 'total' }),
    )
    await repositories.setLogs.save(setLog({ id: 's-cur', sessionExerciseId: 'se-cur', weight: 40, reps: 10, rir: 1 }))

    // Same-day later session with heavier total load (must be excluded)
    await repositories.workoutSessions.save(
      workoutSession({ id: 'later-same-day', date: '2026-03-10', startedAt: '2026-03-10T16:00:00.000Z', endedAt: '2026-03-10T17:00:00.000Z' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-later-1', sessionId: 'later-same-day', exerciseId: 'ex-1', nameSnapshot: 'Press', loadTypeSnapshot: 'total' }),
    )
    await repositories.setLogs.save(setLog({ id: 's-later-1', sessionExerciseId: 'se-later-1', weight: 100, reps: 10, rir: 1 }))

    // Future-date session with heavier total load (must be excluded)
    await repositories.workoutSessions.save(
      workoutSession({ id: 'future', date: '2026-03-12', startedAt: '2026-03-12T10:00:00.000Z', endedAt: '2026-03-12T11:00:00.000Z' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-future', sessionId: 'future', exerciseId: 'ex-1', nameSnapshot: 'Press', loadTypeSnapshot: 'total' }),
    )
    await repositories.setLogs.save(setLog({ id: 's-future', sessionExerciseId: 'se-future', weight: 120, reps: 10, rir: 1 }))

    const summary = await buildSessionSummary('cur')
    expect(summary!.newPRs.some((pr) => pr.kind === 'weight' && pr.value === 40)).toBe(true)
    expect(summary!.newPRs.some((pr) => pr.kind === 'e1rm')).toBe(true)
    expect(summary!.newPRs.some((pr) => pr.kind === 'setVolume' && pr.value === 400)).toBe(true)
  })

  it('recalculates assisted setVolume and e1rm PRs after upserting body weight', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-as', name: 'Fondos asistidos', loadType: 'peso_corporal_mas_lastre' }))
    await repositories.workoutSessions.save(
      workoutSession({ id: 'cur', date: '2026-03-10', startedAt: '2026-03-10T10:00:00.000Z', endedAt: '2026-03-10T10:30:00.000Z' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-as', sessionId: 'cur', exerciseId: 'ex-as', nameSnapshot: 'Fondos asistidos', loadTypeSnapshot: 'peso_corporal_mas_lastre' }),
    )
    await repositories.setLogs.save(setLog({ id: 's-as', sessionExerciseId: 'se-as', weight: -15, reps: 10, rir: 0 }))

    const before = await buildSessionSummary('cur')
    expect(before!.totalVolume).toBe(0)
    expect(before!.omittedVolumeSets).toBe(1)
    expect(before!.newPRs.some((pr) => pr.kind === 'e1rm' || pr.kind === 'setVolume')).toBe(false)

    await upsertTodayBodyWeight('2026-03-10', 80)
    const after = await buildSessionSummary('cur')
    expect(after!.omittedVolumeSets).toBe(0)
    expect(after!.totalVolume).toBe(650)
    expect(after!.newPRs.some((pr) => pr.kind === 'e1rm')).toBe(true)
    expect(after!.newPRs.some((pr) => pr.kind === 'setVolume' && pr.value === 650)).toBe(true)
  })

  it('mixed kg + ladrillos: tonelaje solo kg, excluye ladrillos y no infla omitidas', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-kg', name: 'Press', loadType: 'total' }))
    await repositories.exercises.save(exercise({ id: 'ex-brick', name: 'Mancuerna bloque', loadType: 'ladrillos' }))
    await repositories.workoutSessions.save(
      workoutSession({ id: 'cur', date: '2026-03-10', startedAt: '2026-03-10T10:00:00.000Z', endedAt: '2026-03-10T10:30:00.000Z' }),
    )
    await repositories.sessionExercises.saveMany([
      sessionExercise({ id: 'se-kg', sessionId: 'cur', exerciseId: 'ex-kg', order: 1, nameSnapshot: 'Press', loadTypeSnapshot: 'total' }),
      sessionExercise({ id: 'se-br', sessionId: 'cur', exerciseId: 'ex-brick', order: 2, nameSnapshot: 'Mancuerna bloque', loadTypeSnapshot: 'ladrillos' }),
    ])
    await repositories.setLogs.saveMany([
      setLog({ id: 's-kg', sessionExerciseId: 'se-kg', weight: 100, reps: 5, rir: 2, completed: true, setType: 'working', setNumber: 1 }),
      setLog({ id: 's-br', sessionExerciseId: 'se-br', weight: 8, reps: 10, rir: 2, completed: true, setType: 'working', setNumber: 1 }),
    ])

    const summary = await buildSessionSummary('cur')
    expect(summary!.totalVolume).toBe(500)
    expect(summary!.omittedVolumeSets).toBe(0)
    expect(summary!.hasLadrillosSets).toBe(true)
    expect(summary!.hasKgVolumeSets).toBe(true)
    const text = formatSummaryShareText(summary!)
    expect(text).toContain('Tonelaje total: 500 kg')
    expect(text).toContain('excluye ladrillos')
    expect(text).not.toContain('ladrillos como kg')
  })

  it('no mezcla PRs cuando el ejercicio cambió de kg a ladrillos (solo mismo loadType)', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-x', name: 'Mancuerna', loadType: 'ladrillos' }))
    await repositories.workoutSessions.save(
      workoutSession({ id: 'prev', date: '2026-03-01', startedAt: '2026-03-01T10:00:00.000Z', endedAt: '2026-03-01T10:30:00.000Z' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-prev', sessionId: 'prev', exerciseId: 'ex-x', nameSnapshot: 'Mancuerna', loadTypeSnapshot: 'total' }),
    )
    await repositories.setLogs.save(setLog({ id: 'p1', sessionExerciseId: 'se-prev', weight: 100, reps: 10, rir: 1, completed: true, setType: 'working', setNumber: 1 }))

    await repositories.workoutSessions.save(
      workoutSession({ id: 'cur', date: '2026-03-10', startedAt: '2026-03-10T10:00:00.000Z', endedAt: '2026-03-10T10:30:00.000Z' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-cur', sessionId: 'cur', exerciseId: 'ex-x', nameSnapshot: 'Mancuerna', loadTypeSnapshot: 'ladrillos' }),
    )
    await repositories.setLogs.save(setLog({ id: 'c1', sessionExerciseId: 'se-cur', weight: 2, reps: 10, rir: 1, completed: true, setType: 'working', setNumber: 1 }))

    const summary = await buildSessionSummary('cur')
    // PR de ladrillos no debe compararse contra 100kg total; debe ser PR válido en su unidad
    expect(summary!.newPRs.some((pr) => pr.kind === 'weight' && pr.loadType === 'ladrillos' && pr.value === 2)).toBe(true)
    expect(summary!.newPRs.some((pr) => pr.kind === 'e1rm')).toBe(false)
    expect(summary!.newPRs.some((pr) => pr.kind === 'setVolume')).toBe(false)
  })
})
