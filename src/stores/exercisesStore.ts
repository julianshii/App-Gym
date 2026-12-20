import { defineStore } from 'pinia'
import {
  createExercise,
  deleteExerciseWithOutcome,
  getExercise,
  listExercises,
  updateExercise,
  type ExerciseInput,
} from '@/services/exercises'
import type { Exercise } from '@/domain/types'

interface ExercisesState {
  items: Exercise[]
  loading: boolean
  error: string | null
  includeArchived: boolean
  search: string
  muscleFilter: string
}

export const useExercisesStore = defineStore('exercises', {
  state: (): ExercisesState => ({
    items: [],
    loading: false,
    error: null,
    includeArchived: false,
    search: '',
    muscleFilter: 'all',
  }),
  getters: {
    filtered(state): Exercise[] {
      const q = state.search.trim().toLowerCase()
      return state.items.filter((item) => {
        if (!state.includeArchived && item.archived) return false
        if (state.muscleFilter !== 'all' && item.primaryMuscle !== state.muscleFilter) return false
        if (q && !item.name.toLowerCase().includes(q)) return false
        return true
      })
    },
  },
  actions: {
    async load() {
      this.loading = true
      this.error = null
      try {
        this.items = await listExercises({ includeArchived: this.includeArchived })
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'No se pudieron cargar los ejercicios.'
      } finally {
        this.loading = false
      }
    },
    async fetchById(id: string) {
      return getExercise(id)
    },
    async create(input: ExerciseInput) {
      const created = await createExercise(input)
      await this.load()
      return created
    },
    async update(id: string, input: ExerciseInput) {
      const updated = await updateExercise(id, input)
      await this.load()
      return updated
    },
    async remove(id: string) {
      const result = await deleteExerciseWithOutcome(id)
      await this.load()
      return result
    },
  },
})
