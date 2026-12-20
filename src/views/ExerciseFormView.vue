<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import ExerciseFormFields from '@/components/ExerciseFormFields.vue'
import { useExercisesStore } from '@/stores/exercisesStore'
import { ExerciseValidationError, type ExerciseInput } from '@/services/exercises'
import type { Exercise } from '@/domain/types'
import { formatNumber } from '@/domain/numbers'

const route = useRoute()
const router = useRouter()
const store = useExercisesStore()

const loading = ref(true)
const saving = ref(false)
const loaded = ref<Exercise | null>(null)
const form = ref<ExerciseInput>({
  name: '',
  primaryMuscle: 'pecho',
  secondaryMuscles: [],
  equipment: 'barra',
  loadType: 'total',
  incrementKg: '2,5',
  restSec: '90',
  notes: '',
})
const initial = ref('')
const errors = ref<Partial<Record<'name' | 'incrementKg' | 'restSec' | 'secondaryMuscles' | 'general', string>>>({})
const discardOpen = ref(false)
const pendingNav = ref<null | (() => void)>(null)
const allowLeave = ref(false)

const id = computed(() => {
  const raw = route.params.id
  return typeof raw === 'string' ? raw : null
})
const isNew = computed(() => !id.value)
const isArchived = computed(() => loaded.value?.archived === true)
const title = computed(() => (isNew.value ? 'Nuevo ejercicio' : isArchived.value ? 'Ejercicio archivado' : 'Editar ejercicio'))
const dirty = computed(() => JSON.stringify(form.value) !== initial.value)

function snapshot(value: ExerciseInput): string {
  return JSON.stringify(value)
}

function fromExercise(exercise: Exercise): ExerciseInput {
  return {
    name: exercise.name,
    primaryMuscle: exercise.primaryMuscle,
    secondaryMuscles: [...exercise.secondaryMuscles],
    equipment: exercise.equipment,
    loadType: exercise.loadType,
    incrementKg: formatNumber(exercise.incrementKg),
    restSec: String(exercise.restSec),
    notes: exercise.notes,
  }
}

async function load() {
  loading.value = true
  errors.value = {}
  try {
    if (!id.value) {
      loaded.value = null
      initial.value = snapshot(form.value)
      return
    }
    const exercise = await store.fetchById(id.value)
    if (!exercise) {
      errors.value = { general: 'No se encontró el ejercicio.' }
      return
    }
    loaded.value = exercise
    form.value = fromExercise(exercise)
    initial.value = snapshot(form.value)
  } finally {
    loading.value = false
  }
}

onMounted(() => { void load() })
watch(() => route.params.id, () => { void load() })

async function save() {
  if (isArchived.value) return
  saving.value = true
  errors.value = {}
  try {
    if (id.value) {
      await store.update(id.value, form.value)
    } else {
      await store.create(form.value)
    }
    allowLeave.value = true
    await router.replace('/rutinas/ejercicios')
  } catch (error) {
    if (error instanceof ExerciseValidationError) errors.value = error.fieldErrors
    else errors.value = { general: error instanceof Error ? error.message : 'No se pudo guardar el ejercicio.' }
  } finally {
    saving.value = false
  }
}

function requestBack() {
  if (!dirty.value || allowLeave.value || isArchived.value) {
    void router.back()
    return
  }
  pendingNav.value = () => router.back()
  discardOpen.value = true
}

function confirmDiscard() {
  allowLeave.value = true
  discardOpen.value = false
  const nav = pendingNav.value
  pendingNav.value = null
  nav?.()
}

onBeforeRouteLeave((_to, _from, next) => {
  if (allowLeave.value || !dirty.value || isArchived.value) {
    next()
    return
  }
  pendingNav.value = () => next()
  discardOpen.value = true
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader :title="title" :subtitle="isArchived ? 'Solo lectura' : 'Completá los datos del ejercicio'">
      <template #actions>
        <BaseButton variant="secondary" aria-label="Volver" @click="requestBack">Volver</BaseButton>
      </template>
    </PageHeader>

    <p v-if="loading" class="text-sm text-text-muted">Cargando...</p>
    <form v-else class="flex flex-col gap-5" @submit.prevent="save">
      <ExerciseFormFields v-model="form" :errors="errors" :disabled="isArchived" :show-archived-note="isArchived" />

      <div v-if="!isArchived" class="sticky bottom-20 mt-2 flex gap-3 bg-bg/95 py-2 backdrop-blur">
        <BaseButton variant="secondary" block :disabled="saving" @click="requestBack">Cancelar</BaseButton>
        <BaseButton type="submit" block :disabled="saving">{{ saving ? 'Guardando...' : 'Guardar' }}</BaseButton>
      </div>
    </form>

    <ConfirmSheet
      v-model:open="discardOpen"
      title="Descartar cambios"
      message="Tenés cambios sin guardar. Si salís ahora, se pierden."
      confirm-label="Descartar"
      cancel-label="Seguir editando"
      :danger="true"
      @confirm="confirmDiscard"
      @cancel="pendingNav = null"
    />
  </div>
</template>
