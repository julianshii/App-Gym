<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { MUSCLE_GROUP_LABELS } from '@/domain/labels'
import type { StatsExerciseOption } from '@/services/statsService'

const props = defineProps<{
  open: boolean
  exercises: readonly StatsExerciseOption[]
  selectedId: string | null
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  select: [exerciseId: string]
}>()

const query = ref('')
const searchInputRef = ref<HTMLInputElement | null>(null)

const filtered = computed(() => {
  const normalized = query.value.trim().toLowerCase()
  if (!normalized) return props.exercises
  return props.exercises.filter((item) => item.name.toLowerCase().includes(normalized))
})

watch(
  () => props.open,
  (open) => {
    if (open) query.value = ''
  },
)

function onSearchSubmit() {
  searchInputRef.value?.blur()
}

function close(): void {
  emit('update:open', false)
}

function pick(exerciseId: string): void {
  emit('select', exerciseId)
  close()
}

function formatSessionsCount(count: number): string {
  return count === 1 ? '1 sesión' : `${count} sesiones`
}
</script>

<template>
  <BottomSheet
    :open="open"
    title="Elegir ejercicio"
    @update:open="emit('update:open', $event)"
    @close="close"
  >
    <div class="flex flex-col gap-3">
      <form role="search" @submit.prevent="onSearchSubmit">
        <input
          ref="searchInputRef"
          :value="query"
          type="search"
          class="min-h-12 w-full rounded-xl border border-border bg-surface-raised px-3 text-base text-text placeholder:text-text-muted"
          placeholder="Buscar ejercicio con historial"
          aria-label="Buscar ejercicio con historial"
          enterkeyhint="search"
          @input="query = ($event.target as HTMLInputElement).value"
        />
      </form>

      <div class="max-h-[55svh] overflow-y-auto">
        <p v-if="filtered.length === 0" class="px-1 py-4 text-sm text-text-muted">
          No hay ejercicios que coincidan con la búsqueda.
        </p>
        <ul v-else class="flex flex-col gap-2">
          <li v-for="item in filtered" :key="item.exerciseId">
            <button
              type="button"
              class="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm"
              :class="
                item.exerciseId === selectedId
                  ? 'border-accent bg-accent/15 text-text'
                  : 'border-border bg-surface-raised text-text'
              "
              :aria-pressed="item.exerciseId === selectedId"
              @click="pick(item.exerciseId)"
            >
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-center gap-2 font-medium">
                  <span class="truncate">{{ item.name }}</span>
                  <span
                    v-if="item.archived"
                    class="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-muted"
                  >
                    Archivado
                  </span>
                </span>
                <span class="mt-0.5 block text-xs text-text-muted">
                  <template v-if="item.primaryMuscle">
                    {{ MUSCLE_GROUP_LABELS[item.primaryMuscle] }} ·
                  </template>
                  {{ formatSessionsCount(item.sessionCount) }}
                </span>
              </span>
              <span
                v-if="item.exerciseId === selectedId"
                class="shrink-0 text-xs font-semibold text-accent"
                aria-hidden="true"
              >
                Activo
              </span>
            </button>
          </li>
        </ul>
      </div>
    </div>
  </BottomSheet>
</template>
