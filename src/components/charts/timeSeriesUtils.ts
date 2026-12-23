import type { Point, ScaleOptions, TooltipItem } from 'chart.js'
import type { ChartTheme } from '@/composables/useChartTheme'
import {
  addCalendarDays,
  compareCalendarDates,
  diffCalendarDays,
  formatShortCalendarDate,
  formatCalendarDate,
} from '@/domain/dates'
import type { CalendarDate } from '@/domain/types'

export interface BaseTimeSeriesPoint {
  date: CalendarDate
  value: number
  meta?: Record<string, unknown>
}

export interface PreparedSeriesItem<TDataset extends { points: readonly BaseTimeSeriesPoint[] }> {
  dataset: TDataset
  points: BaseTimeSeriesPoint[]
  data: Point[]
}

export interface PreparedTimeSeries<TDataset extends { points: readonly BaseTimeSeriesPoint[] }> {
  originDate: CalendarDate | null
  minX: number
  maxX: number
  minY: number | null
  maxY: number | null
  hasPoints: boolean
  mapped: PreparedSeriesItem<TDataset>[]
}

type TooltipBaseItem = TooltipItem<'line' | 'bar'>

export interface TimeSeriesTooltipOptions {
  backgroundColor: string
  borderColor: string
  borderWidth: number
  titleColor: string
  bodyColor: string
  padding: number
  displayColors: boolean
  callbacks: {
    title: (items: readonly TooltipBaseItem[]) => string
    label: (item: TooltipBaseItem) => string
  }
}

export function prepareTimeSeries<TDataset extends { points: readonly BaseTimeSeriesPoint[] }>(
  series: readonly TDataset[],
): PreparedTimeSeries<TDataset> {
  const nonEmpty = series.map((dataset) => ({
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
}

export function buildLinearXScale(
  prepared: {
    originDate: CalendarDate | null
    minX: number
    maxX: number
    hasPoints: boolean
  },
  theme: ChartTheme,
  options: {
    padEdges?: boolean
    formatXTick?: (date: CalendarDate) => string
  } = {},
): ScaleOptions<'linear'> {
  const { originDate, minX, maxX, hasPoints } = prepared
  const singleDay = hasPoints && minX === maxX
  const spanDays = hasPoints ? maxX - minX : 0
  const pad = singleDay || options.padEdges ? 1 : 0
  const xMin = minX - pad
  const xMax = maxX + pad

  return {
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
        if (options.formatXTick) return options.formatXTick(date)
        return spanDays > 300 ? formatCalendarDate(date) : formatShortCalendarDate(date)
      },
    },
  }
}

export function buildLinearYScale(
  theme: ChartTheme,
  formatValue: (value: number) => string,
  extra: {
    suggestedMin?: number
    suggestedMax?: number
    beginAtZero?: boolean
  } = {},
): ScaleOptions<'linear'> {
  return {
    type: 'linear',
    beginAtZero: extra.beginAtZero,
    suggestedMin: extra.suggestedMin,
    suggestedMax: extra.suggestedMax,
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
        return Number.isFinite(numeric) ? formatValue(numeric) : ''
      },
    },
  }
}

export function buildBaseTooltipOptions(
  theme: ChartTheme,
  originDate: CalendarDate | null,
  formatValue: (value: number) => string,
  formatXTooltip: (date: CalendarDate) => string,
): TimeSeriesTooltipOptions {
  return {
    backgroundColor: theme.surfaceRaised,
    borderColor: theme.border,
    borderWidth: 1,
    titleColor: theme.text,
    bodyColor: theme.text,
    padding: 10,
    displayColors: true,
    callbacks: {
      title: (items: readonly TooltipBaseItem[]) => {
        const first = items[0]
        if (!first || originDate === null) return ''
        const rawX = first.parsed.x
        if (rawX === null || !Number.isFinite(rawX)) return ''
        const date = addCalendarDays(originDate, Math.round(rawX))
        return date ? formatXTooltip(date) : ''
      },
      label: (item: TooltipBaseItem) => {
        const rawY = item.parsed.y
        if (rawY === null || !Number.isFinite(rawY)) return ''
        const prefix = item.dataset.label ? `${item.dataset.label}: ` : ''
        return `${prefix}${formatValue(rawY)}`
      },
    },
  }
}
