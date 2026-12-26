<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import NumberStepper from '@/components/ui/NumberStepper.vue'
import { COMPARISON_LABELS, LOAD_TYPE_LABELS } from '@/domain/labels'
import type { LoadType, SetLog, SetType } from '@/domain/types'
import type { SetView } from '@/stores/sessionStore'

const props = withDefaults(
  defineProps<{
    set: SetLog
    loadType: LoadType
    increment: number
    targetText?: string
    canRemove?: boolean
    view?: SetView | null
  }>(),
  { targetText: '', canRemove: true, view: null },
)

const emit = defineEmits<{
  patch: [patch: Partial<SetLog>]
  'change-type': [setType: SetType]
  remove: []
  autocomplete: []
}>()

const comparisonMeta = computed(() =>
  props.view ? COMPARISON_LABELS[props.view.comparison] : null,
)

const typeLabels: Record<SetType, string> = {
  warmup: 'Calentamiento',
  working: 'Efectiva',
  drop: 'Drop',
}

const typeClasses: Record<SetType, string> = {
  warmup: 'border-border bg-surface-raised text-text-muted',
  working: 'border-accent/60 bg-accent/15 text-accent',
  drop: 'border-warning/60 bg-warning/15 text-warning',
}

const rirOptions = [0, 1, 2, 3, 4, 5]
const assisted = ref((props.set.weight ?? 0) < 0)

watch(
  () => [props.set.id, props.set.weight] as const,
  () => {
    assisted.value = (props.set.weight ?? 0) < 0
  },
)

function patchWeight(value: number | null): void {
  if (value !== null && value < 0) assisted.value = true
  emit('patch', { weight: value })
}

function patchReps(value: number | null): void {
  emit('patch', { reps: value })
}

function patchRir(value: number | null): void {
  emit('patch', { rir: value })
}

function setAssisted(next: boolean): void {
  assisted.value = next
  const current = props.set.weight
  if (current !== null && current !== 0) {
    emit('patch', { weight: next ? -Math.abs(current) : Math.abs(current) })
  }
}

function toggleCompleted(): void {
  emit('patch', { completed: !props.set.completed })
}
</script>

<template>
  <div class="rounded-2xl border border-border bg-surface-raised p-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <span class="min-h-8 rounded-lg border px-2 py-1 text-xs font-semibold" :class="typeClasses[set.setType]">
          {{ typeLabels[set.setType] }} {{ set.setNumber }}
        </span>
        <span v-if="targetText" class="min-w-0 break-words text-xs text-text-muted">{{ targetText }}</span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <select
          :value="set.setType"
          class="min-h-12 min-w-12 rounded-xl border border-border bg-surface px-2 text-sm text-text"
          aria-label="Tipo de serie"
          @change="emit('change-type', ($event.target as HTMLSelectElement).value as SetType)"
        >
          <option value="warmup">Calentamiento</option>
          <option value="working">Efectiva</option>
          <option value="drop">Drop</option>
        </select>
        <button
          v-if="canRemove"
          type="button"
          class="min-h-12 min-w-12 rounded-xl border border-border bg-surface text-xl text-danger"
          aria-label="Borrar serie"
          @click="emit('remove')"
        >
          ×
        </button>
      </div>
    </div>

    <div
      v-if="view"
      class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2"
    >
      <div class="min-w-0 flex-1">
        <p class="break-words text-xs text-text-muted">Anterior: {{ view.referenceText }}</p>
        <p v-if="view.loadTypeChanged" class="mt-1 text-xs font-medium text-warning">
          Otro tipo de carga
        </p>
      </div>
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <span
          v-if="comparisonMeta"
          class="inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold"
          :class="comparisonMeta.classes"
          :aria-label="`Comparación: ${comparisonMeta.text}`"
        >
          <span aria-hidden="true">{{ comparisonMeta.icon }}</span>
          <span>{{ comparisonMeta.text }}</span>
        </span>
        <button
          type="button"
          class="min-h-12 min-w-12 rounded-xl border border-border bg-surface-raised px-3 text-xs font-semibold text-text disabled:cursor-not-allowed disabled:opacity-40"
          :disabled="!view.canAutocomplete"
          aria-label="Copiar serie anterior"
          @click="emit('autocomplete')"
        >
          Copiar
        </button>
      </div>
    </div>

    <div class="mt-3 grid grid-cols-1 gap-3">
      <template v-if="loadType === 'peso_corporal_mas_lastre'">
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="min-h-12 min-w-0 rounded-xl border px-2 text-xs font-semibold"
            :class="assisted ? 'border-accent bg-accent text-bg' : 'border-border bg-surface text-text'"
            :aria-pressed="assisted"
            @click="setAssisted(true)"
          >
            Asistido (−)
          </button>
          <button
            type="button"
            class="min-h-12 min-w-0 rounded-xl border px-2 text-xs font-semibold"
            :class="!assisted ? 'border-accent bg-accent text-bg' : 'border-border bg-surface text-text'"
            :aria-pressed="!assisted"
            @click="setAssisted(false)"
          >
            Lastre (+)
          </button>
        </div>
      </template>
      <NumberStepper
        :model-value="set.weight"
        :label="LOAD_TYPE_LABELS[loadType]"
        :step="loadType === 'ladrillos' ? 1 : increment"
        :min="loadType === 'ladrillos' ? 0 : undefined"
        :integer="loadType === 'ladrillos'"
        :inputmode="loadType === 'ladrillos' ? 'numeric' : 'decimal'"
        @update:model-value="patchWeight"
      />
      <NumberStepper
        :model-value="set.reps"
        label="Repeticiones"
        :step="1"
        :min="0"
        inputmode="numeric"
        @update:model-value="patchReps"
      />
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-2">
      <span class="text-xs text-text-muted">RIR</span>
      <button
        v-for="value in rirOptions"
        :key="value"
        type="button"
        class="min-h-12 min-w-12 rounded-xl border px-2 text-sm font-semibold"
        :class="set.rir === value ? 'border-accent bg-accent text-bg' : 'border-border bg-surface text-text'"
        :aria-label="`RIR ${value}`"
        @click="patchRir(value)"
      >
        {{ value }}
      </button>
      <button
        type="button"
        class="min-h-12 min-w-12 rounded-xl border px-2 text-sm"
        :class="set.rir === null ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-surface text-text-muted'"
        aria-label="Sin RIR"
        @click="patchRir(null)"
      >
        —
      </button>
      <button
        type="button"
        class="ml-auto flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold"
        :class="set.completed ? 'border-success bg-success text-bg' : 'border-border bg-surface text-text-muted'"
        :aria-pressed="set.completed"
        @click="toggleCompleted"
      >
        <span class="text-lg" aria-hidden="true">{{ set.completed ? '✓' : '○' }}</span>
        Hecha
      </button>
    </div>
  </div>
</template>
