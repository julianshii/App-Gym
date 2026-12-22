<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { listRoutineSummaries, type RoutineSummary } from '@/services/routines'
import { useSessionStore } from '@/stores/sessionStore'
import { useSettingsStore } from '@/stores/settingsStore'

const router = useRouter()
const session = useSessionStore()
const settings = useSettingsStore()
const routines = ref<RoutineSummary[]>([])
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    await session.loadActive()
    await settings.load()
    routines.value = await listRoutineSummaries()
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load().catch(() => undefined)
})

function startDay(dayId: string) {
  if (!dayId) return
  void session
    .start({ dayId })
    .then(() => router.push('/sesion'))
    .catch(() => undefined)
}

function startFree() {
  void session
    .start({ free: true })
    .then(() => router.push('/sesion'))
    .catch(() => undefined)
}

function goToSession() {
  void router.push('/sesion').catch(() => undefined)
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader title="Entrenar" subtitle="Sesión de hoy" />

    <p v-if="session.error" class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">{{ session.error }}</p>
    <p v-if="settings.error" class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">{{ settings.error }}</p>
    <p v-if="loading" class="text-sm text-text-muted">Cargando...</p>

    <section v-if="session.draft" class="rounded-2xl border border-border bg-surface p-4">
      <p class="text-sm text-text-muted">Sesión en curso</p>
      <p class="mt-1 text-lg font-semibold text-text">{{ session.draft.session.dayNameSnapshot }}</p>
      <p class="mt-1 text-sm text-text-muted">{{ session.draft.exercises.length }} ejercicios</p>
      <BaseButton class="mt-4" block @click="goToSession">Retomar sesión</BaseButton>
    </section>

    <template v-else-if="!loading">
      <section v-if="settings.activeRoutine" class="rounded-2xl border border-border bg-surface p-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-sm text-text-muted">Rutina activa</p>
            <p class="mt-1 truncate text-lg font-semibold text-text">{{ settings.activeRoutine.draft.name }}</p>
          </div>
        </div>

        <div v-if="settings.activeRoutine.draft.days.length > 0" class="mt-4 flex flex-col gap-2">
          <button
            v-for="day in settings.activeRoutine.draft.days"
            :key="day.id"
            type="button"
            class="min-h-14 rounded-xl border border-border bg-surface-raised px-4 text-left text-sm font-semibold text-text"
            @click="startDay(day.id)"
          >
            Empezar {{ day.name }}
          </button>
        </div>
        <p v-else class="mt-4 text-sm text-text-muted">Esta rutina no tiene días todavía.</p>

        <label v-if="routines.length > 1" class="mt-4 flex flex-col gap-2 text-sm text-text-muted">
          Cambiar rutina activa
          <select
            class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 text-text"
            :value="settings.activeRoutine.id"
            @change="settings.selectRoutine(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="item in routines" :key="item.routine.id" :value="item.routine.id">{{ item.routine.name }}</option>
          </select>
        </label>
      </section>

      <EmptyState
        v-else
        title="No hay una rutina activa"
        description="Elegí una rutina para empezar más rápido, o arrancá una sesión libre."
      >
        <template #icon>
          <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <path d="M4 9v6m-2-3h4m12-3v6m2-3h-4M8 6v12m8-12v12M8 12h8" />
          </svg>
        </template>
        <BaseButton class="mt-2" @click="router.push('/rutinas').catch(() => undefined)">Ir a rutinas</BaseButton>
      </EmptyState>

      <BaseButton variant="secondary" block @click="startFree">Empezar sesión libre</BaseButton>
    </template>
  </div>
</template>
