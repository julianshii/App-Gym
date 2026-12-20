import { defineStore } from 'pinia'
import { repositories } from '@/data'
import {
  deleteRoutine,
  duplicateRoutine,
  getRoutineDraft,
  listRoutineSummaries,
  saveRoutineDraft,
  type RoutineDraft,
  type RoutineSummary,
} from '@/services/routines'
import type { Exercise } from '@/domain/types'

interface RoutinesState {
  summaries: RoutineSummary[]
  loading: boolean
  error: string | null
  activeDraft: RoutineDraft | null
  activeDraftDirty: boolean
  exercises: Exercise[]
}

export const useRoutinesStore = defineStore('routines', {
  state: (): RoutinesState => ({
    summaries: [],
    loading: false,
    error: null,
    activeDraft: null,
    activeDraftDirty: false,
    exercises: [],
  }),
  actions: {
    async load() {
      this.loading = true
      this.error = null
      try {
        const [summaries, exercises] = await Promise.all([listRoutineSummaries(), repositories.exercises.list()])
        this.summaries = summaries
        this.exercises = exercises.filter((exercise) => !exercise.archived)
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'No se pudieron cargar las rutinas.'
      } finally {
        this.loading = false
      }
    },
    async loadDraft(id: string) {
      this.loading = true
      this.error = null
      try {
        this.activeDraft = await getRoutineDraft(id)
        this.activeDraftDirty = false
        this.exercises = await repositories.exercises.list()
        return this.activeDraft
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'No se pudo cargar la rutina.'
        return null
      } finally {
        this.loading = false
      }
    },
    setDraft(draft: RoutineDraft | null) {
      this.activeDraft = draft
      this.activeDraftDirty = false
    },
    markDraftDirty(dirty = true) {
      this.activeDraftDirty = dirty
    },
    async saveDraft(draft: RoutineDraft) {
      const id = await saveRoutineDraft(draft)
      this.activeDraftDirty = false
      await this.load()
      return id
    },
    async removeRoutine(id: string) {
      await deleteRoutine(id)
      if (this.activeDraft?.id === id) {
        this.activeDraft = null
        this.activeDraftDirty = false
      }
      await this.load()
    },
    async duplicate(id: string) {
      const newId = await duplicateRoutine(id)
      await this.load()
      return newId
    },
    getExerciseName(id: string): string {
      return this.exercises.find((e) => e.id === id)?.name ?? 'Ejercicio eliminado'
    },
  },
})
