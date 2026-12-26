<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import ExercisesView from '@/views/ExercisesView.vue'
import { useRoutinesStore } from '@/stores/routinesStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { RoutineSummary } from '@/services/routines'

const router = useRouter()
const route = useRoute()
const store = useRoutinesStore()
const settings = useSettingsStore()
const tab = ref<'routines' | 'exercises'>('routines')
const deleteOpen = ref(false)
const pendingDelete = ref<RoutineSummary | null>(null)
const deleting = ref(false)
const feedback = ref<string | null>(null)
const savedBanner = ref<string | null>(null)

const tabOptions: { value: string; label: string }[] = [
  { value: 'routines', label: 'Rutinas' },
  { value: 'exercises', label: 'Ejercicios' },
]

onMounted(() => {
  void store.load()
  void settings.load()
})

watch(
  () => route.query.tab,
  (value) => {
    tab.value = value === 'exercises' ? 'exercises' : 'routines'
  },
  { immediate: true },
)

watch(
  () => route.query.guardada,
  (value) => {
    if (value === '1') {
      savedBanner.value = 'Rutina guardada.'
      void router.replace({ path: route.path, query: tab.value === 'exercises' ? { tab: 'exercises' } : {} })
    }
  },
  { immediate: true },
)

const hasRoutines = computed(() => store.summaries.length > 0)

function openNewRoutine() {
  void router.push('/rutinas/nueva')
}

function openRoutine(id: string) {
  void router.push(`/rutinas/${id}/editar`)
}

function askDelete(summary: RoutineSummary) {
  pendingDelete.value = summary
  deleteOpen.value = true
}

async function confirmDelete() {
  if (!pendingDelete.value) return
  deleting.value = true
  feedback.value = null
  try {
    await store.removeRoutine(pendingDelete.value.routine.id)
    feedback.value = `"${pendingDelete.value.routine.name}" se borró.`
  } catch (error) {
    feedback.value = error instanceof Error ? error.message : 'No se pudo borrar la rutina.'
  } finally {
    deleting.value = false
    deleteOpen.value = false
    pendingDelete.value = null
  }
}

async function duplicate(id: string) {
  feedback.value = null
  try {
    const newId = await store.duplicate(id)
    if (newId) await router.push(`/rutinas/${newId}/editar`)
  } catch (error) {
    feedback.value = error instanceof Error ? error.message : 'No se pudo duplicar la rutina.'
  }
}

async function activate(id: string) {
  await settings.selectRoutine(id)
  feedback.value = 'Rutina activa actualizada.'
}

function countLabel(summary: RoutineSummary): string {
  const days = summary.dayCount === 1 ? '1 día' : `${summary.dayCount} días`
  const exercises = summary.exerciseCount === 1 ? '1 ejercicio' : `${summary.exerciseCount} ejercicios`
  return `${days} · ${exercises}`
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader title="Rutinas" subtitle="Planificá tus días y ejercicios" />
    <SegmentedControl v-model="tab" :options="tabOptions" ariaLabel="Sección de rutinas" />

    <template v-if="tab === 'exercises'">
      <ExercisesView />
    </template>

    <template v-else>
      <div class="flex items-center justify-between gap-3">
        <p class="text-sm text-text-muted">Tus rutinas guardadas</p>
        <BaseButton @click="openNewRoutine">Nueva rutina</BaseButton>
      </div>

      <p v-if="savedBanner" class="rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">{{ savedBanner }}</p>
      <p v-if="feedback" class="rounded-xl border border-border bg-surface-raised px-4 py-3 text-sm text-text-muted">{{ feedback }}</p>
      <p v-if="store.error" class="text-sm text-danger">{{ store.error }}</p>
      <p v-if="store.loading" class="text-sm text-text-muted">Cargando rutinas...</p>

      <EmptyState
        v-if="!store.loading && !hasRoutines"
        title="No hay rutinas guardadas"
        description="Armá tu rutina con días y ejercicios para entrenar más rápido."
      >
        <template #icon>
          <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <path d="M7 4h10v16H7zM10 4V2h4v2M10 9h4M10 13h4M10 17h2" />
          </svg>
        </template>
        <BaseButton class="mt-2" @click="openNewRoutine">Crear rutina</BaseButton>
      </EmptyState>

      <ul v-else class="flex flex-col gap-3">
        <li v-for="summary in store.summaries" :key="summary.routine.id" class="rounded-2xl border border-border bg-surface p-4">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate text-base font-semibold text-text">{{ summary.routine.name }}</p>
              <p class="mt-1 text-sm text-text-muted">{{ countLabel(summary) }}</p>
            </div>
            <span
              v-if="settings.activeRoutine?.id === summary.routine.id"
              class="rounded-full border border-accent/50 bg-accent/15 px-2 py-1 text-xs font-semibold text-accent"
            >
              Activa
            </span>
          </div>
          <div class="mt-4 grid grid-cols-2 gap-2">
            <BaseButton variant="secondary" block @click="openRoutine(summary.routine.id)">Editar</BaseButton>
            <BaseButton variant="secondary" block @click="duplicate(summary.routine.id)">Duplicar</BaseButton>
            <BaseButton
              variant="secondary"
              block
              :disabled="settings.activeRoutine?.id === summary.routine.id"
              @click="activate(summary.routine.id)"
            >
              {{ settings.activeRoutine?.id === summary.routine.id ? 'Activa' : 'Activar' }}
            </BaseButton>
            <BaseButton variant="danger" block :disabled="deleting" @click="askDelete(summary)">Borrar</BaseButton>
          </div>
        </li>
      </ul>
    </template>

    <ConfirmSheet
      v-model:open="deleteOpen"
      title="Borrar rutina"
      :message="pendingDelete ? `¿Borrás &quot;${pendingDelete.routine.name}&quot;? Se van a borrar también sus días y ejercicios.` : ''"
      confirm-label="Borrar rutina"
      :danger="true"
      @confirm="confirmDelete"
      @cancel="pendingDelete = null"
    />
  </div>
</template>
