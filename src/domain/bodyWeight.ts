import { compareCalendarDates, diffCalendarDays } from './dates'
import type { BodyWeightLog, CalendarDate } from './types'

export interface NearestBodyWeightResult {
  log: BodyWeightLog
  diffDays: number
  isStale: boolean
}

export function nearestBodyWeight(
  logs: readonly BodyWeightLog[],
  dateISO: CalendarDate,
): NearestBodyWeightResult | null {
  let best: NearestBodyWeightResult | null = null

  for (const log of logs) {
    const signedDiff = diffCalendarDays(log.date, dateISO)
    if (signedDiff === null) continue
    const diffDays = Math.abs(signedDiff)

    const isBetter =
      best === null ||
      diffDays < best.diffDays ||
      (diffDays === best.diffDays && compareCalendarDates(log.date, best.log.date) < 0)
    if (isBetter) {
      best = { log, diffDays, isStale: diffDays > 14 }
    }
  }

  return best
}
