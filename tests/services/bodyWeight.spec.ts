import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GymDatabase } from '@/data/db'
import { createRepositories, type Repositories } from '@/data'
import { generateId } from '@/domain/ids'
import {
  buildBodyWeightChartData,
  deleteBodyWeight,
  listBodyWeightLogs,
  upsertBodyWeight,
  validateBodyWeightInput,
} from '@/services/bodyWeight'
import { bodyWeightLog, CREATED_AT } from '../data/factories'

const TODAY = '2026-03-31'

describe('bodyWeight service', () => {
  let database: GymDatabase
  let repos: Repositories

  beforeEach(() => {
    database = new GymDatabase(`test-bw-${generateId()}`)
    repos = createRepositories(database)
  })

  afterEach(async () => {
    await database.delete()
  })

  describe('validateBodyWeightInput', () => {
    it('acepta bordes válidos 20 y 500 kg', () => {
      expect(validateBodyWeightInput({ date: TODAY, weightKg: 20, note: '  ok  ' }, TODAY)).toEqual({
        valid: true,
        error: null,
        normalized: { date: TODAY, weightKg: 20, note: 'ok' },
      })
      expect(validateBodyWeightInput({ date: TODAY, weightKg: 500 }, TODAY)).toEqual({
        valid: true,
        error: null,
        normalized: { date: TODAY, weightKg: 500 },
      })
    })

    it('rechaza valores fuera de rango, nulos o no finitos', () => {
      expect(validateBodyWeightInput({ date: TODAY, weightKg: null }, TODAY).valid).toBe(false)
      expect(validateBodyWeightInput({ date: TODAY, weightKg: 19.9 }, TODAY).valid).toBe(false)
      expect(validateBodyWeightInput({ date: TODAY, weightKg: 500.1 }, TODAY).valid).toBe(false)
      expect(validateBodyWeightInput({ date: TODAY, weightKg: Number.NaN }, TODAY).valid).toBe(false)
    })

    it('rechaza fechas inválidas o futuras respecto de today explícito', () => {
      expect(validateBodyWeightInput({ date: '2026-02-30', weightKg: 80 }, TODAY).valid).toBe(false)
      const future = validateBodyWeightInput({ date: '2026-04-01', weightKg: 80 }, TODAY)
      expect(future.valid).toBe(false)
      expect(future.error).toMatch(/futura/i)
    })

    it('rechaza notas mayores a 140 caracteres', () => {
      const longNote = 'a'.repeat(141)
      expect(validateBodyWeightInput({ date: TODAY, weightKg: 80, note: longNote }, TODAY).valid).toBe(false)
    })
  })

  describe('upsertBodyWeight y deleteBodyWeight', () => {
    it('inserta, actualiza preservando id/createdAt y limpia isSample', async () => {
      await repos.bodyWeightLogs.save(
        bodyWeightLog({
          id: 'bw-sample',
          date: '2026-03-10',
          weightKg: 80,
          note: 'Ejemplo',
          isSample: true,
          createdAt: CREATED_AT,
        }),
      )

      const preserved = await upsertBodyWeight(
        { date: '2026-03-10', weightKg: 80.5 },
        repos,
        TODAY,
      )
      expect(preserved.id).toBe('bw-sample')
      expect(preserved.createdAt).toBe(CREATED_AT)
      expect(preserved.weightKg).toBe(80.5)
      expect(preserved.note).toBe('Ejemplo')
      expect(preserved.isSample).toBe(false)

      const cleared = await upsertBodyWeight(
        { date: '2026-03-10', weightKg: 80.2, note: '' },
        repos,
        TODAY,
      )
      expect(cleared.id).toBe('bw-sample')
      expect(cleared.note).toBe('')
      expect(await listBodyWeightLogs(repos)).toHaveLength(1)
    })

    it('rechaza fecha futura y peso inválido sin persistir', async () => {
      await expect(upsertBodyWeight({ date: '2026-04-01', weightKg: 80 }, repos, TODAY)).rejects.toThrow(/futura/i)
      await expect(upsertBodyWeight({ date: TODAY, weightKg: 15 }, repos, TODAY)).rejects.toThrow(/20 y 500/)
      expect(await listBodyWeightLogs(repos)).toHaveLength(0)
    })

    it('borra un registro existente', async () => {
      const created = await upsertBodyWeight({ date: '2026-03-20', weightKg: 78.4, note: '' }, repos, TODAY)
      await deleteBodyWeight(created.id, repos)
      expect(await listBodyWeightLogs(repos)).toHaveLength(0)
    })
  })

  describe('buildBodyWeightChartData', () => {
    it('devuelve vacío sin registros o sin puntos en el rango', () => {
      expect(buildBodyWeightChartData([], '1M', TODAY)).toEqual({
        daily: [],
        movingAvg: [],
        stats: null,
      })

      const oldLogs = [bodyWeightLog({ id: 'old', date: '2025-01-10', weightKg: 85 })]
      expect(buildBodyWeightChartData(oldLogs, '1M', TODAY)).toEqual({
        daily: [],
        movingAvg: [],
        stats: null,
      })
    })

    it('maneja 1 solo punto sin variación ni porcentaje', () => {
      const logs = [bodyWeightLog({ id: 'one', date: '2026-03-25', weightKg: 80.2 })]
      const data = buildBodyWeightChartData(logs, '1M', TODAY)

      expect(data.daily).toEqual([{ date: '2026-03-25', value: 80.2 }])
      expect(data.movingAvg).toEqual([{ date: '2026-03-25', value: 80.2 }])
      expect(data.stats).toEqual({
        count: 1,
        min: 80.2,
        max: 80.2,
        delta: null,
        deltaPct: null,
      })
    })

    it('calcula media móvil de 7 días calendario con huecos y usando registros previos al corte del rango', () => {
      const logs = [
        // 2026-02-26 está fuera de 1M (corte para 2026-03-31 = 2026-02-28),
        // pero entra en la ventana de 7 días de 2026-03-01 ([2026-02-23, 2026-03-01]).
        bodyWeightLog({ id: 'l1', date: '2026-02-26', weightKg: 80 }),
        bodyWeightLog({ id: 'l2', date: '2026-03-01', weightKg: 82 }),
        // Hueco de 8 días: 2026-03-09 no incluye 2026-03-01 ni 2026-02-26
        bodyWeightLog({ id: 'l3', date: '2026-03-09', weightKg: 78 }),
        bodyWeightLog({ id: 'l4', date: '2026-03-11', weightKg: 80 }),
      ]

      const data1M = buildBodyWeightChartData(logs, '1M', TODAY)
      expect(data1M.daily.map((p) => p.date)).toEqual(['2026-03-01', '2026-03-09', '2026-03-11'])
      expect(data1M.movingAvg.map((p) => p.value)).toEqual([81, 78, 79])
      expect(data1M.stats).toMatchObject({
        count: 3,
        min: 78,
        max: 82,
        delta: -2,
      })
      expect(data1M.stats?.deltaPct).toBeCloseTo((-2 / 82) * 100, 5)

      const dataAll = buildBodyWeightChartData(logs, 'all', TODAY)
      expect(dataAll.daily).toHaveLength(4)
    })

    it('filtra correctamente rangos 3M, 6M, 1A y excluye fechas futuras', () => {
      const logs = [
        bodyWeightLog({ id: 'y24', date: '2024-12-01', weightKg: 90 }),
        bodyWeightLog({ id: 'm10', date: '2025-05-01', weightKg: 86 }),
        bodyWeightLog({ id: 'm4', date: '2025-11-15', weightKg: 83 }),
        bodyWeightLog({ id: 'm2', date: '2026-02-01', weightKg: 81 }),
        bodyWeightLog({ id: 'fut', date: '2026-04-02', weightKg: 79 }),
      ]

      expect(buildBodyWeightChartData(logs, '3M', TODAY).daily.map((p) => p.date)).toEqual(['2026-02-01'])
      expect(buildBodyWeightChartData(logs, '6M', TODAY).daily.map((p) => p.date)).toEqual([
        '2025-11-15',
        '2026-02-01',
      ])
      expect(buildBodyWeightChartData(logs, '1A', TODAY).daily.map((p) => p.date)).toEqual([
        '2025-05-01',
        '2025-11-15',
        '2026-02-01',
      ])
      expect(buildBodyWeightChartData(logs, 'all', TODAY).daily.map((p) => p.date)).toEqual([
        '2024-12-01',
        '2025-05-01',
        '2025-11-15',
        '2026-02-01',
      ])
    })
  })
})
