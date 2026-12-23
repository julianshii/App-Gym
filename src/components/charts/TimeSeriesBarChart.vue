<script setup lang="ts">
import { computed } from 'vue'
import {
  BarController,
  BarElement,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from 'chart.js'
import { Bar } from 'vue-chartjs'
import { useChartTheme, type ChartColorToken } from '@/composables/useChartTheme'
import { formatCalendarDate } from '@/domain/dates'
import { formatNumber } from '@/domain/numbers'
import type { CalendarDate } from '@/domain/types'
import {
  buildBaseTooltipOptions,
  buildLinearXScale,
  buildLinearYScale,
  prepareTimeSeries,
  type BaseTimeSeriesPoint,
} from './timeSeriesUtils'

ChartJS.register(BarController, BarElement, LinearScale, Tooltip, Legend)

export interface TimeSeriesBarSelectEvent {
  point: BaseTimeSeriesPoint
  index: number
}

const props = withDefaults(
  defineProps<{
    label: string
    points: readonly BaseTimeSeriesPoint[]
    colorToken?: ChartColorToken
    ariaLabel?: string
    heightClass?: string
    formatValue?: (value: number) => string
    formatXTick?: (date: CalendarDate) => string
    formatXTooltip?: (date: CalendarDate) => string
    formatTooltipAfterBody?: (point: BaseTimeSeriesPoint, index: number) => string[]
  }>(),
  {
    colorToken: 'accent',
    ariaLabel: 'Gráfico de barras por fecha',
    heightClass: 'h-52',
    formatValue: (value: number) => formatNumber(value),
    formatXTick: undefined,
    formatXTooltip: (date: CalendarDate) => formatCalendarDate(date),
    formatTooltipAfterBody: undefined,
  },
)

const emit = defineEmits<{
  'select-point': [payload: TimeSeriesBarSelectEvent]
}>()

const { theme, resolveColor } = useChartTheme()

const preparedSeries = computed(() =>
  prepareTimeSeries([{ id: 'bars', label: props.label, points: props.points }]),
)

type BarDataPoint = { x: number; y: number }

const chartData = computed<ChartData<'bar', BarDataPoint[]>>(() => {
  const color = resolveColor(props.colorToken)
  const item = preparedSeries.value.mapped[0]
  const data: BarDataPoint[] = []
  for (const point of item?.data ?? []) {
    if (
      point.x === null ||
      point.y === null ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y)
    ) {
      continue
    }
    data.push({ x: point.x, y: point.y })
  }
  return {
    datasets: [
      {
        label: props.label,
        data,
        backgroundColor: color,
        borderColor: color,
        borderWidth: 0,
        borderRadius: 4,
        maxBarThickness: 20,
        minBarLength: 2,
      },
    ],
  }
})

const chartOptions = computed<ChartOptions<'bar'>>(() => {
  const prepared = preparedSeries.value
  const item = prepared.mapped[0]
  const baseTooltip = buildBaseTooltipOptions(
    theme,
    prepared.originDate,
    props.formatValue,
    props.formatXTooltip,
  )

  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: {
      mode: 'nearest',
      axis: 'x',
      intersect: false,
    },
    onClick: (_event, elements) => {
      const first = elements[0]
      if (!first || !item) return
      const point = item.points[first.index]
      if (!point) return
      emit('select-point', { point, index: first.index })
    },
    plugins: {
      legend: {
        display: false,
      },
      tooltip: {
        ...baseTooltip,
        callbacks: {
          ...baseTooltip.callbacks,
          afterBody: (items) => {
            if (!props.formatTooltipAfterBody || !item) return []
            const first = items[0]
            if (!first) return []
            const point = item.points[first.dataIndex]
            if (!point) return []
            return props.formatTooltipAfterBody(point, first.dataIndex)
          },
        },
      },
    },
    scales: {
      x: buildLinearXScale(prepared, theme, {
        padEdges: true,
        formatXTick: props.formatXTick,
      }),
      y: buildLinearYScale(theme, props.formatValue, {
        beginAtZero: true,
      }),
    },
  }
})
</script>

<template>
  <div
    class="relative w-full min-w-0 overflow-hidden"
    :class="heightClass"
    role="img"
    :aria-label="ariaLabel"
  >
    <Bar :data="chartData" :options="chartOptions" />
  </div>
</template>
