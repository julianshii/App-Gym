<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import NumberStepper from '@/components/ui/NumberStepper.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { localDateISO } from '@/domain/dates'
import { LOAD_TYPE_LABELS, SET_TYPE_LABELS, formatLoadUnit } from '@/domain/labels'
import type { SetType } from '@/domain/types'
import { renumberSets } from '@/domain/volume'
import {
  deleteCompletedSession,
  loadCompletedSession,
  updateCompletedSession,
  type HistoryValidationError,
} from '@/services/history'
import type { SessionDraft } from '@/services/sessions'

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const saving = ref(false)
const error = ref<string | null>(null)
const saveError = ref<string | null>(null)
const draft = ref<SessionDraft | null>(null)
const confirmDelete = ref(false)

const sessionId = computed(() => String(route.params.id ?? ''))
const today = computed(() => localDateISO(new Date()))

function isValidationError(err: unknown): err is HistoryValidationError {
  return err instanceof Error && err.name === 'HistoryValidationError'
}

async function load() {
  loading.value = true
  error.value = null
  try {
    draft.value = await loadCompletedSession(sessionId.value)
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'No se pudo cargar la sesión.'
  } finally {
    loading.value = false
  }
}

function removeSet(exerciseIndex: number, setId: string) {
  const current = draft.value
  if (!current) return
  const exercise = current.exercises[exerciseIndex]
  if (!exercise) return
  const nextSets = renumberSets(exercise.sets.filter((set) => set.id !== setId))
  const nextExercises = current.exercises.map((item, index) =>
    index === exerciseIndex ? { ...item, sets: nextSets } : item,
  )
  draft.value = { ...current, exercises: nextExercises }
}

function removeExercise(exerciseIndex: number) {
  const current = draft.value
  if (!current) return
  draft.value = {
    ...current,
    exercises: current.exercises.filter((_, index) => index !== exerciseIndex),
  }
}

function setTypeLabel(type: SetType): string {
  return SET_TYPE_LABELS[type]
}

async function save() {
  if (!draft.value || saving.value) return
  saving.value = true
  saveError.value = null
  try {
    draft.value = await updateCompletedSession(draft.value)
  } catch (err) {
    if (isValidationError(err)) {
      saveError.value = err.message
    } else {
      saveError.value = err instanceof Error ? err.message : 'No se pudo guardar la sesión.'
    }
  } finally {
    saving.value = false
  }
}

async function confirmDeleteSession() {
  if (!draft.value) return
  saving.value = true
  saveError.value = null
  try {
    await deleteCompletedSession(draft.value.session.id)
    await router.replace('/historial')
  } catch (err) {
    saveError.value = err instanceof Error ? err.message : 'No se pudo borrar la sesión.'
  } finally {
    saving.value = false
    confirmDelete.value = false
  }
}

onMounted(() => {
  load().catch(() => undefined)
})
</script>

<template>
  <div class="flex flex-col gap-4 pb-4">
    <PageHeader title="Sesión" subtitle="Editar historial">
      <template #actions>
        <BaseButton variant="secondary" size="sm" @click="router.push('/historial')">Volver</BaseButton>
      </template>
    </PageHeader>

    <p v-if="error" class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
      {{ error }}
    </p>

    <div v-if="loading" class="rounded-2xl border border-border bg-surface p-4 text-sm text-text-muted">
      Cargando sesión...
    </div>

    <EmptyState
      v-else-if="!draft"
      title="No encontramos la sesión"
      description="Puede que haya sido borrada o que no esté completada."
    >
      <BaseButton @click="router.replace('/historial')">Ir al historial</BaseButton>
    </EmptyState>

    <template v-else>
      <section class="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="truncate text-lg font-semibold text-text">{{ draft.session.dayNameSnapshot }}</p>
            <p class="mt-1 text-sm text-text-muted">Los nombres y tipos quedan como snapshot.</p>
          </div>
          <BaseButton
            variant="secondary"
            size="sm"
            @click="router.push({ name: 'session-summary', params: { id: draft.session.id } })"
          >
            Ver resumen
          </BaseButton>
        </div>

        <label class="flex flex-col gap-1.5 text-sm text-text-muted">
          Fecha
          <input
            v-model="draft.session.date"
            type="date"
            :max="today"
            class="min-h-12 w-full rounded-xl border border-border bg-surface-raised px-3 text-base text-text"
          />
        </label>

        <label class="flex flex-col gap-1.5 text-sm text-text-muted">
          Notas
          <textarea
            v-model="draft.session.notes"
            rows="3"
            class="w-full rounded-xl border border-border bg-surface-raised px-3 py-3 text-base text-text"
            placeholder="Cómo salió la sesión"
          />
        </label>
      </section>

      <p v-if="saveError" class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
        {{ saveError }}
      </p>

      <section
        v-for="(exercise, exerciseIndex) in draft.exercises"
        :key="exercise.id"
        class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 class="truncate text-base font-semibold text-text">{{ exercise.nameSnapshot }}</h2>
            <p class="mt-1 text-xs text-text-muted">
              Descanso {{ exercise.restSecSnapshot }} s · incremento {{ exercise.incrementSnapshot }}
              {{ formatLoadUnit(exercise.loadTypeSnapshot, exercise.incrementSnapshot) }}
            </p>
          </div>
          <BaseButton variant="secondary" size="sm" class="text-danger" @click="removeExercise(exerciseIndex)">
            Quitar
          </BaseButton>
        </div>

        <div v-for="set in exercise.sets" :key="set.id" class="rounded-xl border border-border bg-surface-raised p-3">
          <div class="mb-3 flex items-center justify-between gap-2">
            <p class="text-sm font-medium text-text">
              {{ setTypeLabel(set.setType) }} {{ set.setNumber }}
            </p>
            <div class="flex items-center gap-2">
              <label class="flex min-h-12 items-center gap-2 text-sm text-text-muted">
                <input v-model="set.completed" type="checkbox" class="h-5 w-5 accent-accent" />
                Hecha
              </label>
              <button
                type="button"
                class="min-h-12 rounded-lg px-2 text-sm text-danger"
                @click="removeSet(exerciseIndex, set.id)"
              >
                Borrar
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3">
            <NumberStepper
              v-model="set.weight"
              :label="LOAD_TYPE_LABELS[exercise.loadTypeSnapshot]"
              :step="exercise.loadTypeSnapshot === 'ladrillos' ? 1 : (exercise.incrementSnapshot || 1)"
              :min="exercise.loadTypeSnapshot === 'ladrillos' ? 0 : undefined"
              :integer="exercise.loadTypeSnapshot === 'ladrillos'"
              :inputmode="exercise.loadTypeSnapshot === 'ladrillos' ? 'numeric' : 'decimal'"
            />
            <div class="grid grid-cols-2 gap-3">
              <NumberStepper v-model="set.reps" label="Reps" :step="1" :min="0" :integer="true" inputmode="numeric" />
              <NumberStepper v-model="set.rir" label="RIR" :step="1" :min="0" :integer="true" inputmode="numeric" />
            </div>
          </div>
        </div>

        <p v-if="exercise.sets.length === 0" class="text-sm text-text-muted">
          Sin series. Si guardás así, el ejercicio queda sin series.
        </p>
      </section>

      <EmptyState
        v-if="draft.exercises.length === 0"
        title="Sesión sin ejercicios"
        description="Podés guardar la sesión vacía o borrarla por completo."
      />

      <div class="flex flex-col gap-3">
        <BaseButton :loading="saving" :disabled="saving" @click="save">Guardar cambios</BaseButton>
        <BaseButton variant="danger" :disabled="saving" @click="confirmDelete = true">Borrar sesión</BaseButton>
      </div>

      <ConfirmSheet
        :open="confirmDelete"
        title="Borrar sesión"
        message="Esta acción elimina la sesión completada y sus series. El catálogo de ejercicios no se toca."
        confirm-label="Borrar sesión"
        cancel-label="Cancelar"
        danger
        require-checkbox="Entiendo que esta sesión se va a borrar para siempre"
        @update:open="confirmDelete = $event"
        @confirm="confirmDeleteSession"
      />
    </template>
  </div>
</template>
