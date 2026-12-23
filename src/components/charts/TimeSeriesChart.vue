<script setup lang="ts">
import { computed } from 'vue'
import {
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions,
  type Point,
} from 'chart.js'
import { Line } from 'vue-chartjs'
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

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip, Legend)

export type TimeSeriesPoint = BaseTimeSeriesPoint

export type TimeSeriesPointStyle = 'circle' | 'triangle' | 'rectRot'

export interface TimeSeriesDataset {
  id: string
  label: string
  points: readonly TimeSeriesPoint[]
  colorToken?: ChartColorToken
  dashed?: boolean
  pointRadius?: number
  pointStyle?: TimeSeriesPointStyle
  borderWidth?: number
  showLine?: boolean
  showPoints?: boolean
  spanGaps?: boolean
  excludeFromTooltip?: boolean
}

export interface TimeSeriesSelectEvent {
  datasetId: string
  point: TimeSeriesPoint
  index: number
}

const props = withDefaults(
  defineProps<{
    series: readonly TimeSeriesDataset[]
    ariaLabel?: string
    heightClass?: string
    showLegend?: boolean
    formatValue?: (value: number) => string
    formatXTick?: (date: CalendarDate) => string
    formatXTooltip?: (date: CalendarDate) => string
    formatTooltipAfterBody?: (
      datasetId: string,
      point: TimeSeriesPoint,
      index: number,
    ) => string[]
  }>(),
  {
    ariaLabel: 'Gráfico de evolución',
    heightClass: 'h-60',
    showLegend: false,
    formatValue: (value: number) => formatNumber(value),
    formatXTick: undefined,
    formatXTooltip: (date: CalendarDate) => formatCalendarDate(date),
    formatTooltipAfterBody: undefined,
  },
)

const emit = defineEmits<{
  'select-point': [payload: TimeSeriesSelectEvent]
}>()

const { theme, resolveColor } = useChartTheme()

const preparedSeries = computed(() => prepareTimeSeries(props.series))

const chartData = computed<ChartData<'line', Point[]>>(() => ({
  datasets: preparedSeries.value.mapped.map(({ dataset, data }) => {
    const color = resolveColor(dataset.colorToken ?? 'accent')
    const baseRadius = dataset.pointRadius ?? (data.length <= 1 ? 6 : 3)
    const showPoints = dataset.showPoints ?? true

    return {
      label: dataset.label,
      data,
      borderColor: color,
      backgroundColor: color,
      borderWidth: dataset.borderWidth ?? 2,
      borderDash: dataset.dashed ? [6, 4] : undefined,
      showLine: dataset.showLine ?? true,
      pointStyle: dataset.pointStyle ?? 'circle',
      pointRadius: showPoints ? baseRadius : 0,
      pointHoverRadius: 6,
      pointHitRadius: 16,
      pointBackgroundColor: color,
      pointBorderColor: theme.bg,
      pointBorderWidth: 1.5,
      tension: 0,
      fill: false,
      spanGaps: dataset.spanGaps ?? true,
    }
  }),
}))

const chartOptions = computed<ChartOptions<'line'>>(() => {
  const prepared = preparedSeries.value
  const { minY, maxY, mapped, originDate } = prepared

  let suggestedMinY: number | undefined
  let suggestedMaxY: number | undefined
  if (minY !== null && maxY !== null && minY === maxY) {
    const pad = Math.abs(minY) < 10 ? 0.5 : Math.max(0.5, Math.abs(minY) * 0.02)
    suggestedMinY = minY - pad
    suggestedMaxY = maxY + pad
  }

  const baseTooltip = buildBaseTooltipOptions(
    theme,
    originDate,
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
      const target = elements.find(
        (element) => !mapped[element.datasetIndex]?.dataset.excludeFromTooltip,
      )
      if (!target) return
      const seriesItem = mapped[target.datasetIndex]
      const point = seriesItem?.points[target.index]
      if (!seriesItem || !point) return
      emit('select-point', {
        datasetId: seriesItem.dataset.id,
        point,
        index: target.index,
      })
    },
    plugins: {
      legend: {
        display: props.showLegend,
        labels: {
          color: theme.textMuted,
          boxWidth: 12,
          font: {
            family: theme.fontFamily,
            size: 12,
          },
        },
      },
      tooltip: {
        ...baseTooltip,
        filter: (item) => !mapped[item.datasetIndex]?.dataset.excludeFromTooltip,
        callbacks: {
          ...baseTooltip.callbacks,
          afterBody: (items) => {
            if (!props.formatTooltipAfterBody) return []
            const first = items[0]
            if (!first) return []
            const seriesItem = mapped[first.datasetIndex]
            const point = seriesItem?.points[first.dataIndex]
            if (!seriesItem || !point) return []
            return props.formatTooltipAfterBody(
              seriesItem.dataset.id,
              point,
              first.dataIndex,
            )
          },
        },
      },
    },
    scales: {
      x: buildLinearXScale(prepared, theme, { formatXTick: props.formatXTick }),
      y: buildLinearYScale(theme, props.formatValue, {
        suggestedMin: suggestedMinY,
        suggestedMax: suggestedMaxY,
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
    <Line :data="chartData" :options="chartOptions" />
  </div>
</template>
