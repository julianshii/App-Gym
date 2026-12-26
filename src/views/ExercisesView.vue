<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { EQUIPMENT_LABELS, LOAD_TYPE_LABELS, MUSCLE_GROUP_LABELS, MUSCLE_GROUPS } from '@/domain/labels'
import { formatNumber } from '@/domain/numbers'
import type { Exercise } from '@/domain/types'
import { useExercisesStore } from '@/stores/exercisesStore'

const router = useRouter()
const store = useExercisesStore()
const confirmOpen = ref(false)
const pendingDelete = ref<Exercise | null>(null)
const deleting = ref(false)
const feedback = ref<string | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)

function onSearchSubmit() {
  searchInputRef.value?.blur()
}

const muscleOptions = [{ value: 'all', label: 'Todos' }, ...MUSCLE_GROUPS.map((m) => ({ value: m, label: MUSCLE_GROUP_LABELS[m] }))]

onMounted(() => {
  void store.load()
})

const hasFilters = computed(() => store.search.trim().length > 0 || store.muscleFilter !== 'all')

function openCreate() {
  void router.push('/rutinas/ejercicios/nuevo')
}

function openEdit(exercise: Exercise) {
  void router.push(`/rutinas/ejercicios/${exercise.id}`)
}

function askDelete(exercise: Exercise) {
  pendingDelete.value = exercise
  confirmOpen.value = true
}

async function confirmDelete() {
  if (!pendingDelete.value) return
  deleting.value = true
  feedback.value = null
  try {
    const result = await store.remove(pendingDelete.value.id)
    feedback.value =
      result.outcome === 'archived'
        ? `"${pendingDelete.value.name}" se archivó porque ya tiene historial. Se quitó de las rutinas y el historial se conserva.`
        : `"${pendingDelete.value.name}" se eliminó.`
  } catch (error) {
    feedback.value = error instanceof Error ? error.message : 'No se pudo borrar el ejercicio.'
  } finally {
    deleting.value = false
    confirmOpen.value = false
    pendingDelete.value = null
  }
}

const deleteMessage = computed(() => {
  if (!pendingDelete.value) return ''
  return `Si "${pendingDelete.value.name}" ya se usó en sesiones, se va a archivar (no se borra), se va a quitar de las rutinas y el historial de sesiones se conserva. Si no se usó, se elimina.`
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader title="Ejercicios" subtitle="Catálogo para tus rutinas y sesiones">
      <template #actions>
        <BaseButton @click="openCreate">Nuevo</BaseButton>
      </template>
    </PageHeader>

    <div class="flex flex-col gap-3">
      <form role="search" @submit.prevent="onSearchSubmit">
        <input
          ref="searchInputRef"
          :value="store.search"
          type="search"
          enterkeyhint="search"
          class="min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base text-text"
          placeholder="Buscar por nombre"
          aria-label="Buscar ejercicio por nombre"
          @input="store.search = ($event.target as HTMLInputElement).value"
        />
      </form>
      <label class="flex flex-col gap-2">
        <span class="text-sm text-text-muted">Grupo muscular</span>
        <select
          :value="store.muscleFilter"
          class="min-h-12 rounded-xl border border-border bg-surface px-3 text-base text-text"
          @change="store.muscleFilter = ($event.target as HTMLSelectElement).value"
        >
          <option v-for="option in muscleOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <label class="flex min-h-12 items-center gap-3 text-sm text-text">
        <input
          :checked="store.includeArchived"
          type="checkbox"
          class="h-5 w-5"
          @change="store.includeArchived = ($event.target as HTMLInputElement).checked; void store.load()"
        />
        Mostrar archivados
      </label>
    </div>

    <p v-if="feedback" class="rounded-xl border border-border bg-surface-raised px-4 py-3 text-sm text-text-muted">{{ feedback }}</p>
    <p v-if="store.error" class="text-sm text-danger">{{ store.error }}</p>
    <p v-if="store.loading" class="text-sm text-text-muted">Cargando ejercicios...</p>

    <EmptyState
      v-if="!store.loading && store.filtered.length === 0"
      :title="hasFilters ? 'No hay ejercicios que coincidan' : 'Todavía no tenés ejercicios'"
      :description="hasFilters ? 'Probá con otro nombre o grupo muscular.' : 'Creá tu primer ejercicio para armar rutinas.'"
    >
      <template #icon>
        <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M7 7h10v10H7zM4 9h3v6H4zM17 9h3v6h-3z" />
        </svg>
      </template>
      <BaseButton v-if="!hasFilters" class="mt-2" @click="openCreate">Crear ejercicio</BaseButton>
    </EmptyState>

    <ul v-else class="flex flex-col gap-3">
      <li v-for="exercise in store.filtered" :key="exercise.id" class="rounded-2xl border border-border bg-surface p-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <p class="truncate text-base font-semibold text-text">{{ exercise.name }}</p>
              <span v-if="exercise.archived" class="rounded-full border border-border px-2 py-0.5 text-xs text-text-muted">Archivado</span>
            </div>
            <p class="mt-1 text-sm text-text-muted">
              {{ MUSCLE_GROUP_LABELS[exercise.primaryMuscle] }} · {{ EQUIPMENT_LABELS[exercise.equipment] }}
            </p>
            <p class="mt-1 text-xs text-text-muted">
              {{ LOAD_TYPE_LABELS[exercise.loadType] }} · +{{ formatNumber(exercise.incrementKg) }} {{ exercise.loadType === 'ladrillos' ? (exercise.incrementKg === 1 ? 'ladrillo' : 'ladrillos') : 'kg' }} · {{ exercise.restSec }} s
            </p>
          </div>
        </div>
        <div class="mt-4 grid grid-cols-2 gap-2">
          <BaseButton variant="secondary" block @click="openEdit(exercise)">{{ exercise.archived ? 'Ver' : 'Editar' }}</BaseButton>
          <BaseButton variant="danger" block :disabled="deleting || exercise.archived" @click="askDelete(exercise)">Borrar</BaseButton>
        </div>
      </li>
    </ul>

    <ConfirmSheet
      v-model:open="confirmOpen"
      title="Borrar ejercicio"
      :message="deleteMessage"
      confirm-label="Borrar"
      :danger="true"
      @confirm="confirmDelete"
      @cancel="pendingDelete = null"
    />
  </div>
</template>
