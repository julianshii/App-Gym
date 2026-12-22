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
import {
  addCalendarDays,
  compareCalendarDates,
  diffCalendarDays,
  formatCalendarDate,
  formatShortCalendarDate,
} from '@/domain/dates'
import { formatNumber } from '@/domain/numbers'
import type { CalendarDate } from '@/domain/types'

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip, Legend)

export interface TimeSeriesPoint {
  date: CalendarDate
  value: number
  meta?: Record<string, unknown>
}

export interface TimeSeriesDataset {
  id: string
  label: string
  points: readonly TimeSeriesPoint[]
  colorToken?: ChartColorToken
  dashed?: boolean
  pointRadius?: number
  borderWidth?: number
  showPoints?: boolean
  spanGaps?: boolean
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
  }>(),
  {
    ariaLabel: 'Gráfico de evolución',
    heightClass: 'h-60',
    showLegend: false,
    formatValue: (value: number) => formatNumber(value),
    formatXTick: undefined,
    formatXTooltip: (date: CalendarDate) => formatCalendarDate(date),
  },
)

const emit = defineEmits<{
  'select-point': [payload: TimeSeriesSelectEvent]
}>()

const { theme, resolveColor } = useChartTheme()

const preparedSeries = computed(() => {
  const nonEmpty = props.series.map((dataset) => ({
    dataset,
    points: [...dataset.points]
      .filter((point) => Number.isFinite(point.value))
      .sort((a, b) => compareCalendarDates(a.date, b.date)),
  }))

  let originDate: CalendarDate | null = null
  for (const item of nonEmpty) {
    const first = item.points[0]
    if (!first) continue
    if (originDate === null || compareCalendarDates(first.date, originDate) < 0) {
      originDate = first.date
    }
  }

  let minX = 0
  let maxX = 0
  let minY: number | null = null
  let maxY: number | null = null
  let hasPoints = false

  const mapped = nonEmpty.map(({ dataset, points }) => {
    const data: Point[] = []
    if (originDate !== null) {
      for (const point of points) {
        const x = diffCalendarDays(originDate, point.date)
        if (x === null) continue
        if (!hasPoints) {
          minX = x
          maxX = x
          minY = point.value
          maxY = point.value
          hasPoints = true
        } else {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (minY === null || point.value < minY) minY = point.value
          if (maxY === null || point.value > maxY) maxY = point.value
        }
        data.push({ x, y: point.value })
      }
    }
    return { dataset, points, data }
  })

  return { originDate, minX, maxX, minY, maxY, hasPoints, mapped }
})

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
  const { originDate, minX, maxX, minY, maxY, hasPoints, mapped } = preparedSeries.value
  const singleDay = hasPoints && minX === maxX
  const spanDays = hasPoints ? maxX - minX : 0
  const xMin = singleDay ? minX - 1 : minX
  const xMax = singleDay ? maxX + 1 : maxX

  let suggestedMinY: number | undefined
  let suggestedMaxY: number | undefined
  if (minY !== null && maxY !== null && minY === maxY) {
    const pad = Math.abs(minY) < 10 ? 0.5 : Math.max(0.5, Math.abs(minY) * 0.02)
    suggestedMinY = minY - pad
    suggestedMaxY = maxY + pad
  }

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
      if (!first) return
      const seriesItem = mapped[first.datasetIndex]
      const point = seriesItem?.points[first.index]
      if (!seriesItem || !point) return
      emit('select-point', {
        datasetId: seriesItem.dataset.id,
        point,
        index: first.index,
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
        backgroundColor: theme.surfaceRaised,
        borderColor: theme.border,
        borderWidth: 1,
        titleColor: theme.text,
        bodyColor: theme.text,
        padding: 10,
        displayColors: true,
        callbacks: {
          title: (items) => {
            const first = items[0]
            if (!first || originDate === null) return ''
            const rawX = first.parsed.x
            if (rawX === null || !Number.isFinite(rawX)) return ''
            const date = addCalendarDays(originDate, Math.round(rawX))
            return date ? props.formatXTooltip(date) : ''
          },
          label: (item) => {
            const rawY = item.parsed.y
            if (rawY === null || !Number.isFinite(rawY)) return ''
            const prefix = item.dataset.label ? `${item.dataset.label}: ` : ''
            return `${prefix}${props.formatValue(rawY)}`
          },
        },
      },
    },
    scales: {
      x: {
        type: 'linear',
        min: hasPoints ? xMin : undefined,
        max: hasPoints ? xMax : undefined,
        grid: {
          color: theme.grid,
        },
        border: {
          color: theme.border,
        },
        ticks: {
          color: theme.textMuted,
          precision: 0,
          stepSize: singleDay ? 1 : undefined,
          autoSkip: true,
          maxTicksLimit: singleDay ? 3 : 5,
          maxRotation: 0,
          font: {
            family: theme.fontFamily,
            size: 11,
          },
          callback: (value) => {
            if (originDate === null) return ''
            const numeric = typeof value === 'number' ? value : Number(value)
            if (!Number.isInteger(numeric)) return ''
            const date = addCalendarDays(originDate, numeric)
            if (!date) return ''
            if (props.formatXTick) return props.formatXTick(date)
            return spanDays > 300 ? formatCalendarDate(date) : formatShortCalendarDate(date)
          },
        },
      },
      y: {
        suggestedMin: suggestedMinY,
        suggestedMax: suggestedMaxY,
        grid: {
          color: theme.grid,
        },
        border: {
          color: theme.border,
        },
        ticks: {
          color: theme.textMuted,
          maxTicksLimit: 5,
          font: {
            family: theme.fontFamily,
            size: 11,
          },
          callback: (value) => {
            const numeric = typeof value === 'number' ? value : Number(value)
            return Number.isFinite(numeric) ? props.formatValue(numeric) : ''
          },
        },
      },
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
