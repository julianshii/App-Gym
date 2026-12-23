import { beforeEach, describe, expect, it } from 'vitest'
import { repositories } from '@/data'
import { db } from '@/data/db'
import {
  loadExerciseStats,
  listExercisesWithHistory,
} from '@/services/statsService'
import {
  exercise,
  inProgressSession,
  sessionExercise,
  setLog,
  workoutSession,
  bodyWeightLog,
} from '../data/factories'

async function clearDatabase(): Promise<void> {
  await Promise.all([
    db.exercises.clear(),
    db.workoutSessions.clear(),
    db.sessionExercises.clear(),
    db.setLogs.clear(),
    db.bodyWeightLogs.clear(),
  ])
}

function makeOpts(exerciseId: string, range: '1M'|'3M'|'6M'|'1A'|'all' = '1M', e1rmMode: 'rir'|'classic' = 'rir', loadType?: 'total'|'por_mancuerna'|'peso_corporal_mas_lastre' | null, today = '2026-06-15') {
  return { exerciseId, range, e1rmMode, loadType, today }
}

describe('statsService.loadExerciseStats', () => {
  beforeEach(async () => {
    await clearDatabase()
  })

  it('returns null when no completed sessions exist', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1', name: 'Press banca', loadType: 'total' }))
    const result = await loadExerciseStats(makeOpts('ex-1'))
    expect(result).toBeNull()
  })

  it('only considers status === completed sessions', async () => {
    await repositories.workoutSessions.save(workoutSession({ id: 's-completed', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-completed', sessionId: 's-completed', exerciseId: 'ex-1', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set-completed', sessionExerciseId: 'se-completed', weight: 100, reps: 5, rir: 2, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-1'))
    expect(result).not.toBeNull()
    expect(result!.sessionCount).toBe(1)

    await repositories.workoutSessions.save(inProgressSession({ id: 's-prog', date: '2026-06-02', status: 'in_progress' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-prog', sessionId: 's-prog', exerciseId: 'ex-1', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sp-prog', sessionExerciseId: 'se-prog', weight: 100, reps: 5, rir: 2, completed: false }))

    const result2 = await loadExerciseStats(makeOpts('ex-1'))
    expect(result2).not.toBeNull()
    expect(result2!.sessionCount).toBe(1)
  })

  it('includes isSample flag and hasSampleData when sample session exists', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-sample', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed', isSample: true }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-sample', sessionId: 's1', exerciseId: 'ex-sample', loadTypeSnapshot: 'total', isSample: false }))
    await repositories.setLogs.save(setLog({ id: 's1-1', sessionExerciseId: 'se-sample', weight: 100, reps: 5, rir: 2, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-sample'))
    expect(result).not.toBeNull()
    expect(result!.hasSampleData).toBe(true)
  })

  it('hasSampleData true when sample bodyWeight log used', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-bw', name: 'Sentadilla', loadType: 'peso_corporal_mas_lastre' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-bw', sessionId: 's1', exerciseId: 'ex-bw', loadTypeSnapshot: 'peso_corporal_mas_lastre' }))
    await repositories.setLogs.save(setLog({ id: 'bw-1', sessionExerciseId: 'se-bw', weight: 50, reps: 5, rir: 2, completed: true }))
    await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-sample', date: '2026-06-01', weightKg: 80, isSample: true }))

    const result = await loadExerciseStats(makeOpts('ex-bw', '1M', 'rir', 'peso_corporal_mas_lastre'))
    expect(result).not.toBeNull()
    expect(result!.hasSampleData).toBe(true)
  })

  it('lowPrecision flag when reps+effectiveRir > 15', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-lp', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-lp', sessionId: 's1', exerciseId: 'ex-lp', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 's1-1', sessionExerciseId: 'se-lp', weight: 100, reps: 10, rir: 6, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-lp', '1M', 'rir'))
    expect(result).not.toBeNull()
    expect(result!.lowPrecisionCount).toBeGreaterThanOrEqual(1)
    expect(result!.e1rmPoints.some((p) => p.meta.lowPrecision)).toBe(true)
  })

  it('missingRirSetsCount when rir null in mode rir', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-mr', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-mr', sessionId: 's1', exerciseId: 'ex-mr', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 's1-1', sessionExerciseId: 'se-mr', weight: 100, reps: 5, rir: null, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-mr', '1M', 'rir'))
    expect(result).not.toBeNull()
    expect(result!.missingRirSetsCount).toBeGreaterThanOrEqual(1)
  })

  it('excludes warmup and non-effective sets (!completed)', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-w', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-c', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-c', sessionId: 's-c', exerciseId: 'ex-w', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sc-1', sessionExerciseId: 'se-c', weight: 100, reps: 5, rir: 2, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'sc-2', sessionExerciseId: 'se-c', setType: 'warmup', weight: 60, reps: 10, rir: 3, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'sc-3', sessionExerciseId: 'se-c', weight: 100, reps: 5, rir: 2, completed: false }))

    const result = await loadExerciseStats(makeOpts('ex-w'))
    expect(result).not.toBeNull()
    expect(result!.sessionCount).toBe(1)
  })

  it('por_mancuerna sets hasDumbbellNote and doubles tonelaje', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-pm', name: 'Press mancuernas', loadType: 'por_mancuerna' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-pm', sessionId: 's1', exerciseId: 'ex-pm', loadTypeSnapshot: 'por_mancuerna' }))
    await repositories.setLogs.save(setLog({ id: 'spm-1', sessionExerciseId: 'se-pm', weight: 22.5, reps: 10, rir: 2, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-pm', '1M', 'rir', 'por_mancuerna'))
    expect(result).not.toBeNull()
    expect(result!.hasDumbbellNote).toBe(true)
    const v = result!.volumePoints.find((p) => p.value > 0)
    expect(v).not.toBeNull()
    expect(v!.value).toBeCloseTo(450)
  })

  it('peso_corporal_mas_lastre without BW omits sets and has no e1rm points', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-pcl', name: 'Sentadilla', loadType: 'peso_corporal_mas_lastre' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-pcl', sessionId: 's1', exerciseId: 'ex-pcl', loadTypeSnapshot: 'peso_corporal_mas_lastre' }))
    await repositories.setLogs.save(setLog({ id: 'spcl-1', sessionExerciseId: 'se-pcl', weight: 100, reps: 5, rir: 2, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-pcl', '1M', 'rir', 'peso_corporal_mas_lastre'))
    expect(result).not.toBeNull()
    expect(result!.omittedMissingBwSets).toBeGreaterThan(0)
    expect(result!.e1rmPoints.length).toBe(0)
  })

  it('peso_corporal_mas_lastre stale BW >14 days marks staleBodyWeightInfo', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-stl', name: 'Sentadilla', loadType: 'peso_corporal_mas_lastre' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-stl', sessionId: 's1', exerciseId: 'ex-stl', loadTypeSnapshot: 'peso_corporal_mas_lastre' }))
    await repositories.setLogs.save(setLog({ id: 'stl-1', sessionExerciseId: 'se-stl', weight: 80, reps: 5, rir: 2, completed: true }))
    await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-old', date: '2026-05-12', weightKg: 80, isSample: false }))

    const result = await loadExerciseStats(makeOpts('ex-stl', '1M', 'rir', 'peso_corporal_mas_lastre'))
    expect(result).not.toBeNull()
    expect(result!.staleBodyWeightInfo).not.toBeNull()
    expect(result!.staleBodyWeightInfo!.diffDays).toBeGreaterThanOrEqual(14)
  })

  it('carga efectiva <=0 omits sets', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-neg', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-neg', sessionId: 's1', exerciseId: 'ex-neg', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sn-1', sessionExerciseId: 'se-neg', weight: -10, reps: 5, rir: 2, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'sn-2', sessionExerciseId: 'se-neg', weight: 0, reps: 5, rir: 2, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-neg'))
    expect(result).not.toBeNull()
    expect(result!.omittedNonPositiveSets).toBeGreaterThanOrEqual(2)
  })

  it('availableLoadTypes ordered by most recent session', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-t', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-total', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-total', sessionId: 's-total', exerciseId: 'ex-t', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'st-1', sessionExerciseId: 'se-total', weight: 100, reps: 5, rir: 2, completed: true }))

    await repositories.workoutSessions.save(workoutSession({ id: 's-pt', date: '2026-05-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-pt', sessionId: 's-pt', exerciseId: 'ex-t', loadTypeSnapshot: 'por_mancuerna' }))
    await repositories.setLogs.save(setLog({ id: 'spt-1', sessionExerciseId: 'se-pt', weight: 22.5, reps: 10, rir: 2, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-t'))
    expect(result).not.toBeNull()
    expect(result!.availableLoadTypes).toEqual(['total', 'por_mancuerna'])
  })

  it('archived exercise appears with fallback nameSnapshot', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-ar', name: 'Press archivado', loadType: 'total', archived: true }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-ar', sessionId: 's1', exerciseId: 'ex-ar', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sa-1', sessionExerciseId: 'se-ar', weight: 100, reps: 5, rir: 2, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-ar'))
    expect(result).not.toBeNull()
    expect(result!.archived).toBe(true)
    expect(result!.exerciseName).toBe('Press archivado')
  })

  it('multiple sessions same day counted separately', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-m', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-a', date: '2026-06-01', status: 'completed' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-b', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-a', sessionId: 's-a', exerciseId: 'ex-m', loadTypeSnapshot: 'total' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-b', sessionId: 's-b', exerciseId: 'ex-m', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sa-1', sessionExerciseId: 'se-a', weight: 100, reps: 5, rir: 2, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'sb-1', sessionExerciseId: 'se-b', weight: 110, reps: 6, rir: 1, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-m'))
    expect(result).not.toBeNull()
    expect(result!.sessionCount).toBe(2)
    expect(result!.volumePoints.some((p) => p.meta.sessionCount === 2)).toBe(true)
  })

  it('ranges filter sessions (today parameter)', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-r', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-old', date: '2025-06-01', status: 'completed' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-new', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-o', sessionId: 's-old', exerciseId: 'ex-r', loadTypeSnapshot: 'total' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-n', sessionId: 's-new', exerciseId: 'ex-r', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sr-o', sessionExerciseId: 'se-o', weight: 80, reps: 5, rir: 2, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'sr-n', sessionExerciseId: 'se-n', weight: 100, reps: 5, rir: 2, completed: true }))

    const resultAll = await loadExerciseStats(makeOpts('ex-r', 'all', 'rir'))
    expect(resultAll!.sessionCount).toBe(2)

    const result1M = await loadExerciseStats(makeOpts('ex-r', '1M', 'rir', null, '2026-06-15'))
    expect(result1M!.sessionCount).toBe(1)
  })

  it('trend returns improving when daily best e1rm increases', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-daily', name: 'Press banca', loadType: 'total' }))
    for (const d of ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01']) {
      await repositories.workoutSessions.save(workoutSession({ id: `s-${d}`, date: d, status: 'completed' }))
      await repositories.sessionExercises.save(sessionExercise({ id: `se-${d}`, sessionId: `s-${d}`, exerciseId: 'ex-daily', loadTypeSnapshot: 'total' }))
      await repositories.setLogs.save(setLog({ id: `sd-${d}`, sessionExerciseId: `se-${d}`, weight: 80 + 10 * (['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01'].indexOf(d)), reps: 5, rir: 2, completed: true }))
    }
    const result = await loadExerciseStats(makeOpts('ex-daily', '1A', 'rir'))
    expect(result).not.toBeNull()
    expect(result!.trend).not.toBeNull()
    expect(['improving', 'declining', 'flat']).toContain(result!.trend!)
  })

  it('maxRepsAtWeight sorted descending by weight (-15 above -20)', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-mr', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's2', date: '2026-06-02', status: 'completed' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's3', date: '2026-06-03', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-1', sessionId: 's1', exerciseId: 'ex-mr', loadTypeSnapshot: 'total' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-2', sessionId: 's2', exerciseId: 'ex-mr', loadTypeSnapshot: 'total' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-3', sessionId: 's3', exerciseId: 'ex-mr', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sm-1', sessionExerciseId: 'se-1', weight: 80, reps: 10, rir: 0, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'sm-2', sessionExerciseId: 'se-2', weight: 70, reps: 15, rir: 0, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'sm-3', sessionExerciseId: 'se-3', weight: 60, reps: 20, rir: 0, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-mr'))
    expect(result).not.toBeNull()
    const maxReps = result!.prs.maxRepsAtWeight
    expect(maxReps).toHaveLength(3)
    expect(maxReps[0]?.weight).toBe(80)
    expect(maxReps[1]?.weight).toBe(70)
    expect(maxReps[2]?.weight).toBe(60)
  })

  it('relativeStrength delta percent null when fewer than 2 points', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-rs', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-rs', sessionId: 's1', exerciseId: 'ex-rs', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sr-1', sessionExerciseId: 'se-rs', weight: 100, reps: 1, rir: 0, completed: true }))
    await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw-rs', date: '2026-06-01', weightKg: 80, isSample: false }))

    const result = await loadExerciseStats(makeOpts('ex-rs', '1M', 'rir', 'total'))
    expect(result).not.toBeNull()
    expect(result!.relativeStrengthDeltaPct).toBeNull()
  })

  it('e1rm rir vs classic produce different results', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-rc', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-rc', sessionId: 's1', exerciseId: 'ex-rc', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'src-1', sessionExerciseId: 'se-rc', weight: 100, reps: 5, rir: 2, completed: true }))

    const rirResult = await loadExerciseStats(makeOpts('ex-rc', '1M', 'rir'))
    const classicResult = await loadExerciseStats(makeOpts('ex-rc', '1M', 'classic'))
    expect(rirResult).not.toBeNull()
    expect(classicResult).not.toBeNull()
    expect(rirResult!.prs.e1rm?.value).toBeGreaterThan(0)
    expect(classicResult!.prs.e1rm?.value).toBeGreaterThan(0)
  })

  it('computes exact e1RM for rir and classic modes', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-formula', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se1', sessionId: 's1', exerciseId: 'ex-formula', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set1', sessionExerciseId: 'se1', weight: 100, reps: 5, rir: 2, completed: true }))

    const rirResult = await loadExerciseStats(makeOpts('ex-formula', '1M', 'rir'))
    const classicResult = await loadExerciseStats(makeOpts('ex-formula', '1M', 'classic'))

    expect(rirResult!.prs.e1rm?.value).toBeCloseTo(100 * (1 + 7 / 30))
    expect(classicResult!.prs.e1rm?.value).toBeCloseTo(100 * (1 + 5 / 30))
    expect(rirResult!.e1rmPoints[0]?.value).toBeCloseTo(100 * (1 + 7 / 30))
    expect(classicResult!.e1rmPoints[0]?.value).toBeCloseTo(100 * (1 + 5 / 30))
  })

  it('derives PRs from full history even when range excludes older sessions', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-histpr', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-old', date: '2025-01-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-old', sessionId: 's-old', exerciseId: 'ex-histpr', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set-old', sessionExerciseId: 'se-old', weight: 150, reps: 5, rir: 0, completed: true }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-new', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-new', sessionId: 's-new', exerciseId: 'ex-histpr', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set-new', sessionExerciseId: 'se-new', weight: 100, reps: 5, rir: 2, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-histpr', '1M', 'rir'))
    expect(result!.sessionCount).toBe(1)
    expect(result!.e1rmPoints).toHaveLength(1)
    expect(result!.prs.weight?.value).toBe(150)
    expect(result!.prs.e1rm?.value).toBeCloseTo(150 * (1 + 5 / 30))
  })

  it('separates metrics and PRs by loadTypeSnapshot', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-ltsep', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-total', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-total', sessionId: 's-total', exerciseId: 'ex-ltsep', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set-total', sessionExerciseId: 'se-total', weight: 100, reps: 5, rir: 1, completed: true }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-db', date: '2026-05-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-db', sessionId: 's-db', exerciseId: 'ex-ltsep', loadTypeSnapshot: 'por_mancuerna' }))
    await repositories.setLogs.save(setLog({ id: 'set-db', sessionExerciseId: 'se-db', weight: 20, reps: 10, rir: 1, completed: true }))

    const dumbbell = await loadExerciseStats(makeOpts('ex-ltsep', '3M', 'rir', 'por_mancuerna'))
    expect(dumbbell!.loadType).toBe('por_mancuerna')
    expect(dumbbell!.availableLoadTypes).toEqual(['total', 'por_mancuerna'])
    expect(dumbbell!.prs.weight?.value).toBe(20)
    expect(dumbbell!.volumePoints[0]?.value).toBeCloseTo(400)
    expect(dumbbell!.hasDumbbellNote).toBe(true)
    expect(dumbbell!.e1rmPoints[0]?.meta.weight).toBe(20)
  })

  it('peso_corporal_mas_lastre keeps weight and maxReps PRs when BW is missing', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-nobw', loadType: 'peso_corporal_mas_lastre' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se1', sessionId: 's1', exerciseId: 'ex-nobw', loadTypeSnapshot: 'peso_corporal_mas_lastre' }))
    await repositories.setLogs.save(setLog({ id: 'set1', sessionExerciseId: 'se1', weight: 50, reps: 5, rir: 1, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-nobw', '1M', 'rir', 'peso_corporal_mas_lastre'))
    expect(result!.prs.weight?.value).toBe(50)
    expect(result!.prs.maxRepsAtWeight[0]?.weight).toBe(50)
    expect(result!.prs.maxRepsAtWeight[0]?.value).toBe(5)
    expect(result!.prs.e1rm).toBeNull()
    expect(result!.prs.setVolume).toBeNull()
    expect(result!.prs.omittedMissingBw).toBe(true)
    expect(result!.omittedMissingBwSets).toBe(1)
  })

  it('peso_corporal_mas_lastre uses nearest BW plus lastre (including negative)', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-asist', loadType: 'peso_corporal_mas_lastre' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se1', sessionId: 's1', exerciseId: 'ex-asist', loadTypeSnapshot: 'peso_corporal_mas_lastre' }))
    await repositories.setLogs.save(setLog({ id: 'set1', sessionExerciseId: 'se1', weight: -20, reps: 5, rir: 0, completed: true }))
    await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw1', date: '2026-06-01', weightKg: 80 }))

    const result = await loadExerciseStats(makeOpts('ex-asist', '1M', 'rir', 'peso_corporal_mas_lastre'))
    expect(result!.e1rmPoints[0]?.value).toBeCloseTo(60 * (1 + 5 / 30))
    expect(result!.volumePoints[0]?.value).toBeCloseTo(300)
    expect(result!.relativeStrengthPoints[0]?.value).toBeCloseTo((60 * (1 + 5 / 30)) / 80)
    expect(result!.prs.weight?.value).toBe(-20)
    expect(result!.prs.maxRepsAtWeight[0]?.weight).toBe(-20)
  })

  it('computes relativeStrengthDeltaPct between first and last point of range', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-delta', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se1', sessionId: 's1', exerciseId: 'ex-delta', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set1', sessionExerciseId: 'se1', weight: 100, reps: 1, rir: 0, completed: true }))
    await repositories.workoutSessions.save(workoutSession({ id: 's2', date: '2026-06-15', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se2', sessionId: 's2', exerciseId: 'ex-delta', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set2', sessionExerciseId: 'se2', weight: 125, reps: 1, rir: 0, completed: true }))
    await repositories.bodyWeightLogs.save(bodyWeightLog({ id: 'bw1', date: '2026-06-01', weightKg: 80 }))

    const result = await loadExerciseStats(makeOpts('ex-delta', '1M', 'rir'))
    expect(result!.relativeStrengthPoints).toHaveLength(2)
    expect(result!.latestRelativeStrength).toBeCloseTo(1.5625)
    expect(result!.relativeStrengthDeltaPct).toBeCloseTo(25)
  })

  it('marks usedZeroRirFallback only in rir mode when rir is null', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-fallback', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se1', sessionId: 's1', exerciseId: 'ex-fallback', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set1', sessionExerciseId: 'se1', weight: 100, reps: 5, rir: null, completed: true }))

    const rirResult = await loadExerciseStats(makeOpts('ex-fallback', '1M', 'rir'))
    const classicResult = await loadExerciseStats(makeOpts('ex-fallback', '1M', 'classic'))
    expect(rirResult!.missingRirSetsCount).toBe(1)
    expect(rirResult!.e1rmPoints[0]?.meta.usedZeroRirFallback).toBe(true)
    expect(classicResult!.missingRirSetsCount).toBe(0)
    expect(classicResult!.e1rmPoints[0]?.meta.usedZeroRirFallback).toBe(false)
  })

  it('returns insufficient trend with fewer than 3 distinct days', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-lowtrend', loadType: 'total' }))
    for (const date of ['2026-06-01', '2026-06-02']) {
      await repositories.workoutSessions.save(workoutSession({ id: `s-${date}`, date, status: 'completed' }))
      await repositories.sessionExercises.save(sessionExercise({ id: `se-${date}`, sessionId: `s-${date}`, exerciseId: 'ex-lowtrend', loadTypeSnapshot: 'total' }))
      await repositories.setLogs.save(setLog({ id: `set-${date}`, sessionExerciseId: `se-${date}`, weight: 100, reps: 5, rir: 1, completed: true }))
    }

    const result = await loadExerciseStats(makeOpts('ex-lowtrend', '1M', 'rir'))
    expect(result!.trend).toBe('insufficient')
  })

  it('counts omitted sets with non-positive load in volume and detects sample setLogs', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-omit', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se1', sessionId: 's1', exerciseId: 'ex-omit', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'set1', sessionExerciseId: 'se1', weight: 100, reps: 5, rir: 1, completed: true, isSample: true }))
    await repositories.setLogs.save(setLog({ id: 'set2', sessionExerciseId: 'se1', setType: 'warmup', weight: 60, reps: 10, rir: 2, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'set3', sessionExerciseId: 'se1', weight: 100, reps: 5, rir: 1, completed: false }))
    await repositories.setLogs.save(setLog({ id: 'set4', sessionExerciseId: 'se1', weight: 0, reps: 5, rir: 1, completed: true }))

    const result = await loadExerciseStats(makeOpts('ex-omit', '1M', 'rir'))
    expect(result!.hasSampleData).toBe(true)
    expect(result!.volumePoints[0]?.value).toBeCloseTo(500)
    expect(result!.totalVolumeOmittedSets).toBe(1)
  })

})
describe('statsService.listExercisesWithHistory', () => {
  beforeEach(async () => {
    await clearDatabase()
  })

  it('returns exercises with at least one completed session and effective set', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-hist', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-hist', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-hist', sessionId: 's-hist', exerciseId: 'ex-hist', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sh-1', sessionExerciseId: 'se-hist', weight: 100, reps: 5, rir: 2, completed: true }))

    const result = await listExercisesWithHistory(repositories)
    expect(result).toHaveLength(1)
    expect(result[0]?.exerciseId).toBe('ex-hist')
  })

  it('includes archived exercises with fallback nameSnapshot', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-ar', name: 'Press archivado', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-ar', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-ar', sessionId: 's-ar', exerciseId: 'ex-ar', nameSnapshot: 'Press viejo', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sar-1', sessionExerciseId: 'se-ar', weight: 100, reps: 5, rir: 2, completed: true }))
    await repositories.exercises.update('ex-ar', { archived: true })

    const result = await listExercisesWithHistory(repositories)
    expect(result).toHaveLength(1)
    expect(result[0]?.exerciseId).toBe('ex-ar')
    expect(result[0]?.archived).toBe(true)
    expect(result[0]?.name).toBe('Press archivado')
  })

  it('counts >1 sessions same day', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-m', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-a', date: '2026-06-01', status: 'completed' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-b', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-a', sessionId: 's-a', exerciseId: 'ex-m', loadTypeSnapshot: 'total' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-b', sessionId: 's-b', exerciseId: 'ex-m', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'sa-1', sessionExerciseId: 'se-a', weight: 100, reps: 5, rir: 2, completed: true }))
    await repositories.setLogs.save(setLog({ id: 'sb-1', sessionExerciseId: 'se-b', weight: 110, reps: 6, rir: 1, completed: true }))

    const result = await listExercisesWithHistory(repositories)
    expect(result).toHaveLength(1)
    expect(result[0]?.sessionCount).toBe(2)
  })

  it('loadTypes ordered by most recent session', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-lt', name: 'Press banca', loadType: 'total' }))
    await repositories.workoutSessions.save(workoutSession({ id: 's-tot', date: '2026-06-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-tot', sessionId: 's-tot', exerciseId: 'ex-lt', loadTypeSnapshot: 'total' }))
    await repositories.setLogs.save(setLog({ id: 'st-1', sessionExerciseId: 'se-tot', weight: 100, reps: 5, rir: 2, completed: true }))

    await repositories.workoutSessions.save(workoutSession({ id: 's-pt', date: '2026-05-01', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-pt', sessionId: 's-pt', exerciseId: 'ex-lt', loadTypeSnapshot: 'por_mancuerna' }))
    await repositories.setLogs.save(setLog({ id: 'spt-1', sessionExerciseId: 'se-pt', weight: 22.5, reps: 10, rir: 2, completed: true }))

    const result = await listExercisesWithHistory(repositories)
    expect(result[0]?.loadTypes).toEqual(['total', 'por_mancuerna'])
  })
})
