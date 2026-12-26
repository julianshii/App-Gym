import { beforeEach, describe, expect, it, vi } from 'vitest'
import { repositories } from '@/data'
import { db } from '@/data/db'
import {
  compareWithReference,
  formatSetReferenceText,
  getLastTimeReference,
  matchSetReference,
  resolveSessionBodyWeightKg,
} from '@/services/sessionReference'
import {
  bodyWeightLog,
  exercise,
  inProgressSession,
  sessionExercise,
  setLog,
  workoutSession,
} from '../data/factories'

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

describe('sessionReference service', () => {
  beforeEach(async () => {
    await clearDatabase()
    vi.restoreAllMocks()
  })

  it('resolves nearest body weight once and returns null when empty', async () => {
    expect(await resolveSessionBodyWeightKg('2026-03-10')).toBeNull()
    await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-1', date: '2026-03-08', weightKg: 79.4 }))
    await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-2', date: '2026-03-15', weightKg: 81 }))
    expect(await resolveSessionBodyWeightKg('2026-03-10')).toBe(79.4)
  })

  it('picks first occurrence by order asc when exercise repeats and skips active session', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1' }))
    await repositories.workoutSessions.save(inProgressSession({ id: 's-active', date: '2026-03-10' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-old', date: '2026-03-04', dayNameSnapshot: 'Pecho' }))
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-second', sessionId: 's-old', exerciseId: 'ex-1', order: 3, loadTypeSnapshot: 'por_mancuerna' }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({ id: 'se-first', sessionId: 's-old', exerciseId: 'ex-1', order: 1, loadTypeSnapshot: 'total' }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'set-first', sessionExerciseId: 'se-first', setType: 'working', setNumber: 1, weight: 80, reps: 10, rir: 2 }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'set-invalid', sessionExerciseId: 'se-first', setType: 'working', setNumber: 2, weight: 80, reps: 0, completed: false, completedAt: null }),
    )
    await repositories.setLogs.save(
      setLog({ id: 'set-second', sessionExerciseId: 'se-second', setType: 'working', setNumber: 1, weight: 30, reps: 12, rir: 1 }),
    )

    const ref = await getLastTimeReference('ex-1', 's-active')
    expect(ref).toEqual({
      sessionId: 's-old',
      date: '2026-03-04',
      dayNameSnapshot: 'Pecho',
      loadTypeSnapshot: 'total',
      sets: [expect.objectContaining({ id: 'set-first', weight: 80, reps: 10, rir: 2 })],
    })
    expect('bodyWeightKg' in ref!).toBe(false)
  })

  it('returns null when no completed session or no useful sets exist', async () => {
    await repositories.workoutSessions.save(workoutSession({ id: 's-old', date: '2026-03-04' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-1', sessionId: 's-old', exerciseId: 'ex-1' }))
    await repositories.setLogs.save(setLog({ id: 'set-1', sessionExerciseId: 'se-1', completed: false, completedAt: null }))
    expect(await getLastTimeReference('ex-1', 's-active')).toBeNull()
  })

  it('matches strictly by (setType, setNumber)', () => {
    const sets = [
      setLog({ id: 'w1', setType: 'warmup', setNumber: 1 }),
      setLog({ id: 'wk1', setType: 'working', setNumber: 1 }),
    ]
    expect(matchSetReference(sets, 'working', 1)?.id).toBe('wk1')
    expect(matchSetReference(sets, 'warmup', 1)?.id).toBe('w1')
    expect(matchSetReference(sets, 'drop', 1)).toBeNull()
  })

  it('compareWithReference returns neutral on mismatch loadTypeSnapshot, missing ref, or non-useful current', () => {
    const previous = setLog({ id: 'p1', setType: 'working', setNumber: 1, weight: 80, reps: 10, rir: 2 })
    const ref = {
      sessionId: 's-old',
      date: '2026-03-04',
      dayNameSnapshot: 'Pecho',
      loadTypeSnapshot: 'total' as const,
      sets: [previous],
    }
    const better = setLog({ id: 'c1', setType: 'working', setNumber: 1, weight: 85, reps: 10, rir: 2 })
    const incomplete = setLog({ id: 'c2', setType: 'working', setNumber: 1, weight: 85, reps: 10, rir: 2, completed: false, completedAt: null })

    expect(compareWithReference(better, null, 'total', null)).toBe('neutral')
    expect(compareWithReference(better, ref, 'por_mancuerna', null)).toBe('neutral')
    expect(compareWithReference(incomplete, ref, 'total', null)).toBe('neutral')
    expect(compareWithReference(better, ref, 'total', null)).toBe('better')
  })

  it('compareWithReference uses bodyWeightKg for peso_corporal_mas_lastre and falls back to assistance when missing', () => {
    const ref = {
      sessionId: 's-old',
      date: '2026-03-04',
      dayNameSnapshot: 'Pecho',
      loadTypeSnapshot: 'peso_corporal_mas_lastre' as const,
      sets: [setLog({ id: 'p1', setType: 'working', setNumber: 1, weight: -20, reps: 8, rir: null })],
    }
    const current = setLog({ id: 'c1', setType: 'working', setNumber: 1, weight: -15, reps: 8, rir: null })
    expect(compareWithReference(current, ref, 'peso_corporal_mas_lastre', 80)).toBe('better')
    expect(compareWithReference(current, ref, 'peso_corporal_mas_lastre', null)).toBe('better')
  })

  it('formats reference texts consistently with kg, PC, negative weights, es-AR decimals, and never null', () => {
    const total = setLog({ weight: 80, reps: 10, rir: 2 })
    const dumbbell = setLog({ weight: 22.5, reps: 8, rir: 1 })
    const bwNull = setLog({ weight: null, reps: 10, rir: null })
    const assisted = setLog({ weight: -15, reps: 8, rir: null })
    const totalNull = setLog({ weight: null, reps: 10, rir: 1 })

    expect(formatSetReferenceText(total, 'total')).toBe('80 kg × 10 @ RIR 2')
    expect(formatSetReferenceText(dumbbell, 'por_mancuerna')).toBe('22,5 kg × 8 @ RIR 1')
    expect(formatSetReferenceText(bwNull, 'peso_corporal_mas_lastre')).toBe('PC × 10 @ RIR —')
    expect(formatSetReferenceText(assisted, 'peso_corporal_mas_lastre')).toBe('-15 kg × 8 @ RIR —')
    expect(formatSetReferenceText(totalNull, 'total')).toBe('— × 10 @ RIR 1')
    expect(formatSetReferenceText(total, 'total', true)).toBe('80 kg × 10 @ RIR 2 · Carga total')
  })
})

  it('formats ladrillos reference text', () => {
    const brick = setLog({ weight: 8, reps: 10, rir: 2 })
    const one = setLog({ weight: 1, reps: 6, rir: null })
    expect(formatSetReferenceText(brick, 'ladrillos')).toBe('8 ladrillos × 10 @ RIR 2')
    expect(formatSetReferenceText(one, 'ladrillos')).toBe('1 ladrillo × 6 @ RIR —')
  })
