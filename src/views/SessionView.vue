<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SessionExerciseCard from '@/components/session/SessionExerciseCard.vue'
import TemplateSyncSheet from '@/components/session/TemplateSyncSheet.vue'
import ExercisePickerSheet from '@/components/ExercisePickerSheet.vue'
import { getTemplateSyncTarget, type SessionAction, type TemplateChange, type TemplateSyncMode } from '@/services/sessions'
import { useSessionStore } from '@/stores/sessionStore'
import type { Exercise, SetLog, SetType } from '@/domain/types'

const router = useRouter()
const session = useSessionStore()
const confirmDiscard = ref(false)
const confirmEmpty = ref(false)
const confirmFinish = ref(false)
const pickerOpen = ref(false)
const pickerMode = ref<{ kind: 'add' } | { kind: 'replace'; sessionExerciseId: string; previousExerciseId: string; order: number } | null>(null)
const syncOpen = ref(false)
const pendingSync = ref<{ action: SessionAction; change: TemplateChange; exerciseName: string } | null>(null)

let disposed = false

const saveLabel = {
  idle: '',
  dirty: 'Guardando...',
  saving: 'Guardando...',
  saved: 'Guardado',
  error: 'No se pudo guardar',
} as const

const exerciseIdsKey = computed(() => {
  const ids = new Set((session.draft?.exercises ?? []).map((exercise) => exercise.exerciseId))
  return [...ids].sort().join(',')
})

const referenceWatchKey = computed(() => {
  const sessionId = session.draft?.session.id ?? ''
  if (!sessionId || !exerciseIdsKey.value) return ''
  return `${sessionId}|${exerciseIdsKey.value}`
})

watch(
  referenceWatchKey,
  (value) => {
    if (!value) return
    const parts = value.split('|')
    const idsPart = parts[1] ?? ''
    for (const exerciseId of idsPart.split(',')) {
      if (exerciseId && !(exerciseId in session.references)) {
        session.loadReference(exerciseId).catch(() => undefined)
      }
    }
  },
  { immediate: true },
)

const finishMessage = computed(() => {
  const sets = (session.draft?.exercises ?? []).flatMap((exercise) => exercise.sets)
  const discarded = sets.filter((set) => set.completed === false && (set.weight !== null || set.reps !== null)).length
  if (discarded === 0) return 'Se guardarán solo las series marcadas como hechas con repeticiones > 0.'
  return discarded === 1
    ? 'Hay 1 serie con datos sin marcar como hecha; se descartará al finalizar.'
    : `Hay ${discarded} series con datos sin marcar como hechas; se descartarán al finalizar.`
})

async function flushIfVisibleHidden() {
  if (disposed || document.visibilityState !== 'hidden') return
  try {
    await session.saveNow()
  } catch {
    return
  }
}

async function flushOnPageHide() {
  if (disposed) return
  try {
    await session.saveNow()
  } catch {
    return
  }
}

function retrySave() {
  session.retrySave().catch(() => undefined)
}

onMounted(async () => {
  disposed = false
  document.addEventListener('visibilitychange', flushIfVisibleHidden)
  window.addEventListener('pagehide', flushOnPageHide)
  await session.loadActive()
  if (disposed) return
  if (!session.draft) {
    await router.replace('/')
  }
})

onUnmounted(() => {
  disposed = true
  document.removeEventListener('visibilitychange', flushIfVisibleHidden)
  window.removeEventListener('pagehide', flushOnPageHide)
})

onBeforeRouteLeave(async () => {
  try {
    await session.saveNow()
  } catch {
    return false
  }
  return true
})

function openAddExercise() {
  pickerMode.value = { kind: 'add' }
  pickerOpen.value = true
}

function openReplace(exerciseId: string, previousExerciseId: string, order: number) {
  pickerMode.value = { kind: 'replace', sessionExerciseId: exerciseId, previousExerciseId, order }
  pickerOpen.value = true
}

async function runSync(action: SessionAction, change: TemplateChange, exerciseName: string) {
  if (!session.draft) return
  try {
    const target = await getTemplateSyncTarget(session.draft.session.id)
    if (!target.available) {
      await session.applyAction(action)
      return
    }
    pendingSync.value = { action, change, exerciseName }
    syncOpen.value = true
  } catch {
    return
  }
}

async function handlePicked(exercise: Exercise) {
  const mode = pickerMode.value
  pickerMode.value = null
  if (!session.draft || !mode) return
  if (mode.kind === 'add') {
    const change: TemplateChange = { kind: 'add', exerciseId: exercise.id, order: session.draft.exercises.length + 1 }
    await runSync({ kind: 'add-exercise', exerciseId: exercise.id }, change, exercise.name)
    return
  }
  const change: TemplateChange = {
    kind: 'replace',
    previousExerciseId: mode.previousExerciseId,
    exerciseId: exercise.id,
    order: mode.order,
  }
  await runSync({ kind: 'replace-exercise', sessionExerciseId: mode.sessionExerciseId, exerciseId: exercise.id }, change, exercise.name)
}

async function handleSyncMode(mode: TemplateSyncMode) {
  const pending = pendingSync.value
  pendingSync.value = null
  if (!pending || mode === 'cancel') return
  try {
    await session.applyAction(pending.action, mode === 'also-routine' ? pending.change : null)
  } catch {
    return
  }
}

async function removeExercise(sessionExerciseId: string, exerciseId: string, order: number, exerciseName: string) {
  const change: TemplateChange = { kind: 'remove', exerciseId, order }
  await runSync({ kind: 'remove-exercise', sessionExerciseId }, change, exerciseName)
}

async function moveExercise(sessionExerciseId: string, delta: -1 | 1, exerciseName: string) {
  if (!session.draft) return
  const ordered = [...session.draft.exercises].sort((a, b) => a.order - b.order)
  const ids = ordered.map((item) => item.id)
  const index = ids.indexOf(sessionExerciseId)
  const target = index + delta
  if (index < 0 || target < 0 || target >= ids.length) return
  const current = ids[index]
  const other = ids[target]
  if (!current || !other) return
  ids[index] = other
  ids[target] = current
  const change: TemplateChange = {
    kind: 'reorder',
    orderedExerciseIds: ids.map((id) => ordered.find((item) => item.id === id)?.exerciseId ?? '').filter((id): id is string => id !== ''),
  }
  await runSync({ kind: 'reorder-exercises', orderedIds: ids }, change, exerciseName)
}

async function finish() {
  confirmFinish.value = false
  try {
    const result = await session.finish()
    if (!result) return
    if (result.kind === 'empty') {
      confirmEmpty.value = true
      return
    }
    await router.replace('/')
  } catch {
    return
  }
}

async function discard() {
  try {
    await session.discard()
    confirmDiscard.value = false
    confirmEmpty.value = false
    await router.replace('/')
  } catch {
    return
  }
}

function patchSet(sessionExerciseId: string, setId: string, patch: Partial<SetLog>) {
  session.patchSet(sessionExerciseId, setId, patch)
}

function changeType(setId: string, setType: SetType) {
  session.changeSetTypeAction(setId, setType).catch(() => undefined)
}

function addSet(sessionExerciseId: string, setType: SetType) {
  session.addSetAction(sessionExerciseId, setType).catch(() => undefined)
}

function removeSet(setId: string) {
  session.removeSetAction(setId).catch(() => undefined)
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader :title="session.draft?.session.dayNameSnapshot ?? 'Sesión'" subtitle="Registrá tus series">
      <template #actions>
        <span class="min-h-12 px-2 text-xs text-text-muted">{{ saveLabel[session.saveState] }}</span>
      </template>
    </PageHeader>

    <p v-if="session.error" class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">{{ session.error }}</p>
    <p v-if="session.saveState === 'error'" class="flex items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
      <span>No se pudo guardar.</span>
      <button type="button" class="min-h-12 rounded-xl border border-danger/40 px-3 font-semibold" @click="retrySave">Reintentar</button>
    </p>

    <section v-if="session.draft" class="rounded-2xl border border-border bg-surface p-4">
      <label class="flex flex-col gap-2 text-sm text-text-muted">
        Notas de la sesión
        <textarea
          :value="session.draft.session.notes"
          rows="2"
          class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 py-2 text-sm text-text"
          @input="session.patchSession({ notes: ($event.target as HTMLTextAreaElement).value })"
        />
      </label>
    </section>

    <div v-if="session.draft" class="flex flex-col gap-3">
      <SessionExerciseCard
        v-for="(exercise, index) in session.draft.exercises"
        :key="exercise.id"
        :exercise="exercise"
        :can-move-up="index > 0"
        :can-move-down="index < session.draft.exercises.length - 1"
        :reference="session.references[exercise.exerciseId] ?? null"
        :loading-reference="Boolean(session.loadingReferences[exercise.exerciseId])"
        :session-date="session.draft.session.date"
        :set-views="session.setViews"
        @patch-set="(setId, patch) => patchSet(exercise.id, setId, patch)"
        @change-type="changeType"
        @add-set="(type) => addSet(exercise.id, type)"
        @remove-set="removeSet"
        @autocomplete-set="(setId) => session.autocompleteSet(exercise.id, setId)"
        @autocomplete-exercise="session.autocompleteExercise(exercise.id)"
        @note="session.patchExercise(exercise.id, $event)"
        @replace="openReplace(exercise.id, exercise.exerciseId, exercise.order)"
        @remove="removeExercise(exercise.id, exercise.exerciseId, exercise.order, exercise.nameSnapshot)"
        @move="(delta) => moveExercise(exercise.id, delta, exercise.nameSnapshot)"
      />

      <BaseButton variant="secondary" block @click="openAddExercise">Agregar ejercicio</BaseButton>
    </div>

    <div v-if="session.draft" class="mt-2 grid grid-cols-2 gap-3 pb-4">
      <BaseButton variant="secondary" block @click="confirmDiscard = true">Descartar</BaseButton>
      <BaseButton block @click="confirmFinish = true">Finalizar sesión</BaseButton>
    </div>

    <ExercisePickerSheet :open="pickerOpen" @update:open="pickerOpen = $event" @select="handlePicked" />
    <TemplateSyncSheet
      :open="syncOpen"
      :exercise-name="pendingSync?.exerciseName ?? ''"
      @update:open="syncOpen = $event"
      @mode="handleSyncMode"
    />
    <ConfirmSheet
      v-model:open="confirmDiscard"
      title="Descartar sesión"
      message="Se va a borrar la sesión en curso y sus series."
      confirm-label="Descartar"
      :danger="true"
      @confirm="discard"
    />
    <ConfirmSheet
      v-model:open="confirmFinish"
      title="Finalizar sesión"
      :message="finishMessage"
      confirm-label="Finalizar"
      cancel-label="Seguir entrenando"
      @confirm="finish"
    />
    <ConfirmSheet
      v-model:open="confirmEmpty"
      title="No hay series completadas"
      message="Esta sesión no tiene series útiles. Podés seguir entrenando o descartarla."
      confirm-label="Descartar sesión"
      cancel-label="Seguir entrenando"
      :danger="true"
      @confirm="discard"
    />
  </div>
</template>
