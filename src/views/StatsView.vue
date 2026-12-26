<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import TimeSeriesBarChart from '@/components/charts/TimeSeriesBarChart.vue'
import TimeSeriesChart, {
  type TimeSeriesDataset,
  type TimeSeriesPoint,
  type TimeSeriesSelectEvent,
} from '@/components/charts/TimeSeriesChart.vue'
import PrCard from '@/components/stats/PrCard.vue'
import StatsExercisePickerSheet from '@/components/stats/StatsExercisePickerSheet.vue'
import TrendHelpSheet from '@/components/stats/TrendHelpSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { formatCalendarDate } from '@/domain/dates'
import { LOAD_TYPE_SHORT_LABELS } from '@/domain/labels'
import { formatNumber } from '@/domain/numbers'
import type { CalendarDate, E1rmMode, LoadType, RangeKey, Trend } from '@/domain/types'
import { useStatsStore } from '@/stores/statsStore'
import type {
  E1rmPointMeta,
  RelativeStrengthPointMeta,
  VolumePointMeta,
} from '@/services/statsService'

const RANGE_OPTIONS: ReadonlyArray<{ value: RangeKey; label: string }> = [
  { value: '1M', label: '1M' },
  { value: '3M', label: '3M' },
  { value: '6M', label: '6M' },
  { value: '1A', label: '1A' },
  { value: 'all', label: 'Todo' },
]

const E1RM_MODE_OPTIONS: ReadonlyArray<{ value: E1rmMode; label: string }> = [
  { value: 'rir', label: 'Ajustado por RIR' },
  { value: 'classic', label: 'Clásico' },
]

const TREND_DISPLAY: Record<Trend, { label: string; icon: string; classes: string }> = {
  improving: { label: 'Mejorando', icon: '↑', classes: 'border-success/60 bg-success/15 text-success' },
  flat: { label: 'Estancado', icon: '=', classes: 'border-border bg-surface text-text-muted' },
  declining: { label: 'Bajando', icon: '↓', classes: 'border-warning/60 bg-warning/15 text-warning' },
  insufficient: {
    label: 'Sin datos suficientes',
    icon: '–',
    classes: 'border-border bg-surface text-text-muted',
  },
}

interface SelectedPoint {
  datasetId: string
  date: CalendarDate
}

const router = useRouter()
const store = useStatsStore()
const pickerOpen = ref(false)
const trendHelpOpen = ref(false)
const selectedPoint = ref<SelectedPoint | null>(null)

const stats = computed(() => store.stats)
const e1rmModeLabel = computed(() =>
  store.e1rmMode === 'rir' ? 'Ajustado por RIR' : 'Clásico',
)
const trendDisplay = computed(() =>
  stats.value ? TREND_DISPLAY[stats.value.trend] : TREND_DISPLAY.insufficient,
)
const relativeDeltaText = computed(() => {
  const delta = stats.value?.relativeStrengthDeltaPct
  if (delta === null || delta === undefined) return null
  const rounded = Number(delta.toFixed(1))
  if (rounded === 0) return '0%'
  return `${rounded > 0 ? '+' : '−'}${formatNumber(Math.abs(rounded))}%`
})
const relativeDeltaClass = computed(() => {
  const delta = stats.value?.relativeStrengthDeltaPct
  if (delta === null || delta === undefined || Number(delta.toFixed(1)) === 0) {
    return 'text-text-muted'
  }
  return delta > 0 ? 'text-success' : 'text-warning'
})

const e1rmMetaByDate = computed(() => {
  const map = new Map<CalendarDate, E1rmPointMeta>()
  for (const point of stats.value?.e1rmPoints ?? []) {
    map.set(point.date, point.meta)
  }
  return map
})

const relativeMetaByDate = computed(() => {
  const map = new Map<CalendarDate, RelativeStrengthPointMeta>()
  for (const point of stats.value?.relativeStrengthPoints ?? []) {
    map.set(point.date, point.meta)
  }
  return map
})

const volumeMetaByDate = computed(() => {
  const map = new Map<CalendarDate, VolumePointMeta>()
  for (const point of stats.value?.volumePoints ?? []) {
    map.set(point.date, point.meta)
  }
  return map
})

const e1rmSeries = computed<TimeSeriesDataset[]>(() => {
  const points = (stats.value?.e1rmPoints ?? []).map((point) => ({
    date: point.date,
    value: point.value,
  }))
  const lowPrecisionPoints = (stats.value?.e1rmPoints ?? [])
    .filter((point) => point.meta.lowPrecision)
    .map((point) => ({ date: point.date, value: point.value }))

  const series: TimeSeriesDataset[] = [
    {
      id: 'e1rm',
      label: `e1RM (${e1rmModeLabel.value})`,
      points,
      colorToken: 'accent',
      pointRadius: points.length === 1 ? 6 : 3,
    },
  ]

  if (lowPrecisionPoints.length > 0) {
    series.push({
      id: 'low-precision',
      label: 'Baja precisión',
      points: lowPrecisionPoints,
      colorToken: 'warning',
      showLine: false,
      showPoints: true,
      pointStyle: 'triangle',
      pointRadius: 7,
      excludeFromTooltip: true,
    })
  }

  return series
})

const relativeSeries = computed<TimeSeriesDataset[]>(() => [
  {
    id: 'relative',
    label: `Fuerza relativa (${e1rmModeLabel.value})`,
    points: (stats.value?.relativeStrengthPoints ?? []).map((point) => ({
      date: point.date,
      value: point.value,
    })),
    colorToken: 'success',
    pointRadius: (stats.value?.relativeStrengthPoints.length ?? 0) === 1 ? 6 : 3,
  },
])

const volumePoints = computed(() =>
  (stats.value?.volumePoints ?? []).map((point) => ({
    date: point.date,
    value: point.value,
  })),
)

const selectedE1rmMeta = computed(() => {
  if (selectedPoint.value?.datasetId !== 'e1rm' || !stats.value) return null
  return e1rmMetaByDate.value.get(selectedPoint.value.date) ?? null
})

const selectedRelativeMeta = computed(() => {
  if (selectedPoint.value?.datasetId !== 'relative') return null
  return relativeMetaByDate.value.get(selectedPoint.value?.date ?? '') ?? null
})

const selectedVolumeMeta = computed(() => {
  if (selectedPoint.value?.datasetId !== 'volume') return null
  return volumeMetaByDate.value.get(selectedPoint.value?.date ?? '') ?? null
})

const isLadrillos = computed(() => stats.value?.loadType === 'ladrillos')

function formatE1rmTick(value: number): string {
  return `${formatNumber(Number(value.toFixed(1)))} kg`
}

function formatRelativeTick(value: number): string {
  return `${formatNumber(Number(value.toFixed(2)))}×`
}

function formatVolumeTick(value: number): string {
  return `${formatNumber(Math.round(value))} kg`
}

function formatE1rmTooltipAfterBody(
  datasetId: string,
  point: TimeSeriesPoint,
): string[] {
  if (datasetId !== 'e1rm') return []
  const meta = e1rmMetaByDate.value.get(point.date)
  if (!meta) return []
  const lines = [
    `${formatNumber(meta.weight)} kg × ${formatNumber(meta.reps)} reps @ RIR ${meta.rir === null ? '—' : formatNumber(meta.rir)}`,
  ]
  if (meta.lowPrecision) lines.push('Baja precisión (reps + RIR > 15)')
  if (meta.usedZeroRirFallback) lines.push('RIR sin registrar: se usó 0')
  if (meta.isBodyWeightStale && meta.bodyWeightDate) {
    lines.push(`Peso corporal del ${formatCalendarDate(meta.bodyWeightDate)} (> 14 días)`)
  }
  return lines
}

function formatRelativeTooltipAfterBody(point: TimeSeriesPoint): string[] {
  const meta = relativeMetaByDate.value.get(point.date)
  if (!meta) return []
  const lines = [
    `e1RM (${e1rmModeLabel.value}): ${formatNumber(Number(meta.e1rm.toFixed(1)))} kg`,
    `Peso corporal: ${formatNumber(meta.bodyWeightKg)} kg · ${formatCalendarDate(meta.bodyWeightDate)}`,
  ]
  if (meta.isBodyWeightStale) lines.push('Peso corporal con más de 14 días')
  return lines
}

function formatVolumeTooltipAfterBody(point: TimeSeriesPoint): string[] {
  const meta = volumeMetaByDate.value.get(point.date)
  if (!meta) return []
  const lines = [`${formatNumber(meta.sessionCount)} sesión${meta.sessionCount === 1 ? '' : 'es'}`]
  if (meta.hasDumbbell) lines.push('cuenta 2 mancuernas')
  if (meta.omittedSets > 0) lines.push(`${meta.omittedSets} serie${meta.omittedSets === 1 ? '' : 's'} omitida${meta.omittedSets === 1 ? '' : 's'}`)
  return lines
}

function onSelectPoint(datasetId: string, event: { point: TimeSeriesPoint }): void {
  selectedPoint.value = { datasetId, date: event.point.date }
}

function onSelectE1rmPoint(event: TimeSeriesSelectEvent): void {
  onSelectPoint(event.datasetId, event)
}

function onSelectVolumePoint(event: { point: TimeSeriesPoint }): void {
  onSelectPoint('volume', event)
}

async function onSelectExercise(exerciseId: string): Promise<void> {
  selectedPoint.value = null
  await store.selectExercise(exerciseId)
}

function onSelectRange(value: string): void {
  const match = RANGE_OPTIONS.find((option) => option.value === value)
  if (!match) return
  selectedPoint.value = null
  void store.selectRange(match.value)
}

function onSelectE1rmMode(value: string): void {
  const match = E1RM_MODE_OPTIONS.find((option) => option.value === value)
  if (!match) return
  selectedPoint.value = null
  void store.selectE1rmMode(match.value)
}

function isLoadType(value: string): value is LoadType {
  return value === 'total' || value === 'por_mancuerna' || value === 'peso_corporal_mas_lastre'
}

function onSelectLoadType(value: string): void {
  if (!isLoadType(value)) return
  selectedPoint.value = null
  void store.selectLoadType(value)
}

watch(
  () => store.stats,
  () => {
    selectedPoint.value = null
  },
)

onMounted(() => {
  void store.init()
})
</script>

<template>
  <div class="flex flex-col gap-5 pb-4">
    <PageHeader title="Estadísticas" subtitle="Progreso derivado de tus series">
      <template #actions>
        <BaseButton variant="secondary" size="sm" @click="router.push('/historial')">Historial</BaseButton>
      </template>
    </PageHeader>

    <p
      v-if="store.error"
      role="alert"
      class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {{ store.error }}
    </p>

    <EmptyState
      v-if="!store.loading && store.exercises.length === 0"
      title="Sin historial todavía"
      description="Completá al menos una sesión para ver tu e1RM, fuerza relativa, tonelaje y récords."
    >
      <template #icon>
        <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M4 20V10m5 10V5m5 15v-7m5 7V8" />
        </svg>
      </template>
    </EmptyState>

    <template v-else>
      <section class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3.5">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-text">Ejercicio</h2>
          <button
            v-if="stats?.hasSampleData"
            type="button"
            class="rounded-md border border-border bg-surface-raised px-2 py-1 text-[11px] text-text-muted"
            disabled
          >
            Datos de ejemplo
          </button>
        </div>

        <button
          type="button"
          class="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-border bg-surface-raised px-3.5 py-2 text-left"
          aria-label="Elegir ejercicio con historial"
          @click="pickerOpen = true"
        >
          <span class="flex min-w-0 flex-wrap items-center gap-1.5">
            <span class="truncate text-sm font-semibold text-text">
              {{ stats?.exerciseName ?? store.selectedExercise?.name ?? 'Elegir ejercicio' }}
            </span>
            <span
              v-if="stats"
              class="shrink-0 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] text-text-muted"
            >
              {{ LOAD_TYPE_SHORT_LABELS[stats.loadType] }}
            </span>
            <span
              v-if="stats?.archived"
              class="shrink-0 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] text-text-muted"
            >
              Archivado
            </span>
          </span>
          <svg viewBox="0 0 24 24" class="h-5 w-5 shrink-0 text-text-muted" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <div class="flex flex-col gap-1.5">
          <p class="text-xs text-text-muted">Rango</p>
          <SegmentedControl
            :model-value="store.range"
            :options="RANGE_OPTIONS"
            ariaLabel="Rango de fechas"
            @update:model-value="onSelectRange"
          />
        </div>

        <div v-if="stats && stats.availableLoadTypes.length > 1" class="flex flex-col gap-1.5">
          <p class="text-xs text-text-muted">Tipo de carga</p>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="loadType in stats.availableLoadTypes"
              :key="loadType"
              type="button"
              class="min-h-12 flex-1 rounded-xl border px-2.5 text-xs font-medium"
              :class="
                loadType === stats.loadType
                  ? 'border-accent bg-accent/15 text-text'
                  : 'border-border bg-surface-raised text-text-muted'
              "
              :aria-pressed="loadType === stats.loadType"
              @click="onSelectLoadType(loadType)"
            >
              {{ LOAD_TYPE_SHORT_LABELS[loadType] }}
            </button>
          </div>
        </div>

        <div class="flex flex-col gap-1.5">
          <p class="text-xs text-text-muted">e1RM</p>
          <SegmentedControl
            :model-value="store.e1rmMode"
            :options="E1RM_MODE_OPTIONS"
            ariaLabel="Modo de e1RM"
            @update:model-value="onSelectE1rmMode"
          />
        </div>
      </section>

      <div
        v-if="store.loading && !store.stats"
        class="rounded-2xl border border-border bg-surface p-5 text-center text-sm text-text-muted"
      >
        Cargando estadísticas...
      </div>

      <template v-else-if="stats">
        <section class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-xs text-text-muted">Tendencia general</p>
              <p class="mt-0.5 flex items-center gap-2 text-base font-bold" :class="trendDisplay.classes">
                <span aria-hidden="true">{{ trendDisplay.icon }}</span>
                <span>{{ trendDisplay.label }}</span>
              </p>
            </div>
            <button
              type="button"
              class="min-h-12 rounded-xl border border-border bg-surface-raised px-3.5 text-xs font-medium text-text"
              @click="trendHelpOpen = true"
            >
              ¿Cómo se calcula?
            </button>
          </div>
          <p class="text-xs text-text-muted">
            Regresión lineal sobre el mejor e1RM ({{ e1rmModeLabel }}) de cada día ·
            {{ stats.sessionCount }} sesión{{ stats.sessionCount === 1 ? '' : 'es' }} en el rango
          </p>
        </section>

        <p
          v-if="stats.sessionCount === 0"
          class="rounded-xl border border-border bg-surface-raised px-4 py-3 text-sm text-text-muted"
        >
          No hay sesiones de este ejercicio en el rango seleccionado. Probá con un rango más amplio.
        </p>

        <div
          v-if="stats.loadType === 'peso_corporal_mas_lastre' && !stats.hasBodyWeightLogs"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning"
        >
          <span>Sin pesadas registradas: no se puede calcular la carga efectiva de este ejercicio.</span>
          <RouterLink to="/peso" class="min-h-12 inline-flex items-center font-semibold underline">
            Registrar peso
          </RouterLink>
        </div>

        <div
          v-if="stats.omittedMissingBwSets > 0 && !isLadrillos"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning"
        >
          <span>
            Se omitieron {{ stats.omittedMissingBwSets }} serie{{ stats.omittedMissingBwSets === 1 ? '' : 's' }}
            sin peso corporal registrado.
          </span>
          <RouterLink to="/peso" class="min-h-12 inline-flex items-center font-semibold underline">
            Ir a Peso
          </RouterLink>
        </div>

        <div
          v-if="stats.staleBodyWeightInfo"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning"
        >
          <span>
            Peso corporal del {{ formatCalendarDate(stats.staleBodyWeightInfo.date) }}
            (hace {{ stats.staleBodyWeightInfo.diffDays }} días): supera los 14 días de antigüedad.
          </span>
          <RouterLink to="/peso" class="min-h-12 inline-flex items-center font-semibold underline">
            Actualizar peso
          </RouterLink>
        </div>

        <p
          v-if="stats.omittedNonPositiveSets > 0 && !isLadrillos"
          class="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning"
        >
          Se omitieron {{ stats.omittedNonPositiveSets }} serie{{ stats.omittedNonPositiveSets === 1 ? '' : 's' }}
          con carga efectiva ≤ 0 kg.
        </p>

        <section v-if="!isLadrillos" class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-base font-semibold text-text">Fuerza relativa</h2>
            <span class="text-xs text-text-muted">e1RM {{ e1rmModeLabel }} / peso corporal</span>
          </div>

          <div class="flex flex-wrap items-baseline gap-3">
            <p class="text-2xl font-bold tabular-nums text-text">
              {{ stats.latestRelativeStrength === null ? '—' : `${formatNumber(stats.latestRelativeStrength)}× BW` }}
            </p>
            <p v-if="relativeDeltaText" class="text-sm font-semibold tabular-nums" :class="relativeDeltaClass">
              {{ relativeDeltaText }} en el rango
            </p>
          </div>

          <p
            v-if="relativeSeries[0]?.points.length === 0"
            class="text-xs text-text-muted"
          >
            Necesitás pesadas registradas y e1RM calculable para ver la fuerza relativa.
          </p>

          <TimeSeriesChart
            v-else
            :series="relativeSeries"
            aria-label="Gráfico de fuerza relativa al peso corporal"
            :format-value="formatRelativeTick"
            :format-tooltip-after-body="(_id, point) => formatRelativeTooltipAfterBody(point)"
            @select-point="onSelectPoint('relative', $event)"
          />

          <div
            v-if="selectedRelativeMeta"
            class="rounded-xl border border-border bg-surface-raised px-3.5 py-3 text-xs text-text-muted"
          >
            <p class="font-semibold text-text">{{ formatCalendarDate(selectedRelativeMeta.date) }}</p>
            <p class="mt-1">
              {{ formatNumber(selectedRelativeMeta.ratio) }}× BW · e1RM
              {{ formatNumber(Number(selectedRelativeMeta.e1rm.toFixed(1))) }} kg · peso corporal
              {{ formatNumber(selectedRelativeMeta.bodyWeightKg) }} kg del
              {{ formatCalendarDate(selectedRelativeMeta.bodyWeightDate) }}
            </p>
            <p v-if="selectedRelativeMeta.isBodyWeightStale" class="mt-1 text-warning">
              Advertencia: peso corporal con más de 14 días.
            </p>
          </div>
        </section>

        <section v-if="!isLadrillos" class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-base font-semibold text-text">e1RM por sesión</h2>
            <span class="text-xs text-text-muted">{{ e1rmModeLabel }} · {{ LOAD_TYPE_SHORT_LABELS[stats.loadType] }}</span>
          </div>

          <p v-if="e1rmSeries[0]?.points.length === 0" class="text-xs text-text-muted">
            Sin valores de e1RM en este rango.
          </p>

          <template v-else>
            <TimeSeriesChart
              :series="e1rmSeries"
              aria-label="Gráfico de e1RM por sesión"
              :format-value="formatE1rmTick"
              :format-tooltip-after-body="formatE1rmTooltipAfterBody"
              @select-point="onSelectE1rmPoint"
            />

            <p v-if="stats.lowPrecisionCount > 0" class="text-xs text-warning">
              ▲ {{ stats.lowPrecisionCount }} punto{{ stats.lowPrecisionCount === 1 ? '' : 's' }} de baja precisión
              (reps + RIR &gt; 15). Tocá el punto para ver el detalle.
            </p>

            <p v-if="store.e1rmMode === 'rir' && stats.missingRirSetsCount > 0" class="text-xs text-text-muted">
              {{ stats.missingRirSetsCount }} serie{{ stats.missingRirSetsCount === 1 ? '' : 's' }} sin RIR:
              se usó RIR 0.
            </p>

            <div
              v-if="selectedE1rmMeta"
              class="rounded-xl border border-border bg-surface-raised px-3.5 py-3 text-xs text-text-muted"
            >
              <p class="font-semibold text-text">{{ formatCalendarDate(selectedE1rmMeta.date) }}</p>
              <p class="mt-1">
                {{ formatNumber(selectedE1rmMeta.weight) }} kg × {{ formatNumber(selectedE1rmMeta.reps) }} reps @
                RIR {{ selectedE1rmMeta.rir === null ? '—' : formatNumber(selectedE1rmMeta.rir) }} ·
                e1RM {{ formatNumber(Number(selectedE1rmMeta.e1rm.toFixed(1))) }} kg
              </p>
              <p v-if="selectedE1rmMeta.lowPrecision" class="mt-1 text-warning">
                Baja precisión: reps + RIR &gt; 15.
              </p>
              <p v-if="selectedE1rmMeta.usedZeroRirFallback" class="mt-1">
                RIR sin registrar: se usó 0 para el cálculo ajustado.
              </p>
              <p
                v-if="selectedE1rmMeta.bodyWeightDate && selectedE1rmMeta.bodyWeightKg !== null"
                class="mt-1"
              >
                Peso corporal usado: {{ formatNumber(selectedE1rmMeta.bodyWeightKg) }} kg del
                {{ formatCalendarDate(selectedE1rmMeta.bodyWeightDate) }}
                <span v-if="selectedE1rmMeta.isBodyWeightStale" class="text-warning">(> 14 días)</span>
              </p>
            </div>
          </template>
        </section>

        <section v-if="!isLadrillos" class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-base font-semibold text-text">Tonelaje por sesión</h2>
            <span class="text-xs text-text-muted">{{ LOAD_TYPE_SHORT_LABELS[stats.loadType] }}</span>
          </div>

          <p v-if="stats.hasDumbbellNote" class="text-xs text-text-muted">
            cuenta 2 mancuernas
          </p>

          <p v-if="volumePoints.length === 0" class="text-xs text-text-muted">
            Sin tonelaje calculable en este rango.
          </p>

          <TimeSeriesBarChart
            v-else
            label="Tonelaje"
            :points="volumePoints"
            aria-label="Gráfico de tonelaje por sesión"
            :format-value="formatVolumeTick"
            :format-tooltip-after-body="formatVolumeTooltipAfterBody"
            @select-point="onSelectVolumePoint"
          />

          <p
            v-if="stats.totalVolumeOmittedSets > 0"
            class="text-xs text-warning"
          >
            {{ stats.totalVolumeOmittedSets }} serie{{ stats.totalVolumeOmittedSets === 1 ? '' : 's' }}
            omitida{{ stats.totalVolumeOmittedSets === 1 ? '' : 's' }} del tonelaje.
          </p>

          <div
            v-if="selectedVolumeMeta"
            class="rounded-xl border border-border bg-surface-raised px-3.5 py-3 text-xs text-text-muted"
          >
            <p class="font-semibold text-text">{{ formatCalendarDate(selectedVolumeMeta.date) }}</p>
            <p class="mt-1">
              {{ formatNumber(Math.round(selectedVolumeMeta.total)) }} kg ·
              {{ selectedVolumeMeta.sessionCount }} sesión{{ selectedVolumeMeta.sessionCount === 1 ? '' : 'es' }}
            </p>
            <p v-if="selectedVolumeMeta.hasDumbbell" class="mt-1">cuenta 2 mancuernas</p>
            <p v-if="selectedVolumeMeta.omittedSets > 0" class="mt-1 text-warning">
              {{ selectedVolumeMeta.omittedSets }} serie{{ selectedVolumeMeta.omittedSets === 1 ? '' : 's' }}
              omitida{{ selectedVolumeMeta.omittedSets === 1 ? '' : 's' }}
            </p>
          </div>
        </section>

        <p v-if="isLadrillos" class="rounded-xl border border-border bg-surface-raised px-4 py-3 text-xs text-text-muted">
          Ejercicio por ladrillos: se registra progreso por carga (ladrillos) y reps. e1RM, tonelaje y fuerza relativa no aplican.
        </p>

        <PrCard
          :prs="stats.prs"
          :load-type="stats.loadType"
          :e1rm-mode="store.e1rmMode"
        />
      </template>
    </template>

    <StatsExercisePickerSheet
      v-model:open="pickerOpen"
      :exercises="store.exercises"
      :selected-id="store.selectedExerciseId"
      @select="onSelectExercise"
    />

    <TrendHelpSheet v-model:open="trendHelpOpen" />
  </div>
</template>
