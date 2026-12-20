import type { GymDatabase } from '../../db'
import type { BodyWeightLog, CalendarDate } from '@/domain/types'
import type { BodyWeightLogRepository } from '../ports'
import { DexieRepository, nowIso } from './base'

export class DexieBodyWeightLogRepository
  extends DexieRepository<BodyWeightLog>
  implements BodyWeightLogRepository
{
  private readonly database: GymDatabase

  constructor(database: GymDatabase) {
    super(database.bodyWeightLogs)
    this.database = database
  }

  async getByDate(date: CalendarDate): Promise<BodyWeightLog | null> {
    const log = await this.database.bodyWeightLogs.where('date').equals(date).first()
    return log ?? null
  }

  async upsertByDate(log: BodyWeightLog): Promise<BodyWeightLog> {
    return this.database.transaction('rw', [this.database.bodyWeightLogs], async () => {
      const existing = await this.getByDate(log.date)
      const saved: BodyWeightLog =
        existing === null
          ? log
          : {
              ...log,
              id: existing.id,
              createdAt: existing.createdAt,
              updatedAt: nowIso(),
            }
      await this.database.bodyWeightLogs.put(saved)
      return saved
    })
  }

  async listDescending(): Promise<BodyWeightLog[]> {
    return this.database.bodyWeightLogs.orderBy('date').reverse().toArray()
  }

  async listByRange(from: CalendarDate, to: CalendarDate): Promise<BodyWeightLog[]> {
    return this.database.bodyWeightLogs.where('date').between(from, to, true, true).toArray()
  }
}
