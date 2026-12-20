import type { Table } from 'dexie'
import type { SettingKey, SettingRow } from '../../db'
import type { Settings } from '@/domain/types'
import type { SettingsRepository } from '../ports'
import { nowIso } from './base'

export const DEFAULT_SETTINGS: Settings = {
  activeRoutineId: null,
  lastStatsExerciseId: null,
  lastStatsRange: '1M',
  restTimer: null,
  seedDismissed: false,
  lastBackupAt: null,
}

export class DexieSettingsRepository implements SettingsRepository {
  private readonly table: Table<SettingRow, SettingKey>

  constructor(table: Table<SettingRow, SettingKey>) {
    this.table = table
  }

  async get<K extends SettingKey>(key: K): Promise<Settings[K] | null> {
    const row = await this.table.get(key)
    return row === undefined ? null : (row.value as Settings[K])
  }

  async set<K extends SettingKey>(key: K, value: Settings[K]): Promise<void> {
    await this.table.put({ key, value, updatedAt: nowIso() })
  }

  async getAll(): Promise<Settings> {
    const result: Settings = { ...DEFAULT_SETTINGS }
    const rows = await this.table.toArray()
    for (const row of rows) {
      if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, row.key)) {
        Object.assign(result, { [row.key]: row.value as Settings[SettingKey] })
      }
    }
    return result
  }

  async remove(key: SettingKey): Promise<void> {
    await this.table.delete(key)
  }
}
