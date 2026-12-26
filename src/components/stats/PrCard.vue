<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatCalendarDate } from '@/domain/dates'
import { LOAD_TYPE_SHORT_LABELS } from '@/domain/labels'
import { formatNumber } from '@/domain/numbers'
import type { E1rmMode, LoadType } from '@/domain/types'
import { formatPrValue, getPrKindLabel } from '@/services/sessionSummary'
import type { ExercisePrSummary } from '@/services/statsService'

const MAX_VISIBLE_REPS_ROWS = 8

const props = defineProps<{
  prs: ExercisePrSummary
  loadType: LoadType
  e1rmMode: E1rmMode
}>()

const showAllReps = ref(false)

const e1rmModeLabel = computed(() =>
  props.e1rmMode === 'rir' ? 'Ajustado por RIR' : 'Clásico',
)

const visibleMaxReps = computed(() =>
  showAllReps.value
    ? props.prs.maxRepsAtWeight
    : props.prs.maxRepsAtWeight.slice(0, MAX_VISIBLE_REPS_ROWS),
)

const hasMoreRepsRows = computed(
  () => props.prs.maxRepsAtWeight.length > MAX_VISIBLE_REPS_ROWS,
)

const isLadrillos = computed(() => props.loadType === 'ladrillos')

function weightText(value: number): string {
  if (props.loadType === 'ladrillos') return `${formatNumber(value)} ${Math.abs(value) === 1 ? 'ladrillo' : 'ladrillos'}`
  return `${formatNumber(value)} kg`
}

const summaryRows = computed(() => {
  const rows = [
    {
      key: 'weight',
      label:
        props.loadType === 'peso_corporal_mas_lastre'
          ? 'Mayor peso / menor asistencia'
          : props.loadType === 'ladrillos'
            ? 'Mayor carga'
            : getPrKindLabel('weight'),
      item: props.prs.weight,
      valueText: props.prs.weight
        ? weightText(props.prs.weight.weight ?? props.prs.weight.value)
        : null,
    },
  ]
  if (!isLadrillos.value) {
    rows.push({
      key: 'e1rm',
      label: `${getPrKindLabel('e1rm')} (${e1rmModeLabel.value})`,
      item: props.prs.e1rm,
      valueText: props.prs.e1rm ? formatPrValue(props.prs.e1rm, props.loadType) : null,
    })
    rows.push({
      key: 'setVolume',
      label: getPrKindLabel('setVolume'),
      item: props.prs.setVolume,
      valueText: props.prs.setVolume ? formatPrValue(props.prs.setVolume, props.loadType) : null,
    })
  }
  return rows
})
</script>

<template>
  <section class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-base font-semibold text-text">Récords personales (PRs)</h2>
      <span class="text-xs text-text-muted">
        Histórico · {{ LOAD_TYPE_SHORT_LABELS[loadType] }}
      </span>
    </div>

    <ul class="flex flex-col gap-2">
      <li
        v-for="row in summaryRows"
        :key="row.key"
        class="flex items-center justify-between gap-3 rounded-xl bg-surface-raised px-3.5 py-3"
      >
        <div class="min-w-0">
          <p class="text-xs text-text-muted">{{ row.label }}</p>
          <p v-if="row.item" class="mt-0.5 text-[11px] text-text-muted">
            {{ formatCalendarDate(row.item.date) }}
          </p>
        </div>
        <p class="shrink-0 text-right text-sm font-bold tabular-nums text-text">
          {{ row.valueText ?? '—' }}
        </p>
      </li>
    </ul>

    <p
      v-if="loadType === 'por_mancuerna' && prs.setVolume"
      class="text-xs text-text-muted"
    >
      El mayor volumen en serie cuenta 2 mancuernas.
    </p>

    <p
      v-if="prs.omittedMissingBw"
      class="rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning"
    >
      Hay series sin peso corporal registrado: no se calcularon e1RM ni volumen en serie
      para esas series, pero sí se muestran peso y reps máximas.
    </p>

    <p
      v-if="prs.omittedNonPositiveLoad"
      class="rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning"
    >
      Hay series con carga efectiva ≤ 0 kg: se omitieron del cálculo de e1RM y volumen en
      serie.
    </p>

    <div class="flex flex-col gap-2 border-t border-border pt-3">
      <h3 class="text-sm font-semibold text-text">{{ isLadrillos ? 'Mejores reps por carga' : 'Mejores reps por peso' }}</h3>

      <p v-if="prs.maxRepsAtWeight.length === 0" class="text-xs text-text-muted">
        Sin registros todavía.
      </p>

      <ul v-else class="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface-raised">
        <li
          v-for="item in visibleMaxReps"
          :key="`${item.weight}-${item.setLogId}`"
          class="flex items-center justify-between gap-3 px-3.5 py-2.5"
        >
          <div class="min-w-0">
            <p class="text-sm font-semibold tabular-nums text-text">
              {{ item.weight === null ? '—' : weightText(item.weight) }}
            </p>
            <p class="text-[11px] text-text-muted">
              {{ formatCalendarDate(item.date) }}
            </p>
          </div>
          <p class="shrink-0 text-sm font-semibold tabular-nums text-accent">
            {{ formatNumber(item.value) }} reps
          </p>
        </li>
      </ul>

      <button
        v-if="hasMoreRepsRows"
        type="button"
        class="min-h-12 w-full rounded-xl border border-border bg-surface-raised px-4 text-sm font-medium text-text"
        :aria-expanded="showAllReps"
        @click="showAllReps = !showAllReps"
      >
        {{ showAllReps ? 'Ver menos' : `Ver todos (${prs.maxRepsAtWeight.length})` }}
      </button>
    </div>
  </section>
</template>
