import { defineStore } from 'pinia'
import { localDateISO } from '@/domain/dates'
import type { BodyWeightLog, CalendarDate, RangeKey } from '@/domain/types'
import {
  buildBodyWeightChartData,
  deleteBodyWeight,
  listBodyWeightLogs,
  upsertBodyWeight,
  type BodyWeightChartData,
  type BodyWeightInput,
} from '@/services/bodyWeight'

interface BodyWeightState {
  logs: BodyWeightLog[]
  loading: boolean
  saving: boolean
  error: string | null
  range: RangeKey
  showMovingAvg: boolean
  today: CalendarDate
}

export const useBodyWeightStore = defineStore('bodyWeight', {
  state: (): BodyWeightState => ({
    logs: [],
    loading: false,
    saving: false,
    error: null,
    range: '1M',
    showMovingAvg: true,
    today: localDateISO(new Date()),
  }),
  getters: {
    latestLog(state): BodyWeightLog | null {
      return state.logs[0] ?? null
    },
    chartData(state): BodyWeightChartData {
      return buildBodyWeightChartData(state.logs, state.range, state.today)
    },
  },
  actions: {
    refreshToday() {
      this.today = localDateISO(new Date())
    },
    async load() {
      this.loading = true
      this.error = null
      this.refreshToday()
      try {
        this.logs = await listBodyWeightLogs()
      } catch (err) {
        this.error = err instanceof Error ? err.message : 'No se pudieron cargar los registros.'
      } finally {
        this.loading = false
      }
    },
    async upsert(input: BodyWeightInput, todayOverride?: CalendarDate): Promise<BodyWeightLog | null> {
      this.saving = true
      this.error = null
      const effectiveToday = todayOverride ?? localDateISO(new Date())
      this.today = effectiveToday
      try {
        const saved = await upsertBodyWeight(input, undefined, effectiveToday)
        this.logs = await listBodyWeightLogs()
        return saved
      } catch (err) {
        this.error = err instanceof Error ? err.message : 'No se pudo guardar el peso.'
        return null
      } finally {
        this.saving = false
      }
    },
    async remove(id: string): Promise<boolean> {
      this.error = null
      try {
        await deleteBodyWeight(id)
        this.logs = await listBodyWeightLogs()
        return true
      } catch (err) {
        this.error = err instanceof Error ? err.message : 'No se pudo borrar el registro.'
        return false
      }
    },
    setRange(range: RangeKey) {
      this.range = range
    },
    toggleMovingAvg() {
      this.showMovingAvg = !this.showMovingAvg
    },
  },
})
