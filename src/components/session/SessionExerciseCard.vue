<script setup lang="ts">
import { computed, ref } from 'vue'
import SetRow from '@/components/session/SetRow.vue'
import { LOAD_TYPE_LABELS } from '@/domain/labels'
import type { SessionExerciseDraft } from '@/services/sessions'
import type { SetLog, SetType } from '@/domain/types'

const props = defineProps<{
  exercise: SessionExerciseDraft
  canMoveUp: boolean
  canMoveDown: boolean
}>()

const emit = defineEmits<{
  'add-set': [setType: SetType]
  'remove-set': [setId: string]
  'change-type': [setId: string, setType: SetType]
  'patch-set': [setId: string, patch: Partial<SetLog>]
  note: [note: string]
  move: [delta: -1 | 1]
  replace: []
  remove: []
}>()

const expanded = ref(true)

const typeLabels: Record<SetType, string> = {
  warmup: 'Calentamiento',
  working: 'Efectivas',
  drop: 'Drop',
}

const typeOrder: SetType[] = ['warmup', 'working', 'drop']

const groupedSets = computed(() =>
  typeOrder
    .map((type) => ({
      type,
      label: typeLabels[type],
      sets: props.exercise.sets.filter((set) => set.setType === type).sort((a, b) => a.setNumber - b.setNumber),
    }))
    .filter((group) => group.sets.length > 0),
)
</script>

<template>
  <section class="rounded-2xl border border-border bg-surface">
    <div class="flex flex-wrap items-center gap-2 p-3">
      <button
        type="button"
        class="min-h-12 min-w-0 flex-1 rounded-xl px-2 text-left"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <span class="block truncate text-base font-semibold text-text">{{ exercise.nameSnapshot }}</span>
        <span class="block truncate text-xs text-text-muted">
          {{ LOAD_TYPE_LABELS[exercise.loadTypeSnapshot] }} · descanso {{ exercise.restSecSnapshot }} s
        </span>
      </button>
      <button
        type="button"
        class="min-h-12 min-w-12 rounded-xl border border-border bg-surface-raised text-text"
        :disabled="!canMoveUp"
        aria-label="Mover ejercicio arriba"
        @click.stop="emit('move', -1)"
      >
        ↑
      </button>
      <button
        type="button"
        class="min-h-12 min-w-12 rounded-xl border border-border bg-surface-raised text-text"
        :disabled="!canMoveDown"
        aria-label="Mover ejercicio abajo"
        @click.stop="emit('move', 1)"
      >
        ↓
      </button>
      <button
        type="button"
        class="min-h-12 min-w-12 rounded-xl border border-border bg-surface-raised text-text"
        aria-label="Reemplazar ejercicio"
        @click.stop="emit('replace')"
      >
        ⟳
      </button>
      <button
        type="button"
        class="min-h-12 min-w-12 rounded-xl border border-border bg-surface-raised text-danger"
        aria-label="Quitar ejercicio"
        @click.stop="emit('remove')"
      >
        ×
      </button>
    </div>

    <div v-if="expanded" class="flex flex-col gap-4 border-t border-border p-3">
      <p v-if="exercise.note" class="whitespace-pre-wrap text-sm text-text-muted">{{ exercise.note }}</p>
      <input
        :value="exercise.note"
        type="text"
        class="min-h-12 w-full rounded-xl border border-border bg-surface-raised px-3 text-sm text-text"
        placeholder="Nota del ejercicio"
        aria-label="Nota del ejercicio"
        @change="emit('note', ($event.target as HTMLInputElement).value)"
      />

      <div v-for="group in groupedSets" :key="group.type" class="flex flex-col gap-2">
        <p class="text-xs font-semibold uppercase tracking-wide text-text-muted">{{ group.label }}</p>
        <SetRow
          v-for="set in group.sets"
          :key="set.id"
          :set="set"
          :load-type="exercise.loadTypeSnapshot"
          :increment="exercise.incrementSnapshot"
          :target-text="`Descanso ${exercise.restSecSnapshot} s`"
          @patch="emit('patch-set', set.id, $event)"
          @change-type="emit('change-type', set.id, $event)"
          @remove="emit('remove-set', set.id)"
        />
      </div>

      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="type in typeOrder"
          :key="type"
          type="button"
          class="min-h-12 min-w-0 break-words rounded-xl border border-border bg-surface-raised px-2 text-xs font-semibold text-text"
          @click="emit('add-set', type)"
        >
          + {{ typeLabels[type] }}
        </button>
      </div>
    </div>
  </section>
</template>
