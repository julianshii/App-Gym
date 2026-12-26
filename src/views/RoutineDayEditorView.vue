<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import ExercisePickerSheet from '@/components/ExercisePickerSheet.vue'
import { formatNumber } from '@/domain/numbers'
import type { Exercise } from '@/domain/types'
import { useRoutinesStore } from '@/stores/routinesStore'
import {
  createRoutineExerciseDraft,
  getRoutineDraft,
  normalizeOrders,
  saveRoutineDraft,
  validateRoutineDraft,
  type RoutineDayDraft,
  type RoutineDayExerciseDraft,
  type RoutineDraft,
} from '@/services/routines'

const route = useRoute()
const router = useRouter()
const store = useRoutinesStore()

const loading = ref(true)
const saving = ref(false)
const draft = ref<RoutineDraft | null>(null)
const initial = ref('')
const entryDraft = ref('')
const errors = ref<Record<string, string>>({})
const discardOpen = ref(false)
const pendingNav = ref<null | (() => void)>(null)
const allowLeave = ref(false)
const pickerOpen = ref(false)
const deleteExerciseId = ref<string | null>(null)

const routineId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const isNewRoutine = computed(() => routineId.value === 'nueva')
const dayId = computed(() => (typeof route.params.dayId === 'string' ? route.params.dayId : null))
const day = computed<RoutineDayDraft | null>(() => draft.value?.days.find((d) => d.id === dayId.value) ?? null)
const title = computed(() => day.value?.name ?? 'Día')
const dirty = computed(() => (draft.value ? JSON.stringify(draft.value) !== initial.value : false))

function snapshot(value: RoutineDraft): string {
  return JSON.stringify(value)
}

async function load() {
  loading.value = true
  errors.value = {}
  try {
    if (!routineId.value) return
    let source: RoutineDraft | null = null
    if (isNewRoutine.value) {
      source = store.activeDraft
    } else {
      source = store.activeDraft?.id === routineId.value ? store.activeDraft : await getRoutineDraft(routineId.value)
    }
    if (!source) {
      errors.value.general = 'No se encontró la rutina.'
      return
    }
    draft.value = JSON.parse(JSON.stringify(source)) as RoutineDraft
    entryDraft.value = snapshot(draft.value)
    initial.value = snapshot(draft.value)
    store.setDraft(draft.value)
    if (!store.exercises.length) await store.load()
  } finally {
    loading.value = false
  }
}

onMounted(() => { void load() })

function markDirty() {
  if (draft.value) {
    store.setDraft(draft.value)
    store.markDraftDirty(true)
  }
}

function moveExercise(index: number, delta: -1 | 1) {
  if (!day.value) return
  const next = [...day.value.exercises]
  const target = index + delta
  if (target < 0 || target >= next.length) return
  const temp = next[index]
  next[index] = next[target]!
  next[target] = temp!
  day.value.exercises = normalizeOrders(next)
  markDirty()
}

function removeExercise(id: string) {
  if (!day.value) return
  day.value.exercises = normalizeOrders(day.value.exercises.filter((e) => e.id !== id))
  deleteExerciseId.value = null
  markDirty()
}

function onPickExercise(exercise: Exercise) {
  if (!day.value) return
  const next = normalizeOrders([...day.value.exercises, createRoutineExerciseDraft(exercise, day.value.exercises.length + 1)])
  day.value.exercises = next
  store.exercises = [...store.exercises.filter((e) => e.id !== exercise.id), exercise]
  markDirty()
}

function updateExercise(item: RoutineDayExerciseDraft, patch: Partial<RoutineDayExerciseDraft>) {
  Object.assign(item, patch)
  markDirty()
}

function exerciseName(item: RoutineDayExerciseDraft): string {
  return store.exercises.find((e) => e.id === item.exerciseId)?.name ?? item.exerciseName
}

function restPlaceholder(item: RoutineDayExerciseDraft): string {
  const ex = store.exercises.find((e) => e.id === item.exerciseId)
  if (!ex) return 'Ej.: 90'
  return `Hereda: ${formatNumber(ex.restSec)} s`
}

function fieldError(itemId: string, field: string): string | undefined {
  return errors.value[`${itemId}:${field}`]
}

async function save() {
  if (!draft.value || saving.value) return
  saving.value = true
  errors.value = {}
  const result = validateRoutineDraft(draft.value)
  if (!result.valid) {
    errors.value.general = result.errors.general ?? result.errors.name ?? 'Revisá los datos antes de guardar.'
    for (const [dId, dayErrors] of Object.entries(result.errors.days)) {
      if (dayErrors.name) errors.value[`${dId}:name`] = dayErrors.name
      for (const [itemId, itemErrors] of Object.entries(dayErrors.exercises)) {
        for (const [k, msg] of Object.entries(itemErrors)) {
          if (msg) errors.value[`${itemId}:${k}`] = msg
        }
      }
    }
    saving.value = false
    return
  }
  try {
    const savedId = await saveRoutineDraft(draft.value)
    allowLeave.value = true
    store.markDraftDirty(false)
    await store.load()
    await router.replace({ path: `/rutinas/${savedId}/editar`, query: { diaGuardado: '1' } })
  } catch (error) {
    errors.value.general = error instanceof Error ? error.message : 'No se pudo guardar el día.'
  } finally {
    saving.value = false
  }
}

function requestBack() {
  if (!dirty.value || allowLeave.value) {
    const target = routineId.value === 'nueva' ? '/rutinas/nueva' : `/rutinas/${routineId.value}/editar`
    void router.replace(target)
    return
  }
  pendingNav.value = () => {
    const target = routineId.value === 'nueva' ? '/rutinas/nueva' : `/rutinas/${routineId.value}/editar`
    void router.replace(target)
  }
  discardOpen.value = true
}

function confirmDiscard() {
  allowLeave.value = true
  discardOpen.value = false
  if (entryDraft.value) {
    const restored = JSON.parse(entryDraft.value) as RoutineDraft
    draft.value = restored
    store.setDraft(restored)
  }
  const nav = pendingNav.value
  pendingNav.value = null
  nav?.()
}

onBeforeRouteLeave((_to, _from, next) => {
  if (allowLeave.value || !dirty.value) {
    next()
    return
  }
  pendingNav.value = () => next()
  discardOpen.value = true
})

const pendingDeleteExercise = computed(() => day.value?.exercises.find((e) => e.id === deleteExerciseId.value) ?? null)
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader :title="title" subtitle="Ejercicios del día">
      <template #actions>
        <BaseButton variant="secondary" aria-label="Volver" @click="requestBack">Volver</BaseButton>
      </template>
    </PageHeader>

    <p v-if="loading" class="text-sm text-text-muted">Cargando...</p>
    <p v-else-if="!draft || !day" class="text-sm text-danger">{{ errors.general || 'No se encontró el día.' }}</p>

    <template v-else>
      <p v-if="errors.general" class="text-sm text-danger">{{ errors.general }}</p>

      <div class="flex items-center justify-between gap-3">
        <p class="text-sm text-text-muted">{{ day.exercises.length }} ejercicio{{ day.exercises.length === 1 ? '' : 's' }}</p>
        <BaseButton @click="pickerOpen = true">Agregar ejercicio</BaseButton>
      </div>

      <EmptyState
        v-if="day.exercises.length === 0"
        title="Este día no tiene ejercicios"
        description="Agregá ejercicios y configurá series, repeticiones y RIR."
      />

      <ul v-else class="flex flex-col gap-4">
        <li v-for="(item, index) in day.exercises" :key="item.id" class="rounded-2xl border border-border bg-surface p-4">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-base font-semibold text-text">{{ exerciseName(item) }}</p>
              <p class="text-xs text-text-muted">Orden {{ item.order }}</p>
            </div>
          </div>

          <div class="mt-4 grid grid-cols-2 gap-3">
            <label class="flex flex-col gap-1">
              <span class="text-xs text-text-muted">Calentamiento</span>
              <input :value="item.warmupSets" type="number" min="0" inputmode="numeric" class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 text-base text-text" @input="updateExercise(item, { warmupSets: Number(($event.target as HTMLInputElement).value || 0) })" />
              <span v-if="fieldError(item.id, 'warmupSets')" class="text-xs text-danger">{{ fieldError(item.id, 'warmupSets') }}</span>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs text-text-muted">Efectivas</span>
              <input :value="item.workingSets" type="number" min="0" inputmode="numeric" class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 text-base text-text" @input="updateExercise(item, { workingSets: Number(($event.target as HTMLInputElement).value || 0) })" />
              <span v-if="fieldError(item.id, 'workingSets')" class="text-xs text-danger">{{ fieldError(item.id, 'workingSets') }}</span>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs text-text-muted">Reps objetivo</span>
              <input :value="item.repRangeText" type="text" inputmode="text" autocomplete="off" placeholder="8-10" class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 text-base text-text" @input="updateExercise(item, { repRangeText: ($event.target as HTMLInputElement).value })" />
              <span v-if="fieldError(item.id, 'repRange')" class="text-xs text-danger">{{ fieldError(item.id, 'repRange') }}</span>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs text-text-muted">RIR objetivo</span>
              <input :value="item.rirTargetText" type="text" inputmode="text" autocomplete="off" placeholder="1-2" class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 text-base text-text" @input="updateExercise(item, { rirTargetText: ($event.target as HTMLInputElement).value })" />
              <span v-if="fieldError(item.id, 'rirTarget')" class="text-xs text-danger">{{ fieldError(item.id, 'rirTarget') }}</span>
            </label>
          </div>

          <label class="mt-3 flex flex-col gap-1">
            <span class="text-xs text-text-muted">Descanso (segundos, opcional)</span>
            <input :value="item.restSec" type="text" inputmode="numeric" autocomplete="off" :placeholder="restPlaceholder(item)" class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 text-base text-text" @input="updateExercise(item, { restSec: ($event.target as HTMLInputElement).value })" />
            <span v-if="!fieldError(item.id, 'restSec')" class="text-xs text-text-muted">Vacío = usa el descanso del ejercicio.</span>
            <span v-if="fieldError(item.id, 'restSec')" class="text-xs text-danger">{{ fieldError(item.id, 'restSec') }}</span>
          </label>

          <label class="mt-3 flex flex-col gap-1">
            <span class="text-xs text-text-muted">Nota rápida</span>
            <input :value="item.note" type="text" class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 text-base text-text" placeholder="Opcional" @input="updateExercise(item, { note: ($event.target as HTMLInputElement).value })" />
          </label>

          <div class="mt-4 grid grid-cols-3 gap-2">
            <BaseButton variant="secondary" block :disabled="index === 0" aria-label="Subir ejercicio" @click="moveExercise(index, -1)">Subir</BaseButton>
            <BaseButton variant="secondary" block :disabled="index === day.exercises.length - 1" aria-label="Bajar ejercicio" @click="moveExercise(index, 1)">Bajar</BaseButton>
            <BaseButton variant="danger" block @click="deleteExerciseId = item.id">Quitar</BaseButton>
          </div>
        </li>
      </ul>

      <div class="sticky bottom-20 mt-2 flex gap-3 bg-bg/95 py-2 backdrop-blur">
        <BaseButton variant="secondary" block :disabled="saving" @click="requestBack">Cancelar</BaseButton>
        <BaseButton block :disabled="saving" @click="save">{{ saving ? 'Guardando...' : 'Guardar día' }}</BaseButton>
      </div>
    </template>

    <ExercisePickerSheet :open="pickerOpen" @update:open="pickerOpen = $event" @select="onPickExercise" />

    <ConfirmSheet
      :open="deleteExerciseId !== null"
      title="Quitar ejercicio"
      :message="pendingDeleteExercise ? `¿Quitás &quot;${exerciseName(pendingDeleteExercise)}&quot; de este día?` : ''"
      confirm-label="Quitar"
      :danger="true"
      @update:open="(v: boolean) => { if (!v) deleteExerciseId = null }"
      @confirm="deleteExerciseId && removeExercise(deleteExerciseId)"
      @cancel="deleteExerciseId = null"
    />

    <ConfirmSheet
      v-model:open="discardOpen"
      title="Descartar cambios"
      message="Tenés cambios sin guardar en este día. Si salís ahora, se pierden."
      confirm-label="Descartar"
      cancel-label="Seguir editando"
      :danger="true"
      @confirm="confirmDiscard"
      @cancel="pendingNav = null"
    />
  </div>
</template>
