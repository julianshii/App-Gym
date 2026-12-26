<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { formatDuration } from '@/composables/useSessionClock'
import { formatCalendarDate } from '@/domain/dates'
import { listHistorySessions, type HistorySessionSummary } from '@/services/history'

const router = useRouter()
const loading = ref(true)
const error = ref<string | null>(null)
const search = ref('')
const sessions = ref<HistorySessionSummary[]>([])

const filtered = computed(() => {
  const q = search.value.trim().toLocaleLowerCase('es-AR')
  if (!q) return sessions.value
  return sessions.value.filter((session) => {
    const haystack = [
      session.dayNameSnapshot,
      session.date,
      formatCalendarDate(session.date),
      ...session.exerciseNames,
    ]
      .join(' ')
      .toLocaleLowerCase('es-AR')
    return haystack.includes(q)
  })
})

async function load() {
  loading.value = true
  error.value = null
  try {
    sessions.value = await listHistorySessions()
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'No se pudo cargar el historial.'
  } finally {
    loading.value = false
  }
}

function openSession(id: string) {
  router.push({ name: 'history-detail', params: { id } })
}

onMounted(() => {
  load().catch(() => undefined)
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader title="Historial" subtitle="Sesiones completadas">
      <template #actions>
        <BaseButton variant="secondary" size="sm" @click="router.push('/ajustes')">Ajustes</BaseButton>
      </template>
    </PageHeader>

    <label class="flex flex-col gap-1.5 text-sm text-text-muted">
      Buscar por ejercicio, día o fecha
      <input
        v-model="search"
        type="search"
        inputmode="search"
        autocomplete="off"
        placeholder="Ej.: Press banca, 2026-03-10"
        class="min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base text-text placeholder:text-text-muted"
      />
    </label>

    <p v-if="error" class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
      {{ error }}
    </p>

    <div v-if="loading" class="rounded-2xl border border-border bg-surface p-4 text-sm text-text-muted">
      Cargando historial...
    </div>

    <EmptyState
      v-else-if="sessions.length === 0"
      title="Todavía no hay sesiones completadas"
      description="Cuando termines un entrenamiento, va a aparecer acá para revisarlo o editarlo."
    >
      <BaseButton @click="router.push('/')">Ir a Entrenar</BaseButton>
    </EmptyState>

    <EmptyState
      v-else-if="filtered.length === 0"
      title="No hay coincidencias"
      description="Probá con otro nombre de ejercicio, día o fecha."
    />

    <ul v-else class="flex flex-col gap-3">
      <li v-for="session in filtered" :key="session.id">
        <button
          type="button"
          class="flex min-h-12 w-full flex-col gap-2 rounded-2xl border border-border bg-surface p-4 text-left"
          @click="openSession(session.id)"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate text-base font-semibold text-text">{{ session.dayNameSnapshot }}</p>
              <p class="mt-1 text-sm text-text-muted">{{ formatCalendarDate(session.date) }}</p>
            </div>
            <span class="shrink-0 rounded-lg bg-surface-raised px-2.5 py-1 text-xs text-text-muted">
              {{ session.exerciseCount }} {{ session.exerciseCount === 1 ? 'ejercicio' : 'ejercicios' }}
            </span>
          </div>
          <p class="line-clamp-2 text-sm text-text-muted">
            {{ session.exerciseNames.length > 0 ? session.exerciseNames.join(' · ') : 'Sin ejercicios' }}
          </p>
          <p class="text-xs text-text-muted">
            {{ session.setCount }} {{ session.setCount === 1 ? 'serie' : 'series' }}
            <span v-if="session.durationSec !== null"> · {{ formatDuration(session.durationSec * 1000) }}</span>
          </p>
        </button>
      </li>
    </ul>
  </div>
</template>
