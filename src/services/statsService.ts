import { repositories as defaultRepositories, type Repositories } from '@/data'
import { nearestBodyWeight, type NearestBodyWeightResult } from '@/domain/bodyWeight'
import { compareCalendarDates, localDateISO } from '@/domain/dates'
import { e1rm, effectiveLoad, relativeStrength } from '@/domain/load'
import { findPRs, type PRResult, type PRSetInput } from '@/domain/prs'
import { filterByRange, trend } from '@/domain/stats'
import type {
  CalendarDate,
  E1rmMode,
  LoadType,
  MuscleGroup,
  RangeKey,
  SessionExercise,
  SetLog,
  Trend,
  WorkoutSession,
} from '@/domain/types'
import { sessionVolume } from '@/domain/volume'

export interface StatsExerciseOption {
  exerciseId: string
  name: string
  primaryMuscle: MuscleGroup | null
  archived: boolean
  sessionCount: number
  latestDate: CalendarDate
  loadTypes: LoadType[]
}

export interface StatsSeriesPoint<TMeta> {
  date: CalendarDate
  value: number
  meta: TMeta
}

export interface E1rmPointMeta {
  sessionId: string
  date: CalendarDate
  loadType: LoadType
  e1rm: number
  weight: number
  reps: number
  rir: number | null
  lowPrecision: boolean
  usedZeroRirFallback: boolean
  bodyWeightKg: number | null
  bodyWeightDate: CalendarDate | null
  bodyWeightDiffDays: number | null
  isBodyWeightStale: boolean
}

export interface RelativeStrengthPointMeta {
  sessionId: string
  date: CalendarDate
  ratio: number
  e1rm: number
  bodyWeightKg: number
  bodyWeightDate: CalendarDate
  bodyWeightDiffDays: number
  isBodyWeightStale: boolean
}

export interface VolumePointMeta {
  date: CalendarDate
  total: number
  sessionCount: number
  omittedSets: number
  hasDumbbell: boolean
}

export interface ExercisePrSummary {
  weight: PRResult | null
  e1rm: PRResult | null
  setVolume: PRResult | null
  maxRepsAtWeight: PRResult[]
  omittedMissingBw: boolean
  omittedNonPositiveLoad: boolean
}

export interface StaleBodyWeightInfo {
  date: CalendarDate
  diffDays: number
}

export interface ExerciseStatsResult {
  exerciseId: string
  exerciseName: string
  archived: boolean
  loadType: LoadType
  availableLoadTypes: LoadType[]
  range: RangeKey
  e1rmMode: E1rmMode
  sessionCount: number
  totalSessionCount: number
  hasBodyWeightLogs: boolean
  hasSampleData: boolean
  hasDumbbellNote: boolean
  e1rmPoints: StatsSeriesPoint<E1rmPointMeta>[]
  lowPrecisionCount: number
  missingRirSetsCount: number
  omittedMissingBwSets: number
  omittedNonPositiveSets: number
  staleBodyWeightInfo: StaleBodyWeightInfo | null
  trend: Trend
  relativeStrengthPoints: StatsSeriesPoint<RelativeStrengthPointMeta>[]
  latestRelativeStrength: number | null
  relativeStrengthDeltaPct: number | null
  volumePoints: StatsSeriesPoint<VolumePointMeta>[]
  totalVolumeOmittedSets: number
  prs: ExercisePrSummary
}

export interface LoadExerciseStatsOptions {
  exerciseId: string
  range: RangeKey
  e1rmMode: E1rmMode
  loadType?: LoadType | null
  today?: CalendarDate
  repos?: Repositories
}

function isEffectiveCompletedSet(set: SetLog): set is SetLog & { weight: number; reps: number } {
  return (
    set.completed &&
    set.setType !== 'warmup' &&
    set.weight !== null &&
    set.reps !== null &&
    Number.isFinite(set.weight) &&
    Number.isFinite(set.reps) &&
    set.reps > 0
  )
}

function isDateInRange(date: CalendarDate, range: RangeKey, today: CalendarDate): boolean {
  return filterByRange([{ date, value: 0 }], range, today).length > 0
}

function compareSessionsDesc(a: WorkoutSession, b: WorkoutSession): number {
  return (
    compareCalendarDates(b.date, a.date) ||
    (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  )
}

function pickMostSevereStale(
  current: StaleBodyWeightInfo | null,
  nearest: NearestBodyWeightResult | null,
): StaleBodyWeightInfo | null {
  if (!nearest || !nearest.isStale) return current
  if (current === null || nearest.diffDays > current.diffDays) {
    return { date: nearest.log.date, diffDays: nearest.diffDays }
  }
  return current
}

function sortMaxRepsDesc(items: PRResult[]): PRResult[] {
  return [...items].sort(
    (a, b) =>
      (b.weight ?? Number.NEGATIVE_INFINITY) - (a.weight ?? Number.NEGATIVE_INFINITY) ||
      compareCalendarDates(b.date, a.date),
  )
}

export async function listExercisesWithHistory(
  repos: Repositories = defaultRepositories,
): Promise<StatsExerciseOption[]> {
  const [sessions, allSessionExercises, allExercises] = await Promise.all([
    repos.workoutSessions.list(),
    repos.sessionExercises.list(),
    repos.exercises.list(),
  ])

  const completedSessions = new Map<string, WorkoutSession>()
  for (const session of sessions) {
    if (session.status === 'completed') completedSessions.set(session.id, session)
  }
  if (completedSessions.size === 0) return []

  const exercisesById = new Map(allExercises.map((exercise) => [exercise.id, exercise]))

  interface Accumulator {
    exerciseId: string
    name: string
    primaryMuscle: MuscleGroup | null
    archived: boolean
    sessionIds: Set<string>
    latestDate: CalendarDate
    loadTypeDates: Map<LoadType, CalendarDate>
  }

  const byExercise = new Map<string, Accumulator>()

  const relevantSessionExercises = allSessionExercises
    .filter((se) => completedSessions.has(se.sessionId))
    .sort((a, b) => {
      const sessionA = completedSessions.get(a.sessionId)
      const sessionB = completedSessions.get(b.sessionId)
      if (!sessionA || !sessionB) return 0
      return compareSessionsDesc(sessionA, sessionB) || a.order - b.order
    })

  for (const sessionExercise of relevantSessionExercises) {
    const session = completedSessions.get(sessionExercise.sessionId)
    if (!session) continue

    const sets = await repos.setLogs.listBySessionExercise(sessionExercise.id)
    if (!sets.some(isEffectiveCompletedSet)) continue

    const catalog = exercisesById.get(sessionExercise.exerciseId)
    let entry = byExercise.get(sessionExercise.exerciseId)
    if (!entry) {
      entry = {
        exerciseId: sessionExercise.exerciseId,
        name: catalog?.name ?? sessionExercise.nameSnapshot,
        primaryMuscle: catalog?.primaryMuscle ?? null,
        archived: catalog?.archived ?? true,
        sessionIds: new Set<string>(),
        latestDate: session.date,
        loadTypeDates: new Map<LoadType, CalendarDate>(),
      }
      byExercise.set(sessionExercise.exerciseId, entry)
    }

    entry.sessionIds.add(session.id)
    if (compareCalendarDates(session.date, entry.latestDate) > 0) {
      entry.latestDate = session.date
    }

    const existingLoadTypeDate = entry.loadTypeDates.get(sessionExercise.loadTypeSnapshot)
    if (!existingLoadTypeDate || compareCalendarDates(session.date, existingLoadTypeDate) > 0) {
      entry.loadTypeDates.set(sessionExercise.loadTypeSnapshot, session.date)
    }
  }

  return [...byExercise.values()]
    .map<StatsExerciseOption>((entry) => ({
      exerciseId: entry.exerciseId,
      name: entry.name,
      primaryMuscle: entry.primaryMuscle,
      archived: entry.archived,
      sessionCount: entry.sessionIds.size,
      latestDate: entry.latestDate,
      loadTypes: [...entry.loadTypeDates.entries()]
        .sort((a, b) => compareCalendarDates(b[1], a[1]))
        .map(([loadType]) => loadType),
    }))
    .sort(
      (a, b) =>
        compareCalendarDates(b.latestDate, a.latestDate) ||
        a.name.localeCompare(b.name, 'es-AR'),
    )
}

interface LoadedSessionEntry {
  session: WorkoutSession
  sessionExercises: SessionExercise[]
  setsByExercise: Map<string, SetLog[]>
  nearestBw: NearestBodyWeightResult | null
}

export async function loadExerciseStats(
  options: LoadExerciseStatsOptions,
): Promise<ExerciseStatsResult | null> {
  const repos = options.repos ?? defaultRepositories
  const today = options.today ?? localDateISO(new Date())
  const { exerciseId, range, e1rmMode } = options

  const [completedSessions, catalogExercise, bwLogs] = await Promise.all([
    repos.workoutSessions.listCompletedByExercise(exerciseId),
    repos.exercises.get(exerciseId),
    repos.bodyWeightLogs.listDescending(),
  ])

  if (completedSessions.length === 0) return null

  const sortedSessions = [...completedSessions].sort(compareSessionsDesc)
  const bwCache = new Map<CalendarDate, NearestBodyWeightResult | null>()
  const getNearestBw = (date: CalendarDate): NearestBodyWeightResult | null => {
    if (!bwCache.has(date)) {
      bwCache.set(date, nearestBodyWeight(bwLogs, date))
    }
    return bwCache.get(date) ?? null
  }

  const allEntries: LoadedSessionEntry[] = []
  const loadTypeOrder: LoadType[] = []
  const loadTypeSeen = new Set<LoadType>()
  let fallbackName = 'Ejercicio'

  for (const session of sortedSessions) {
    const sessionExercises = (await repos.sessionExercises.listBySession(session.id)).filter(
      (se) => se.exerciseId === exerciseId,
    )
    if (sessionExercises.length === 0) continue

    const setsByExercise = new Map<string, SetLog[]>()
    const keptExercises: SessionExercise[] = []
    for (const se of sessionExercises) {
      const sets = await repos.setLogs.listBySessionExercise(se.id)
      if (!sets.some(isEffectiveCompletedSet)) continue
      setsByExercise.set(se.id, sets)
      keptExercises.push(se)
      if (fallbackName === 'Ejercicio') fallbackName = se.nameSnapshot
      if (!loadTypeSeen.has(se.loadTypeSnapshot)) {
        loadTypeSeen.add(se.loadTypeSnapshot)
        loadTypeOrder.push(se.loadTypeSnapshot)
      }
    }

    if (keptExercises.length === 0) continue

    allEntries.push({
      session,
      sessionExercises: keptExercises,
      setsByExercise,
      nearestBw: getNearestBw(session.date),
    })
  }

  if (loadTypeOrder.length === 0) return null

  const activeLoadType: LoadType =
    options.loadType && loadTypeSeen.has(options.loadType)
      ? options.loadType
      : (loadTypeOrder[0] as LoadType)

  const matchingEntries = allEntries
    .map((entry) => ({
      ...entry,
      sessionExercises: entry.sessionExercises.filter(
        (se) => se.loadTypeSnapshot === activeLoadType,
      ),
    }))
    .filter((entry) => entry.sessionExercises.length > 0)

  const totalSessionCount = matchingEntries.length
  const inRangeEntries = matchingEntries.filter((entry) =>
    isDateInRange(entry.session.date, range, today),
  )

  let hasSampleData = false
  const prInputs: PRSetInput[] = []
  let prsOmittedMissingBw = false
  let prsOmittedNonPositiveLoad = false

  for (const entry of matchingEntries) {
    const bwKg = entry.nearestBw?.log.weightKg ?? null
    if (entry.session.isSample) hasSampleData = true

    for (const se of entry.sessionExercises) {
      if (se.isSample) hasSampleData = true
      const sets = entry.setsByExercise.get(se.id) ?? []
      for (const set of sets) {
        if (!isEffectiveCompletedSet(set)) continue
        if (set.isSample) hasSampleData = true
        if (entry.nearestBw?.log.isSample) hasSampleData = true

        if (activeLoadType !== 'ladrillos') {
          const load = effectiveLoad(activeLoadType, set.weight, bwKg)
          if (load === null) {
            prsOmittedMissingBw = true
          } else if (load <= 0) {
            prsOmittedNonPositiveLoad = true
          }
        }

        prInputs.push({
          set,
          exerciseId,
          sessionId: entry.session.id,
          date: entry.session.date,
          loadType: activeLoadType,
          bodyWeightKg: bwKg,
        })
      }
    }
  }

  const allPrs = findPRs(prInputs, e1rmMode)
  const prs: ExercisePrSummary = {
    weight: allPrs.find((item) => item.kind === 'weight') ?? null,
    e1rm: allPrs.find((item) => item.kind === 'e1rm') ?? null,
    setVolume: allPrs.find((item) => item.kind === 'setVolume') ?? null,
    maxRepsAtWeight: sortMaxRepsDesc(
      allPrs.filter((item) => item.kind === 'maxRepsAtWeight'),
    ),
    omittedMissingBw: prsOmittedMissingBw,
    omittedNonPositiveLoad: prsOmittedNonPositiveLoad,
  }

  const bestE1rmByDay = new Map<CalendarDate, StatsSeriesPoint<E1rmPointMeta>>()
  const volumeByDay = new Map<
    CalendarDate,
    { total: number; sessionIds: Set<string>; omittedSets: number; hasDumbbell: boolean }
  >()

  let missingRirSetsCount = 0
  let omittedMissingBwSets = 0
  let omittedNonPositiveSets = 0
  let totalVolumeOmittedSets = 0
  let staleBodyWeightInfo: StaleBodyWeightInfo | null = null

  for (const entry of inRangeEntries) {
    const bwKg = entry.nearestBw?.log.weightKg ?? null
    const bwDate = entry.nearestBw?.log.date ?? null
    const bwDiffDays = entry.nearestBw?.diffDays ?? null
    const isBwStale = entry.nearestBw?.isStale ?? false

    if (activeLoadType === 'peso_corporal_mas_lastre' || bwKg !== null) {
      staleBodyWeightInfo = pickMostSevereStale(staleBodyWeightInfo, entry.nearestBw)
    }

    const sessionVolumeInputs = []

    for (const se of entry.sessionExercises) {
      const sets = entry.setsByExercise.get(se.id) ?? []
      for (const set of sets) {
        if (!isEffectiveCompletedSet(set)) continue

        sessionVolumeInputs.push({
          set,
          loadType: activeLoadType,
          bodyWeightKg: bwKg,
        })

        if (activeLoadType === 'ladrillos') continue

        const load = effectiveLoad(activeLoadType, set.weight, bwKg)
        if (load === null) {
          omittedMissingBwSets += 1
          continue
        }
        if (load <= 0) {
          omittedNonPositiveSets += 1
          continue
        }

        const usedZeroRirFallback = e1rmMode === 'rir' && set.rir === null
        if (usedZeroRirFallback) missingRirSetsCount += 1

        const estimate = e1rm(
          { load, reps: set.reps, rir: e1rmMode === 'rir' ? set.rir : null },
          e1rmMode,
        )
        if (estimate === null) continue

        const existingBest = bestE1rmByDay.get(entry.session.date)
        if (!existingBest || estimate.value > existingBest.value) {
          bestE1rmByDay.set(entry.session.date, {
            date: entry.session.date,
            value: estimate.value,
            meta: {
              sessionId: entry.session.id,
              date: entry.session.date,
              loadType: activeLoadType,
              e1rm: estimate.value,
              weight: set.weight,
              reps: set.reps,
              rir: set.rir,
              lowPrecision: estimate.lowPrecision,
              usedZeroRirFallback,
              bodyWeightKg: bwKg,
              bodyWeightDate: bwDate,
              bodyWeightDiffDays: bwDiffDays,
              isBodyWeightStale: isBwStale,
            },
          })
        }
      }
    }

    const sessionVol = sessionVolume(sessionVolumeInputs)
    totalVolumeOmittedSets += sessionVol.omittedSets

    if (sessionVol.total > 0) {
      const dayBucket = volumeByDay.get(entry.session.date) ?? {
        total: 0,
        sessionIds: new Set<string>(),
        omittedSets: 0,
        hasDumbbell: activeLoadType === 'por_mancuerna',
      }
      dayBucket.total += sessionVol.total
      dayBucket.sessionIds.add(entry.session.id)
      dayBucket.omittedSets += sessionVol.omittedSets
      volumeByDay.set(entry.session.date, dayBucket)
    }
  }

  const e1rmPoints = [...bestE1rmByDay.values()].sort((a, b) =>
    compareCalendarDates(a.date, b.date),
  )

  const lowPrecisionCount = e1rmPoints.filter((point) => point.meta.lowPrecision).length

  const relativeStrengthPoints: StatsSeriesPoint<RelativeStrengthPointMeta>[] = []
  for (const point of e1rmPoints) {
    if (
      point.meta.bodyWeightKg === null ||
      point.meta.bodyWeightDate === null ||
      point.meta.bodyWeightDiffDays === null
    ) {
      continue
    }
    const ratio = relativeStrength(point.value, point.meta.bodyWeightKg)
    if (ratio === null) continue
    relativeStrengthPoints.push({
      date: point.date,
      value: ratio,
      meta: {
        sessionId: point.meta.sessionId,
        date: point.date,
        ratio,
        e1rm: point.value,
        bodyWeightKg: point.meta.bodyWeightKg,
        bodyWeightDate: point.meta.bodyWeightDate,
        bodyWeightDiffDays: point.meta.bodyWeightDiffDays,
        isBodyWeightStale: point.meta.isBodyWeightStale,
      },
    })
  }

  const latestRelativeStrength =
    relativeStrengthPoints.length > 0
      ? (relativeStrengthPoints[relativeStrengthPoints.length - 1]?.value ?? null)
      : null

  let relativeStrengthDeltaPct: number | null = null
  if (relativeStrengthPoints.length >= 2) {
    const firstRatio = relativeStrengthPoints[0]?.value ?? 0
    const lastRatio = relativeStrengthPoints[relativeStrengthPoints.length - 1]?.value ?? 0
    if (firstRatio > 0) {
      relativeStrengthDeltaPct = ((lastRatio - firstRatio) / firstRatio) * 100
    }
  }

  const volumePoints: StatsSeriesPoint<VolumePointMeta>[] = [...volumeByDay.entries()]
    .map(([date, bucket]) => ({
      date,
      value: bucket.total,
      meta: {
        date,
        total: bucket.total,
        sessionCount: bucket.sessionIds.size,
        omittedSets: bucket.omittedSets,
        hasDumbbell: bucket.hasDumbbell,
      },
    }))
    .sort((a, b) => compareCalendarDates(a.date, b.date))

  const hasBodyWeightLogs = bwLogs.length > 0

  return {
    exerciseId,
    exerciseName: catalogExercise?.name ?? fallbackName,
    archived: catalogExercise?.archived ?? true,
    loadType: activeLoadType,
    availableLoadTypes: loadTypeOrder,
    range,
    e1rmMode,
    sessionCount: inRangeEntries.length,
    totalSessionCount,
    hasBodyWeightLogs,
    hasSampleData,
    hasDumbbellNote: activeLoadType === 'por_mancuerna',
    e1rmPoints,
    lowPrecisionCount,
    missingRirSetsCount,
    omittedMissingBwSets,
    omittedNonPositiveSets,
    staleBodyWeightInfo,
    trend: trend(e1rmPoints.map((point) => ({ date: point.date, value: point.value }))),
    relativeStrengthPoints,
    latestRelativeStrength,
    relativeStrengthDeltaPct,
    volumePoints,
    totalVolumeOmittedSets,
    prs,
  }
}
