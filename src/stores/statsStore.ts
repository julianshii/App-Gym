import { toRaw } from 'vue'
import { defineStore } from 'pinia'
import { repositories } from '@/data'
import { localDateISO } from '@/domain/dates'
import type { CalendarDate, E1rmMode, LoadType, RangeKey } from '@/domain/types'
import {
  listExercisesWithHistory,
  loadExerciseStats,
  type ExerciseStatsResult,
  type StatsExerciseOption,
} from '@/services/statsService'

interface StatsState {
  exercises: StatsExerciseOption[]
  selectedExerciseId: string | null
  selectedLoadType: LoadType | null
  range: RangeKey
  e1rmMode: E1rmMode
  stats: ExerciseStatsResult | null
  loading: boolean
  loadingStats: boolean
  error: string | null
  today: CalendarDate
}

const requestSeqMap = new WeakMap<object, number>()

function nextRequestId(store: object): number {
  const raw = toRaw(store)
  const next = (requestSeqMap.get(raw) ?? 0) + 1
  requestSeqMap.set(raw, next)
  return next
}

function isLatestRequest(store: object, id: number): boolean {
  return requestSeqMap.get(toRaw(store)) === id
}

function isValidRange(value: unknown): value is RangeKey {
  return value === '1M' || value === '3M' || value === '6M' || value === '1A' || value === 'all'
}

export const useStatsStore = defineStore('stats', {
  state: (): StatsState => ({
    exercises: [],
    selectedExerciseId: null,
    selectedLoadType: null,
    range: '1M',
    e1rmMode: 'rir',
    stats: null,
    loading: false,
    loadingStats: false,
    error: null,
    today: localDateISO(new Date()),
  }),
  getters: {
    selectedExercise(state): StatsExerciseOption | null {
      if (!state.selectedExerciseId) return null
      return (
        state.exercises.find((item) => item.exerciseId === state.selectedExerciseId) ?? null
      )
    },
  },
  actions: {
    async init(todayOverride?: CalendarDate) {
      const requestId = nextRequestId(this)
      this.loading = true
      this.error = null
      this.today = todayOverride ?? localDateISO(new Date())

      try {
        const [exercises, savedExerciseId, savedRange] = await Promise.all([
          listExercisesWithHistory(repositories),
          repositories.settings.get('lastStatsExerciseId'),
          repositories.settings.get('lastStatsRange'),
        ])

        if (!isLatestRequest(this, requestId)) return

        this.exercises = exercises
        const nextRange: RangeKey = isValidRange(savedRange) ? savedRange : '1M'
        this.range = nextRange

        if (exercises.length === 0) {
          this.selectedExerciseId = null
          this.selectedLoadType = null
          this.stats = null
          return
        }

        const savedExists =
          savedExerciseId !== null &&
          exercises.some((item) => item.exerciseId === savedExerciseId)
        const resolvedExerciseId = savedExists
          ? savedExerciseId
          : (exercises[0]?.exerciseId ?? null)

        this.selectedExerciseId = resolvedExerciseId
        if (savedExerciseId !== resolvedExerciseId && resolvedExerciseId !== null) {
          void repositories.settings
            .set('lastStatsExerciseId', resolvedExerciseId)
            .catch(() => undefined)
        }

        if (resolvedExerciseId === null) {
          this.stats = null
          return
        }

        this.selectedLoadType = null
        await this.fetchStatsWithId(requestId, resolvedExerciseId, nextRange, this.e1rmMode, null)
      } catch (err) {
        if (!isLatestRequest(this, requestId)) return
        this.error =
          err instanceof Error ? err.message : 'No se pudieron cargar las estadísticas.'
      } finally {
        if (isLatestRequest(this, requestId)) {
          this.loading = false
        }
      }
    },

    async fetchStatsWithId(
      requestId: number,
      exerciseId: string,
      range: RangeKey,
      e1rmMode: E1rmMode,
      loadType: LoadType | null,
    ) {
      this.loadingStats = true
      this.error = null
      try {
        const result = await loadExerciseStats({
          exerciseId,
          range,
          e1rmMode,
          loadType,
          today: this.today,
          repos: repositories,
        })
        if (!isLatestRequest(this, requestId)) return
        this.stats = result
        this.selectedLoadType = result?.loadType ?? null
      } catch (err) {
        if (!isLatestRequest(this, requestId)) return
        this.error =
          err instanceof Error ? err.message : 'No se pudieron calcular las estadísticas.'
      } finally {
        if (isLatestRequest(this, requestId)) {
          this.loadingStats = false
        }
      }
    },

    async selectExercise(exerciseId: string) {
      if (this.selectedExerciseId === exerciseId && this.stats !== null) return
      const requestId = nextRequestId(this)
      this.selectedExerciseId = exerciseId
      this.selectedLoadType = null
      this.today = localDateISO(new Date())
      void repositories.settings
        .set('lastStatsExerciseId', exerciseId)
        .catch(() => undefined)
      await this.fetchStatsWithId(requestId, exerciseId, this.range, this.e1rmMode, null)
    },

    async selectRange(range: RangeKey) {
      if (this.range === range) return
      const requestId = nextRequestId(this)
      this.range = range
      this.today = localDateISO(new Date())
      void repositories.settings.set('lastStatsRange', range).catch(() => undefined)
      if (!this.selectedExerciseId) return
      await this.fetchStatsWithId(
        requestId,
        this.selectedExerciseId,
        range,
        this.e1rmMode,
        this.selectedLoadType,
      )
    },

    async selectLoadType(loadType: LoadType) {
      if (this.selectedLoadType === loadType || !this.selectedExerciseId) return
      const requestId = nextRequestId(this)
      this.selectedLoadType = loadType
      await this.fetchStatsWithId(
        requestId,
        this.selectedExerciseId,
        this.range,
        this.e1rmMode,
        loadType,
      )
    },

    async selectE1rmMode(mode: E1rmMode) {
      if (this.e1rmMode === mode) return
      const requestId = nextRequestId(this)
      this.e1rmMode = mode
      if (!this.selectedExerciseId) return
      await this.fetchStatsWithId(
        requestId,
        this.selectedExerciseId,
        this.range,
        mode,
        this.selectedLoadType,
      )
    },
  },
})
