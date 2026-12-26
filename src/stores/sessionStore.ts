import { toRaw } from 'vue'
import { defineStore, getActivePinia } from 'pinia'
import { formatCalendarDate, formatRelativeCalendarDate } from '@/domain/dates'
import type { ComparisonResult, SetLog } from '@/domain/types'
import {
  compareWithReference,
  formatSetReferenceText,
  getLastTimeReference,
  matchSetReference,
  resolveSessionBodyWeightKg,
  type LastTimeReference,
} from '@/services/sessionReference'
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

export interface SetView {
  reference: SetLog | null
  referenceText: string
  comparison: ComparisonResult
  relativeDate: string
  exactDate: string
  loadTypeChanged: boolean
  canAutocomplete: boolean
}

interface ReferenceTracker {
  generation: number
  inflight: Map<string, Promise<void>>
}

const referenceTrackers = new WeakMap<object, ReferenceTracker>()

function getTracker(store: object): ReferenceTracker {
  const raw = toRaw(store)
  let tracker = referenceTrackers.get(raw)
  if (!tracker) {
    tracker = { generation: 0, inflight: new Map() }
    referenceTrackers.set(raw, tracker)
  }
  return tracker
}

interface SessionState {
  draft: SessionDraft | null
  loading: boolean
  saving: boolean
  mutating: boolean
  saveState: SaveState
  saveError: string | null
  error: string | null
  lastSavedAt: string | null
  references: Record<string, LastTimeReference | null>
  loadingReferences: Record<string, boolean>
  bodyWeightKg: number | null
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
    references: {},
    loadingReferences: {},
    bodyWeightKg: null,
  }),
  getters: {
    setViews: (state): Record<string, SetView> => {
      const views: Record<string, SetView> = {}
      const draft = state.draft
      if (!draft) return views
      const currentDate = draft.session.date

      for (const exercise of draft.exercises) {
        const ref = state.references[exercise.exerciseId] ?? null
        const loadTypeChanged = ref !== null && ref.loadTypeSnapshot !== exercise.loadTypeSnapshot
        const relativeDate = ref ? formatRelativeCalendarDate(ref.date, currentDate) : ''
        const exactDate = ref ? formatCalendarDate(ref.date) : ''

        for (const set of exercise.sets) {
          const previous = ref ? matchSetReference(ref.sets, set.setType, set.setNumber) : null
          const referenceText =
            ref && previous ? formatSetReferenceText(previous, ref.loadTypeSnapshot, loadTypeChanged) : '—'
          const comparison: ComparisonResult =
            ref && !loadTypeChanged
              ? compareWithReference(set, ref, exercise.loadTypeSnapshot, state.bodyWeightKg)
              : 'neutral'
          const alreadyMatches =
            previous !== null &&
            set.weight === previous.weight &&
            set.reps === previous.reps &&
            set.rir === previous.rir
          const canAutocomplete = previous !== null && !loadTypeChanged && !set.completed && !alreadyMatches

          views[set.id] = {
            reference: previous,
            referenceText,
            comparison,
            relativeDate,
            exactDate,
            loadTypeChanged,
            canAutocomplete,
          }
        }
      }

      return views
    },
  },
  actions: {
    resetReferences() {
      const tracker = getTracker(this)
      tracker.generation += 1
      tracker.inflight.clear()
      this.references = {}
      this.loadingReferences = {}
      this.bodyWeightKg = null
    },
    async loadReference(exerciseId: string): Promise<void> {
      const sessionId = this.draft?.session.id
      if (!sessionId) return
      const tracker = getTracker(this)
      const existing = tracker.inflight.get(exerciseId)
      if (existing) return existing

      const generation = tracker.generation
      this.loadingReferences = { ...this.loadingReferences, [exerciseId]: true }
      const promise = (async () => {
        try {
          const reference = await getLastTimeReference(exerciseId, sessionId)
          if (tracker.generation !== generation || this.draft?.session.id !== sessionId) return
          this.references = { ...this.references, [exerciseId]: reference }
        } catch (error) {
          if (tracker.generation !== generation || this.draft?.session.id !== sessionId) return
          this.references = { ...this.references, [exerciseId]: null }
          this.error = error instanceof Error ? error.message : 'No se pudo cargar la referencia.'
        } finally {
          if (tracker.generation === generation && this.draft?.session.id === sessionId) {
            tracker.inflight.delete(exerciseId)
            const nextLoading = { ...this.loadingReferences }
            delete nextLoading[exerciseId]
            this.loadingReferences = nextLoading
          }
        }
      })()
      tracker.inflight.set(exerciseId, promise)
      return promise
    },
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
      this.resetReferences()
      const tracker = getTracker(this)
      const generation = tracker.generation
      this.loading = true
      this.error = null
      this.saveError = null
      try {
        const active = await getActiveSession()
        if (tracker.generation !== generation) return
        this.draft = active
        this.saveState = active ? 'saved' : 'idle'
        if (active) {
          const bw = await resolveSessionBodyWeightKg(active.session.date)
          if (tracker.generation !== generation || this.draft?.session.id !== active.session.id) return
          this.bodyWeightKg = bw
        }
      } catch (error) {
        if (tracker.generation === generation) {
          this.error = error instanceof Error ? error.message : 'No se pudo cargar la sesión.'
        }
      } finally {
        if (tracker.generation === generation) this.loading = false
      }
    },
    async start(input: StartSessionInput) {
      this.ensureHooks()
      sessionWriter.cancel()
      this.resetReferences()
      const tracker = getTracker(this)
      const generation = tracker.generation
      this.error = null
      this.saveError = null
      this.saving = true
      try {
        const started = await sessionWriter.runExclusive(() => startSession(input))
        if (tracker.generation !== generation) return started
        this.draft = started
        this.saveState = 'saved'
        this.lastSavedAt = nowIso()
        const bw = await resolveSessionBodyWeightKg(started.session.date)
        if (tracker.generation === generation && this.draft?.session.id === started.session.id) {
          this.bodyWeightKg = bw
        }
        return this.draft
      } catch (error) {
        if (tracker.generation === generation) {
          this.error = error instanceof Error ? error.message : 'No se pudo iniciar la sesión.'
        }
        throw error
      } finally {
        if (tracker.generation === generation) this.saving = false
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
    autocompleteSet(sessionExerciseId: string, setId: string): boolean {
      if (!this.draft || this.mutating) return false
      const exercise = this.draft.exercises.find((item) => item.id === sessionExerciseId)
      const set = exercise?.sets.find((item) => item.id === setId)
      if (!exercise || !set || set.completed) return false
      const view = this.setViews[setId]
      if (!view || !view.canAutocomplete || !view.reference) return false
      set.weight = view.reference.weight
      set.reps = view.reference.reps
      set.rir = view.reference.rir
      set.completed = false
      set.completedAt = null
      set.updatedAt = nowIso()
      this.scheduleSave()
      return true
    },
    autocompleteExercise(sessionExerciseId: string): number {
      if (!this.draft || this.mutating) return 0
      const exercise = this.draft.exercises.find((item) => item.id === sessionExerciseId)
      if (!exercise) return 0
      const views = this.setViews
      const now = nowIso()
      let copied = 0
      for (const set of exercise.sets) {
        if (set.completed) continue
        const view = views[set.id]
        if (!view || !view.canAutocomplete || !view.reference) continue
        set.weight = view.reference.weight
        set.reps = view.reference.reps
        set.rir = view.reference.rir
        set.completed = false
        set.completedAt = null
        set.updatedAt = now
        copied += 1
      }
      if (copied > 0) this.scheduleSave()
      return copied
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
          this.resetReferences()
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
        this.resetReferences()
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
    resetAfterImport() {
      this.ensureHooks()
      sessionWriter.cancel()
      this.draft = null
      this.loading = false
      this.saving = false
      this.mutating = false
      this.saveState = 'idle'
      this.saveError = null
      this.error = null
      this.lastSavedAt = null
      this.bodyWeightKg = null
      this.resetReferences()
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
