<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ExerciseFormFields from '@/components/ExerciseFormFields.vue'
import { useExercisesStore } from '@/stores/exercisesStore'
import { ExerciseValidationError, type ExerciseInput } from '@/services/exercises'
import type { Exercise } from '@/domain/types'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [value: boolean]; select: [exercise: Exercise] }>()

const store = useExercisesStore()
const query = ref('')
const creating = ref(false)
const saving = ref(false)
const searchInputRef = ref<HTMLInputElement | null>(null)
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
const errors = ref<Partial<Record<'name' | 'incrementKg' | 'restSec' | 'secondaryMuscles' | 'general', string>>>({})

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return store.items.filter((e) => !e.archived && (!q || e.name.toLowerCase().includes(q)))
})

function onSearchSubmit() {
  searchInputRef.value?.blur()
}

watch(() => props.open, async (open) => {
  if (open) {
    query.value = ''
    creating.value = false
    errors.value = {}
    await store.load()
  }
})

function close() {
  emit('update:open', false)
}

function pick(exercise: Exercise) {
  emit('select', exercise)
  close()
}

function startCreate() {
  creating.value = true
  errors.value = {}
  form.value = { name: query.value.trim(), primaryMuscle: 'pecho', secondaryMuscles: [], equipment: 'barra', loadType: 'total', incrementKg: '2,5', restSec: '90', notes: '' }
}

async function saveNew() {
  saving.value = true
  errors.value = {}
  try {
    const created = await store.create(form.value)
    creating.value = false
    emit('select', created)
    close()
  } catch (error) {
    if (error instanceof ExerciseValidationError) errors.value = error.fieldErrors
    else errors.value = { general: error instanceof Error ? error.message : 'No se pudo guardar el ejercicio.' }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BottomSheet :open="open" title="Elegir ejercicio" @update:open="emit('update:open', $event)" @close="close">
    <div v-if="!creating" class="flex flex-col gap-3">
      <form role="search" @submit.prevent="onSearchSubmit">
        <input
          ref="searchInputRef"
          :value="query"
          type="search"
          enterkeyhint="search"
          class="min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base text-text"
          placeholder="Buscar ejercicio"
          aria-label="Buscar ejercicio"
          @input="query = ($event.target as HTMLInputElement).value"
        />
      </form>
      <BaseButton variant="secondary" block @click="startCreate">Crear ejercicio nuevo</BaseButton>

      <div class="max-h-[50svh] overflow-y-auto">
        <p v-if="store.loading" class="px-1 py-4 text-sm text-text-muted">Cargando ejercicios...</p>
        <p v-else-if="filtered.length === 0" class="px-1 py-4 text-sm text-text-muted">No hay ejercicios para mostrar.</p>
        <ul v-else class="flex flex-col gap-2">
          <li v-for="exercise in filtered" :key="exercise.id">
            <button
              type="button"
              class="min-h-12 w-full rounded-xl border border-border bg-surface px-4 py-3 text-left text-sm text-text"
              @click="pick(exercise)"
            >
              <span class="block font-medium">{{ exercise.name }}</span>
              <span class="block text-xs text-text-muted">{{ exercise.primaryMuscle }}</span>
            </button>
          </li>
        </ul>
      </div>
    </div>

    <div v-else class="flex flex-col gap-4">
      <ExerciseFormFields v-model="form" :errors="errors" />
      <div class="flex gap-3">
        <BaseButton variant="secondary" block :disabled="saving" @click="creating = false">Volver</BaseButton>
        <BaseButton block :disabled="saving" @click="saveNew">{{ saving ? 'Guardando...' : 'Guardar y usar' }}</BaseButton>
      </div>
    </div>
  </BottomSheet>
</template>
