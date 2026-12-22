<script setup lang="ts">
import { computed, ref } from 'vue'
import SetRow from '@/components/session/SetRow.vue'
import { formatCalendarDate, formatRelativeCalendarDate } from '@/domain/dates'
import { LOAD_TYPE_LABELS } from '@/domain/labels'
import type { LastTimeReference } from '@/services/sessionReference'
import type { SessionExerciseDraft } from '@/services/sessions'
import type { SetView } from '@/stores/sessionStore'
import type { CalendarDate, SetLog, SetType } from '@/domain/types'

const props = withDefaults(
  defineProps<{
    exercise: SessionExerciseDraft
    canMoveUp: boolean
    canMoveDown: boolean
    reference?: LastTimeReference | null
    loadingReference?: boolean
    sessionDate?: CalendarDate
    setViews?: Record<string, SetView>
  }>(),
  {
    reference: null,
    loadingReference: false,
    sessionDate: '',
    setViews: () => ({}),
  },
)

const emit = defineEmits<{
  'add-set': [setType: SetType]
  'remove-set': [setId: string]
  'change-type': [setId: string, setType: SetType]
  'patch-set': [setId: string, patch: Partial<SetLog>]
  'autocomplete-set': [setId: string]
  'autocomplete-exercise': []
  note: [note: string]
  move: [delta: -1 | 1]
  replace: []
  remove: []
}>()

const expanded = ref(true)

const referenceLoadTypeChanged = computed(
  () => props.reference !== null && props.reference.loadTypeSnapshot !== props.exercise.loadTypeSnapshot,
)

const referenceDateSummary = computed(() => {
  if (!props.reference) return ''
  const exact = formatCalendarDate(props.reference.date)
  const relative = formatRelativeCalendarDate(props.reference.date, props.sessionDate || props.reference.date)
  return relative === exact ? exact : `${relative} (${exact})`
})

const hasAutocompleteableSets = computed(() =>
  props.exercise.sets.some((set) => props.setViews[set.id]?.canAutocomplete === true),
)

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
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-raised px-3 py-2">
        <div class="min-w-0 flex-1">
          <p v-if="loadingReference" class="break-words text-xs text-text-muted">Cargando referencia...</p>
          <p v-else-if="reference" class="break-words text-xs text-text-muted">
            Última vez: {{ referenceDateSummary }}
          </p>
          <p v-else class="break-words text-xs text-text-muted">Sin referencia</p>
          <p v-if="referenceLoadTypeChanged && reference" class="mt-1 break-words text-xs font-medium text-warning">
            Otro tipo de carga ({{ LOAD_TYPE_LABELS[reference.loadTypeSnapshot] }})
          </p>
        </div>
        <button
          type="button"
          class="min-h-12 min-w-0 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-text disabled:cursor-not-allowed disabled:opacity-40"
          :disabled="!hasAutocompleteableSets"
          @click="emit('autocomplete-exercise')"
        >
          Copiar todas las anteriores
        </button>
      </div>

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
          :view="setViews[set.id] ?? null"
          @patch="emit('patch-set', set.id, $event)"
          @change-type="emit('change-type', set.id, $event)"
          @remove="emit('remove-set', set.id)"
          @autocomplete="emit('autocomplete-set', set.id)"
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
