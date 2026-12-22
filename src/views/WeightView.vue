<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import TimeSeriesChart, { type TimeSeriesDataset } from '@/components/charts/TimeSeriesChart.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import BodyWeightForm from '@/components/weight/BodyWeightForm.vue'
import BodyWeightList from '@/components/weight/BodyWeightList.vue'
import { formatCalendarDate, formatRelativeCalendarDate } from '@/domain/dates'
import { formatNumber } from '@/domain/numbers'
import type { BodyWeightLog, CalendarDate, RangeKey } from '@/domain/types'
import { useBodyWeightStore } from '@/stores/bodyWeightStore'

const RANGE_OPTIONS: ReadonlyArray<{ value: RangeKey; label: string }> = [
  { value: '1M', label: '1M' },
  { value: '3M', label: '3M' },
  { value: '6M', label: '6M' },
  { value: '1A', label: '1A' },
  { value: 'all', label: 'Todo' },
]

const store = useBodyWeightStore()
const formRef = ref<InstanceType<typeof BodyWeightForm> | null>(null)
const selectedDate = ref<CalendarDate>(store.today)
const feedbackMessage = ref<string | null>(null)
const pendingDelete = ref<BodyWeightLog | null>(null)

const headerSubtitle = computed(() => {
  const latest = store.latestLog
  if (!latest) return 'Registro diario en kilogramos'
  return `Último: ${formatNumber(latest.weightKg)} kg · ${formatRelativeCalendarDate(latest.date, store.today)}`
})

const chartSeries = computed<TimeSeriesDataset[]>(() => {
  const series: TimeSeriesDataset[] = [
    {
      id: 'daily',
      label: 'Peso diario',
      points: store.chartData.daily,
      colorToken: 'accent',
      pointRadius: store.chartData.daily.length === 1 ? 7 : 3,
    },
  ]

  if (store.showMovingAvg && store.chartData.movingAvg.length >= 2) {
    series.push({
      id: 'moving-avg',
      label: 'Media móvil 7 d',
      points: store.chartData.movingAvg,
      colorToken: 'warning',
      dashed: true,
      showPoints: false,
      borderWidth: 2,
    })
  }

  return series
})

const rangeStats = computed(() => store.chartData.stats)
const deltaDisplay = computed(() => {
  const stats = rangeStats.value
  if (!stats || stats.delta === null) return '—'
  const rounded = Number(stats.delta.toFixed(1))
  if (rounded === 0) return '0 kg'
  const sign = rounded > 0 ? '+' : '−'
  return `${sign}${formatNumber(Math.abs(rounded))} kg`
})

const deltaPctDisplay = computed(() => {
  const stats = rangeStats.value
  if (!stats || stats.deltaPct === null) return null
  const rounded = Number(stats.deltaPct.toFixed(1))
  if (rounded === 0) return '0%'
  const sign = rounded > 0 ? '+' : '−'
  return `${sign}${formatNumber(Math.abs(rounded))}%`
})

const deltaColorClass = computed(() => {
  const delta = rangeStats.value?.delta
  if (delta === null || delta === undefined || Number(delta.toFixed(1)) === 0) return 'text-text'
  return delta > 0 ? 'text-warning' : 'text-success'
})

const deleteConfirmOpen = computed({
  get: () => pendingDelete.value !== null,
  set: (open: boolean) => {
    if (!open) pendingDelete.value = null
  },
})

const deleteMessage = computed(() => {
  if (!pendingDelete.value) return ''
  return `Se eliminará la pesada del ${formatCalendarDate(pendingDelete.value.date)} (${formatNumber(pendingDelete.value.weightKg)} kg).`
})

function formatWeightTick(value: number): string {
  return `${formatNumber(Number(value.toFixed(1)))} kg`
}

function onRangeChange(value: string): void {
  const match = RANGE_OPTIONS.find((option) => option.value === value)
  if (match) store.setRange(match.value)
}

async function onFormSubmit(payload: { date: CalendarDate; weightKg: number; note: string }): Promise<void> {
  feedbackMessage.value = null
  const existed = store.logs.some((log) => log.date === payload.date)
  const saved = await store.upsert(payload)
  if (saved) {
    formRef.value?.markClean()
    feedbackMessage.value = existed ? 'Pesada actualizada.' : 'Pesada guardada.'
  }
}

async function onEditLog(log: BodyWeightLog): Promise<void> {
  feedbackMessage.value = null
  selectedDate.value = log.date
  await nextTick()
  formRef.value?.scrollToForm()
}

function onDeleteRequest(log: BodyWeightLog): void {
  feedbackMessage.value = null
  pendingDelete.value = log
}

async function confirmDelete(): Promise<void> {
  const target = pendingDelete.value
  pendingDelete.value = null
  if (!target) return

  const ok = await store.remove(target.id)
  if (ok) {
    feedbackMessage.value = 'Registro eliminado.'
    if (selectedDate.value === target.date) {
      selectedDate.value = store.today
    }
  }
}

onMounted(async () => {
  await store.load()
  selectedDate.value = store.today
})
</script>

<template>
  <div class="flex flex-col gap-5 pb-4">
    <PageHeader title="Peso corporal" :subtitle="headerSubtitle" />

    <p
      v-if="store.error"
      role="alert"
      class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {{ store.error }}
    </p>

    <p
      v-if="feedbackMessage"
      role="status"
      class="rounded-xl border border-success/40 bg-success/10 px-4 py-2.5 text-sm text-success"
    >
      {{ feedbackMessage }}
    </p>

    <BodyWeightForm
      ref="formRef"
      v-model:date="selectedDate"
      :logs="store.logs"
      :today="store.today"
      :saving="store.saving"
      @submit="onFormSubmit"
    />

    <section class="flex flex-col gap-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-semibold text-text">Evolución</h2>
        <button
          type="button"
          class="flex min-h-12 items-center gap-2 rounded-xl border px-3 text-xs font-medium"
          :class="
            store.showMovingAvg
              ? 'border-warning/50 bg-warning/15 text-warning'
              : 'border-border bg-surface text-text-muted'
          "
          :aria-pressed="store.showMovingAvg"
          @click="store.toggleMovingAvg"
        >
          <span class="inline-block w-4 border-t-2 border-dashed border-current" aria-hidden="true" />
          <span>Media 7 d</span>
        </button>
      </div>

      <SegmentedControl
        :model-value="store.range"
        :options="RANGE_OPTIONS"
        ariaLabel="Rango de fechas"
        @update:model-value="onRangeChange"
      />

      <div v-if="store.loading && store.logs.length === 0" class="rounded-2xl border border-border bg-surface p-4 text-sm text-text-muted">
        Cargando registros...
      </div>

      <EmptyState
        v-else-if="store.logs.length === 0"
        title="No hay pesadas registradas"
        description="Guardá tu peso para seguir tu evolución y calcular cargas relativas en tus ejercicios."
      >
        <template #icon>
          <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <path d="M12 4a8 8 0 0 1 8 8v4a8 8 0 0 1-16 0v-4a8 8 0 0 1 8-8zm0 4v3l2 2" />
          </svg>
        </template>
      </EmptyState>

      <template v-else>
        <div
          v-if="!rangeStats"
          class="rounded-2xl border border-border bg-surface p-5 text-center text-sm text-text-muted"
        >
          No hay pesadas en este rango. Probá seleccionar un rango más amplio.
        </div>

        <div v-else class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3.5">
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="min-w-0 rounded-xl bg-surface-raised px-2 py-2.5">
              <p class="text-[11px] text-text-muted">Variación</p>
              <p class="mt-0.5 text-sm font-bold tabular-nums" :class="deltaColorClass">
                {{ deltaDisplay }}
              </p>
              <p v-if="deltaPctDisplay" class="text-xs tabular-nums text-text-muted">
                ({{ deltaPctDisplay }})
              </p>
            </div>
            <div class="min-w-0 rounded-xl bg-surface-raised px-2 py-2.5">
              <p class="text-[11px] text-text-muted">Mínimo</p>
              <p class="mt-0.5 text-sm font-bold tabular-nums text-text">
                {{ formatNumber(rangeStats.min) }} kg
              </p>
            </div>
            <div class="min-w-0 rounded-xl bg-surface-raised px-2 py-2.5">
              <p class="text-[11px] text-text-muted">Máximo</p>
              <p class="mt-0.5 text-sm font-bold tabular-nums text-text">
                {{ formatNumber(rangeStats.max) }} kg
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
            <span class="inline-flex items-center gap-1.5">
              <span class="inline-block h-0.5 w-4 bg-accent" aria-hidden="true" />
              Peso diario
            </span>
            <span v-if="store.showMovingAvg && rangeStats.count >= 2" class="inline-flex items-center gap-1.5">
              <span class="inline-block w-4 border-t-2 border-dashed border-warning" aria-hidden="true" />
              Media móvil (7 días calendario)
            </span>
          </div>

          <TimeSeriesChart
            :series="chartSeries"
            aria-label="Gráfico de evolución de peso corporal"
            :format-value="formatWeightTick"
          />

          <p
            v-if="rangeStats.count === 1"
            class="text-center text-xs text-text-muted"
          >
            Agregá al menos 2 registros en el rango para ver la variación y la media móvil.
          </p>
        </div>
      </template>
    </section>

    <BodyWeightList
      v-if="store.logs.length > 0"
      :logs="store.logs"
      :disabled="store.saving"
      @edit="onEditLog"
      @delete="onDeleteRequest"
    />

    <ConfirmSheet
      v-model:open="deleteConfirmOpen"
      title="Borrar pesada"
      :message="deleteMessage"
      confirm-label="Borrar"
      cancel-label="Cancelar"
      danger
      @confirm="confirmDelete"
    />
  </div>
</template>
