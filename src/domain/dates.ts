import type { CalendarDate } from './types'

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const MS_PER_DAY = 86_400_000
const SHORT_MONTHS_ES_AR = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export function localDateISO(date: Date): string {
  const year = date.getFullYear().toString().padStart(4, '0')
  const month = (date.getMonth() + 1).toString().padStart(2, '0')
  const day = date.getDate().toString().padStart(2, '0')
  return `${year}-${month}-${day}`
}

interface DateParts {
  year: number
  month: number
  day: number
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
}

function parseParts(value: string): DateParts | null {
  const match = DATE_PATTERN.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!Number.isInteger(year) || year < 1) return null
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth(year, month - 1)) return null

  return { year, month, day }
}

function formatParts(parts: DateParts): CalendarDate {
  return `${parts.year.toString().padStart(4, '0')}-${parts.month.toString().padStart(2, '0')}-${parts.day.toString().padStart(2, '0')}`
}

export function isCalendarDate(value: string): boolean {
  return parseParts(value) !== null
}

export function diffCalendarDays(from: CalendarDate, to: CalendarDate): number | null {
  const fromParts = parseParts(from)
  const toParts = parseParts(to)
  if (!fromParts || !toParts) return null

  const fromDay = Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day)
  const toDay = Date.UTC(toParts.year, toParts.month - 1, toParts.day)
  return Math.round((toDay - fromDay) / MS_PER_DAY)
}

export function compareCalendarDates(a: CalendarDate, b: CalendarDate): -1 | 0 | 1 {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

export function addCalendarDays(date: CalendarDate, days: number): CalendarDate | null {
  const parts = parseParts(date)
  if (!parts || !Number.isInteger(days)) return null

  const timestamp = Date.UTC(parts.year, parts.month - 1, parts.day + days)
  return formatParts({
    year: new Date(timestamp).getUTCFullYear(),
    month: new Date(timestamp).getUTCMonth() + 1,
    day: new Date(timestamp).getUTCDate(),
  })
}

export function addCalendarMonths(date: CalendarDate, months: number): CalendarDate | null {
  const parts = parseParts(date)
  if (!parts || !Number.isInteger(months)) return null

  const monthIndex = parts.year * 12 + (parts.month - 1) + months
  const year = Math.floor(monthIndex / 12)
  const normalizedMonth = ((monthIndex % 12) + 12) % 12
  const day = Math.min(parts.day, daysInMonth(year, normalizedMonth))
  return formatParts({ year, month: normalizedMonth + 1, day })
}

export function formatCalendarDate(date: CalendarDate): string {
  const parts = parseParts(date)
  if (!parts) return date
  return `${parts.day} ${SHORT_MONTHS_ES_AR[parts.month - 1]} ${parts.year}`
}

export function formatShortCalendarDate(date: CalendarDate): string {
  const parts = parseParts(date)
  if (!parts) return date
  return `${parts.day} ${SHORT_MONTHS_ES_AR[parts.month - 1]}`
}

export function formatRelativeCalendarDate(refDate: CalendarDate, currentDate: CalendarDate): string {
  const diff = diffCalendarDays(refDate, currentDate)
  if (diff === null || diff < 0) return formatCalendarDate(refDate)
  if (diff === 0) return 'hoy'
  if (diff === 1) return 'ayer'
  return `hace ${diff} días`
}
