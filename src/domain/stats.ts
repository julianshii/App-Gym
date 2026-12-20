import { addCalendarDays, addCalendarMonths, compareCalendarDates, diffCalendarDays, isCalendarDate } from './dates'
import type { CalendarDate, RangeKey, RepRange, RirTarget, Trend, TrendPoint } from './types'

const RANGE_MONTHS: Record<Exclude<RangeKey, 'all'>, number> = {
  '1M': 1,
  '3M': 3,
  '6M': 6,
  '1A': 12,
}

function uniqueBestByDay(points: readonly TrendPoint[]): TrendPoint[] {
  const best = new Map<CalendarDate, number>()

  for (const point of points) {
    if (!Number.isFinite(point.value)) continue
    if (!isCalendarDate(point.date)) continue
    const current = best.get(point.date)
    if (current === undefined || point.value > current) best.set(point.date, point.value)
  }

  return [...best.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => compareCalendarDates(a.date, b.date))
}

export function trend(points: readonly TrendPoint[]): Trend {
  const byDay = uniqueBestByDay(points)
  if (byDay.length < 3) return 'insufficient'

  const firstDate = byDay[0]?.date
  if (firstDate === undefined) return 'insufficient'

  const xs: number[] = []
  const ys: number[] = []
  for (const point of byDay) {
    const x = diffCalendarDays(firstDate, point.date)
    if (x === null) return 'insufficient'
    xs.push(x)
    ys.push(point.value)
  }

  const meanX = xs.reduce((sum, value) => sum + value, 0) / xs.length
  const meanY = ys.reduce((sum, value) => sum + value, 0) / ys.length
  if (meanY <= 0 || !Number.isFinite(meanY)) return 'insufficient'

  let numerator = 0
  let denominator = 0
  for (let index = 0; index < xs.length; index += 1) {
    const x = xs[index] ?? 0
    const y = ys[index] ?? 0
    numerator += (x - meanX) * (y - meanY)
    denominator += (x - meanX) ** 2
  }
  if (denominator === 0) return 'insufficient'

  const slope = numerator / denominator
  const intercept = meanY - slope * meanX
  const maxX = xs[xs.length - 1] ?? 0
  const change = (intercept + slope * maxX - intercept) / meanY
  if (!Number.isFinite(change)) return 'insufficient'
  if (change >= 0.01) return 'improving'
  if (change <= -0.01) return 'declining'
  return 'flat'
}

export function movingAverageByDays(
  points: readonly TrendPoint[],
  windowDays = 7,
): TrendPoint[] {
  const window = Number.isInteger(windowDays) && windowDays > 0 ? windowDays : 7

  return points.map((point) => {
    if (!isCalendarDate(point.date) || !Number.isFinite(point.value)) return point

    const lowerDate = addCalendarDays(point.date, -(window - 1)) ?? point.date
    const candidates = points.filter(
      (candidate) =>
        isCalendarDate(candidate.date) &&
        Number.isFinite(candidate.value) &&
        compareCalendarDates(candidate.date, lowerDate) >= 0 &&
        compareCalendarDates(candidate.date, point.date) <= 0,
    )
    if (candidates.length === 0) return point

    const sum = candidates.reduce((total, candidate) => total + candidate.value, 0)
    return { date: point.date, value: sum / candidates.length }
  })
}

export function filterByRange(
  points: readonly TrendPoint[],
  range: RangeKey,
  today: CalendarDate,
): TrendPoint[] {
  if (!isCalendarDate(today)) return []

  const start = range === 'all' ? null : addCalendarMonths(today, -RANGE_MONTHS[range])
  if (range !== 'all' && start === null) return []

  return points.filter((point) => {
    if (!isCalendarDate(point.date)) return false
    if (compareCalendarDates(point.date, today) > 0) return false
    return start === null || compareCalendarDates(point.date, start) >= 0
  })
}

export function parseRange(input: string): RangeKey | null {
  const normalized = input.trim().toLowerCase()
  const entries: readonly [string, RangeKey][] = [
    ['1m', '1M'],
    ['3m', '3M'],
    ['6m', '6M'],
    ['1a', '1A'],
    ['todo', 'all'],
    ['all', 'all'],
  ]
  const match = entries.find(([label]) => label === normalized)
  return match?.[1] ?? null
}

const RIR_TARGET_PATTERN = /^(\d{1,2})(?:\s*-\s*(\d{1,2}))?$/

export function parseRirTarget(input: string): RirTarget | null {
  const match = RIR_TARGET_PATTERN.exec(input.trim())
  if (!match) return null

  const min = Number(match[1])
  const max = match[2] === undefined ? min : Number(match[2])
  if (!Number.isInteger(min) || !Number.isInteger(max)) return null
  if (min < 0 || max < 0 || min > 10 || max > 10 || min > max) return null

  return { min, max }
}

const REP_RANGE_PATTERN = /^(\d+)(?:\s*-\s*(\d+))?$/

export function parseRepRange(input: string): RepRange | null {
  const match = REP_RANGE_PATTERN.exec(input.trim())
  if (!match) return null

  const min = Number(match[1])
  const max = match[2] === undefined ? min : Number(match[2])
  if (!Number.isInteger(min) || !Number.isInteger(max)) return null
  if (min <= 0 || max <= 0 || min > max) return null

  return { min, max }
}
