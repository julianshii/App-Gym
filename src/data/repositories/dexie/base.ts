import type { Table } from 'dexie'
import type { EntityBase } from '@/domain/types'
import type { Repository } from '../ports'

export function nowIso(): string {
  return new Date().toISOString()
}

export function stringKeys(keys: readonly { toString(): string }[]): string[] {
  return keys.map((key) => key.toString())
}

export class DexieRepository<T extends EntityBase> implements Repository<T> {
  protected readonly table: Table<T, string>

  constructor(table: Table<T, string>) {
    this.table = table
  }

  async get(id: string): Promise<T | null> {
    return (await this.table.get(id)) ?? null
  }

  async list(): Promise<T[]> {
    return this.table.toArray()
  }

  async save(entity: T): Promise<T> {
    await this.table.put(entity)
    return entity
  }

  async update(id: string, patch: Partial<T>): Promise<T | null> {
    const existing = await this.table.get(id)
    if (existing === undefined) return null

    const updated = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
    } as T
    await this.table.put(updated)
    return updated
  }

  async delete(id: string): Promise<void> {
    await this.table.delete(id)
  }
}
