import { defineStore } from 'pinia'
import { getActiveRoutine, setActiveRoutine, type ActiveRoutine } from '@/services/settings'
import { listRoutineSummaries, type RoutineSummary } from '@/services/routines'

interface SettingsState {
  activeRoutine: ActiveRoutine | null
  summaries: RoutineSummary[]
  loading: boolean
  error: string | null
}

export const useSettingsStore = defineStore('settings', {
  state: (): SettingsState => ({
    activeRoutine: null,
    summaries: [],
    loading: false,
    error: null,
  }),
  actions: {
    async load() {
      this.loading = true
      this.error = null
      try {
        this.summaries = await listRoutineSummaries()
        this.activeRoutine = await getActiveRoutine()
        if (!this.activeRoutine && this.summaries.length > 0) {
          const first = this.summaries[0]
          if (first) {
            await setActiveRoutine(first.routine.id)
            this.activeRoutine = await getActiveRoutine()
          }
        }
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'No se pudieron cargar las rutinas.'
      } finally {
        this.loading = false
      }
    },
    async selectRoutine(id: string) {
      this.error = null
      try {
        await setActiveRoutine(id)
        await this.load()
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'No se pudo activar la rutina.'
      }
    },
  },
})
