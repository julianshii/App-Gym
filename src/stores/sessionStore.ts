import { defineStore, getActivePinia } from 'pinia'
import type { SetLog } from '@/domain/types'
import type { TemplateChange } from '@/services/sessions'
import {
  ActiveSessionExistsError,
  applySessionAction,
  finishSession,
  getActiveSession,
  loadSessionDetail,
  startSession,
  type FinishResult,
  type SessionAction,
  type SessionDraft,
  type StartSessionInput,
} from '@/services/sessions'
import { sessionWriter } from '@/services/sessionWriter'

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

interface SessionState {
  draft: SessionDraft | null
  loading: boolean
  saving: boolean
  mutating: boolean
  saveState: SaveState
  saveError: string | null
  error: string | null
  lastSavedAt: string | null
}

function nowIso(): string {
  return new Date().toISOString()
}

export const useSessionStore = defineStore('session', {
  state: (): SessionState => ({
    draft: null,
    loading: false,
    saving: false,
    mutating: false,
    saveState: 'idle',
    saveError: null,
    error: null,
    lastSavedAt: null,
  }),
  actions: {
    ensureHooks() {
      sessionWriter.setHooks({
        onError: (error) => {
          this.saveState = 'error'
          this.saveError = error instanceof Error ? error.message : 'No se pudo guardar la sesión.'
          this.error = this.saveError
          this.saving = false
        },
      })
    },
    async loadActive() {
      this.ensureHooks()
      this.loading = true
      this.error = null
      this.saveError = null
      try {
        this.draft = await getActiveSession()
        this.saveState = this.draft ? 'saved' : 'idle'
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'No se pudo cargar la sesión.'
      } finally {
        this.loading = false
      }
    },
    async start(input: StartSessionInput) {
      this.ensureHooks()
      sessionWriter.cancel()
      this.error = null
      this.saveError = null
      this.saving = true
      try {
        this.draft = await sessionWriter.runExclusive(() => startSession(input))
        this.saveState = 'saved'
        this.lastSavedAt = nowIso()
        return this.draft
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'No se pudo iniciar la sesión.'
        throw error
      } finally {
        this.saving = false
      }
    },
    scheduleSave() {
      if (!this.draft || this.mutating) return
      this.ensureHooks()
      this.saveState = 'dirty'
      sessionWriter.schedule(this.draft)
    },
    async saveNow() {
      if (!this.draft || this.mutating) return
      this.ensureHooks()
      this.saving = true
      this.saveState = 'saving'
      try {
        sessionWriter.schedule(this.draft)
        await sessionWriter.flush()
        this.saveState = 'saved'
        this.lastSavedAt = nowIso()
        this.error = null
        this.saveError = null
      } catch (error) {
        this.saveState = 'error'
        this.saveError = error instanceof Error ? error.message : 'No se pudo guardar la sesión.'
        this.error = this.saveError
        throw error
      } finally {
        this.saving = false
      }
    },
    async retrySave() {
      await this.saveNow()
    },
    patchSession(patch: Partial<Pick<SessionDraft['session'], 'notes' | 'bodyWeightKg'>>) {
      if (!this.draft || this.mutating) return
      Object.assign(this.draft.session, patch, { updatedAt: nowIso() })
      this.scheduleSave()
    },
    patchExercise(sessionExerciseId: string, note: string) {
      if (this.mutating) return
      const exercise = this.draft?.exercises.find((item) => item.id === sessionExerciseId)
      if (!exercise) return
      exercise.note = note
      exercise.updatedAt = nowIso()
      this.scheduleSave()
    },
    patchSet(sessionExerciseId: string, setId: string, patch: Partial<SetLog>) {
      if (this.mutating) return
      const set = this.draft?.exercises.find((item) => item.id === sessionExerciseId)?.sets.find((item) => item.id === setId)
      if (!set) return
      const wasCompleted = set.completed
      Object.assign(set, patch, { updatedAt: nowIso() })
      if (patch.completed === true && !wasCompleted) set.completedAt = nowIso()
      if (patch.completed === false) set.completedAt = null
      this.scheduleSave()
    },
    async mutate(work: (sessionId: string) => Promise<unknown>) {
      if (!this.draft || this.mutating) return null
      this.ensureHooks()
      const sessionId = this.draft.session.id
      this.mutating = true
      this.error = null
      this.saveError = null
      this.saving = true
      this.saveState = 'saving'
      try {
        await sessionWriter.flush()
        const result = await sessionWriter.runExclusive(() => work(sessionId))
        const reloaded = await loadSessionDetail(sessionId)
        if (!reloaded) throw new Error('No se pudo recargar la sesión.')
        this.draft = reloaded
        this.saveState = 'saved'
        this.lastSavedAt = nowIso()
        return result
      } catch (error) {
        this.saveState = 'error'
        this.saveError = error instanceof Error ? error.message : 'No se pudo actualizar la sesión.'
        this.error = this.saveError
        throw error
      } finally {
        this.mutating = false
        this.saving = false
      }
    },
    async applyAction(action: SessionAction, templateChange: TemplateChange | null = null) {
      return this.mutate((sessionId) => applySessionAction(sessionId, action, templateChange))
    },
    async addSetAction(sessionExerciseId: string, setType: SetLog['setType']) {
      return this.applyAction({ kind: 'add-set', sessionExerciseId, setType })
    },
    async removeSetAction(setId: string) {
      return this.applyAction({ kind: 'remove-set', setId })
    },
    async changeSetTypeAction(setId: string, setType: SetLog['setType']) {
      return this.applyAction({ kind: 'change-set-type', setId, setType })
    },
    async addExerciseAction(exerciseId: string) {
      return this.applyAction({ kind: 'add-exercise', exerciseId })
    },
    async replaceExerciseAction(sessionExerciseId: string, exerciseId: string) {
      return this.applyAction({ kind: 'replace-exercise', sessionExerciseId, exerciseId })
    },
    async removeExerciseAction(sessionExerciseId: string) {
      return this.applyAction({ kind: 'remove-exercise', sessionExerciseId })
    },
    async moveExerciseAction(sessionExerciseId: string, delta: -1 | 1) {
      if (!this.draft || this.mutating) return
      const orderedIds = [...this.draft.exercises].sort((a, b) => a.order - b.order).map((exercise) => exercise.id)
      const index = orderedIds.indexOf(sessionExerciseId)
      const target = index + delta
      if (index < 0 || target < 0 || target >= orderedIds.length) return
      const current = orderedIds[index]
      const other = orderedIds[target]
      if (!current || !other) return
      orderedIds[index] = other
      orderedIds[target] = current
      return this.applyAction({ kind: 'reorder-exercises', orderedIds })
    },
    async finish(): Promise<FinishResult | null> {
      if (!this.draft || this.mutating) return null
      this.ensureHooks()
      const sessionId = this.draft.session.id
      this.mutating = true
      this.error = null
      this.saveError = null
      this.saving = true
      this.saveState = 'saving'
      try {
        await sessionWriter.flush()
        const result = await sessionWriter.runExclusive(() => finishSession(sessionId))
        sessionWriter.cancel(sessionId)
        this.lastSavedAt = nowIso()
        if (result.kind === 'completed') {
          this.draft = null
          this.saveState = 'idle'
        } else {
          this.saveState = 'saved'
        }
        return result
      } catch (error) {
        this.saveState = 'error'
        this.saveError = error instanceof Error ? error.message : 'No se pudo finalizar la sesión.'
        this.error = this.saveError
        throw error
      } finally {
        this.mutating = false
        this.saving = false
      }
    },
    async discard() {
      if (!this.draft || this.mutating) return
      this.ensureHooks()
      const sessionId = this.draft.session.id
      this.mutating = true
      this.error = null
      this.saveError = null
      this.saving = true
      this.saveState = 'saving'
      try {
        sessionWriter.cancel(sessionId)
        await sessionWriter.discard(sessionId)
        this.draft = null
        this.saveState = 'idle'
      } catch (error) {
        this.saveState = 'error'
        this.saveError = error instanceof Error ? error.message : 'No se pudo descartar la sesión.'
        this.error = this.saveError
        throw error
      } finally {
        this.mutating = false
        this.saving = false
      }
    },
  },
})

export async function flushActiveSession(): Promise<void> {
  const pinia = getActivePinia()
  if (!pinia) return
  const store = useSessionStore(pinia)
  if (!store.draft) return
  await store.saveNow()
}

export function isActiveSessionExistsError(error: unknown): boolean {
  return error instanceof ActiveSessionExistsError
}
