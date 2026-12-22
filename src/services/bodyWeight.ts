import { repositories as defaultRepositories, type Repositories } from '@/data'
import { compareCalendarDates, isCalendarDate, localDateISO } from '@/domain/dates'
import { generateId } from '@/domain/ids'
import { filterByRange, movingAverageByDays } from '@/domain/stats'
import type { BodyWeightLog, CalendarDate, RangeKey, TrendPoint } from '@/domain/types'

export const BODY_WEIGHT_MIN_KG = 20
export const BODY_WEIGHT_MAX_KG = 500
export const BODY_WEIGHT_NOTE_MAX_LENGTH = 140
export const BODY_WEIGHT_MOVING_AVG_DAYS = 7

export interface BodyWeightInput {
  date: CalendarDate
  weightKg: number | null
  note?: string
}

export interface BodyWeightValidationResult {
  valid: boolean
  error: string | null
  normalized?: {
    date: CalendarDate
    weightKg: number
    note?: string
  }
}

export interface BodyWeightRangeStats {
  count: number
  min: number
  max: number
  delta: number | null
  deltaPct: number | null
}

export interface BodyWeightChartData {
  daily: TrendPoint[]
  movingAvg: TrendPoint[]
  stats: BodyWeightRangeStats | null
}

export function validateBodyWeightInput(
  input: BodyWeightInput,
  today: CalendarDate = localDateISO(new Date()),
): BodyWeightValidationResult {
  if (!isCalendarDate(input.date)) {
    return { valid: false, error: 'Ingresá una fecha válida.' }
  }
  if (!isCalendarDate(today)) {
    return { valid: false, error: 'La fecha actual no es válida.' }
  }
  if (compareCalendarDates(input.date, today) > 0) {
    return { valid: false, error: 'No podés registrar un peso en una fecha futura.' }
  }
  if (
    input.weightKg === null ||
    !Number.isFinite(input.weightKg) ||
    input.weightKg < BODY_WEIGHT_MIN_KG ||
    input.weightKg > BODY_WEIGHT_MAX_KG
  ) {
    return {
      valid: false,
      error: `Ingresá un peso corporal entre ${BODY_WEIGHT_MIN_KG} y ${BODY_WEIGHT_MAX_KG} kg.`,
    }
  }
  if (input.note !== undefined) {
    const trimmed = input.note.trim()
    if (trimmed.length > BODY_WEIGHT_NOTE_MAX_LENGTH) {
      return {
        valid: false,
        error: `La nota no puede superar los ${BODY_WEIGHT_NOTE_MAX_LENGTH} caracteres.`,
      }
    }
    return {
      valid: true,
      error: null,
      normalized: {
        date: input.date,
        weightKg: input.weightKg,
        note: trimmed,
      },
    }
  }

  return {
    valid: true,
    error: null,
    normalized: {
      date: input.date,
      weightKg: input.weightKg,
    },
  }
}

export async function listBodyWeightLogs(
  repos: Repositories = defaultRepositories,
): Promise<BodyWeightLog[]> {
  return repos.bodyWeightLogs.listDescending()
}

export async function getBodyWeightByDate(
  date: CalendarDate,
  repos: Repositories = defaultRepositories,
): Promise<BodyWeightLog | null> {
  return repos.bodyWeightLogs.getByDate(date)
}

export async function upsertBodyWeight(
  input: BodyWeightInput,
  repos: Repositories = defaultRepositories,
  today: CalendarDate = localDateISO(new Date()),
): Promise<BodyWeightLog> {
  const validation = validateBodyWeightInput(input, today)
  if (!validation.valid || !validation.normalized) {
    throw new Error(validation.error ?? 'Datos de peso corporal inválidos.')
  }

  const { date, weightKg, note } = validation.normalized

  return repos.transaction(['bodyWeightLogs'], async () => {
    const existing = await repos.bodyWeightLogs.getByDate(date)
    const now = new Date().toISOString()
    const resolvedNote = note === undefined ? (existing?.note ?? '') : note

    return repos.bodyWeightLogs.upsertByDate({
      id: existing?.id ?? generateId(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      date,
      weightKg,
      note: resolvedNote,
      isSample: false,
    })
  })
}

export async function deleteBodyWeight(
  id: string,
  repos: Repositories = defaultRepositories,
): Promise<void> {
  await repos.bodyWeightLogs.delete(id)
}

export function buildBodyWeightChartData(
  logs: readonly BodyWeightLog[],
  range: RangeKey,
  today: CalendarDate,
): BodyWeightChartData {
  const allPoints: TrendPoint[] = logs
    .filter((log) => isCalendarDate(log.date) && Number.isFinite(log.weightKg))
    .map((log) => ({ date: log.date, value: log.weightKg }))
    .sort((a, b) => compareCalendarDates(a.date, b.date))

  const allMovingAvg = movingAverageByDays(allPoints, BODY_WEIGHT_MOVING_AVG_DAYS)
  const daily = filterByRange(allPoints, range, today)
  const movingAvg = filterByRange(allMovingAvg, range, today)

  if (daily.length === 0) {
    return { daily: [], movingAvg: [], stats: null }
  }

  let min = daily[0]?.value ?? 0
  let max = min
  for (const point of daily) {
    if (point.value < min) min = point.value
    if (point.value > max) max = point.value
  }

  const first = daily[0]?.value ?? 0
  const last = daily[daily.length - 1]?.value ?? first
  const hasMultiple = daily.length >= 2
  const delta = hasMultiple ? last - first : null
  const deltaPct = hasMultiple && first > 0 ? ((last - first) / first) * 100 : null

  return {
    daily,
    movingAvg,
    stats: {
      count: daily.length,
      min,
      max,
      delta,
      deltaPct,
    },
  }
}
