import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRepositories, repositories, BACKUP_TABLE_NAMES, type BackupTables } from '@/data'
import { GymDatabase, db } from '@/data/db'
import { generateId } from '@/domain/ids'
import {
  buildSessionsCsv,
  exportBackup,
  exportSessionsCsv,
  importBackup,
  parseBackupJson,
  type BackupFile,
} from '@/services/backup'
import {
  bodyWeightLog,
  exercise,
  routine,
  routineDay,
  routineDayExercise,
  sessionExercise,
  setLog,
  workoutSession,
} from '../data/factories'

async function clearDatabase(database: GymDatabase = db): Promise<void> {
  await Promise.all([
    database.exercises.clear(),
    database.routines.clear(),
    database.routineDays.clear(),
    database.routineDayExercises.clear(),
    database.workoutSessions.clear(),
    database.sessionExercises.clear(),
    database.setLogs.clear(),
    database.bodyWeightLogs.clear(),
    database.settings.clear(),
  ])
}

async function seedFullDataset(database: GymDatabase = db): Promise<void> {
  const repos = createRepositories(database)
  const [exerciseId, archivedId, routineId, dayId, rdeId, sessionId, seId, setId, bwId] = [
    generateId(),
    generateId(),
    generateId(),
    generateId(),
    generateId(),
    generateId(),
    generateId(),
    generateId(),
    generateId(),
  ]
  await repos.exercises.save(exercise({ id: exerciseId, name: 'Press banca' }))
  await repos.exercises.save(
    exercise({ id: archivedId, name: 'Ejercicio viejo', archived: true }),
  )
  await repos.routines.save(routine({ id: routineId, name: 'Pecho' }))
  await repos.routineDays.save(routineDay({ id: dayId, routineId, name: 'Pecho A' }))
  await repos.routineDayExercises.save(
    routineDayExercise({ id: rdeId, routineDayId: dayId, exerciseId }),
  )
  await repos.workoutSessions.save(
    workoutSession({
      id: sessionId,
      date: '2026-03-10',
      dayId,
      dayNameSnapshot: 'Pecho A',
      notes: 'Buen entrenamiento',
      startedAt: '2026-03-10T10:00:00.000Z',
      endedAt: '2026-03-10T11:00:00.000Z',
    }),
  )
  await repos.sessionExercises.save(
    sessionExercise({
      id: seId,
      sessionId,
      exerciseId,
      nameSnapshot: 'Press banca',
    }),
  )
  await repos.setLogs.save(
    setLog({ id: setId, sessionExerciseId: seId, weight: 82.5, reps: 5, rir: 2 }),
  )
  await repos.bodyWeightLogs.save(
    bodyWeightLog({ id: bwId, date: '2026-03-10', weightKg: 80, note: 'En ayunas' }),
  )
  await repos.settings.set('activeRoutineId', routineId)
  await repos.settings.set('lastStatsExerciseId', exerciseId)
  await repos.settings.set('lastStatsRange', '3M')
  await repos.settings.set('seedDismissed', false)
  await repos.settings.set('lastBackupAt', '2026-03-01T08:00:00.000Z')
  await repos.settings.set('restTimer', {
    startedAt: '2026-03-10T10:01:00.000Z',
    endsAt: '2026-03-10T10:02:30.000Z',
    durationSec: 90,
    sessionExerciseId: seId,
  })
}

function emptyBackup(): BackupFile {
  return {
    app: 'gymtracker',
    schemaVersion: 1,
    exportedAt: '2026-04-01T12:00:00.000Z',
    tables: {
      exercises: [],
      routines: [],
      routineDays: [],
      routineDayExercises: [],
      workoutSessions: [],
      sessionExercises: [],
      setLogs: [],
      bodyWeightLogs: [],
      settings: [],
    },
  }
}

describe('backup service', () => {
  beforeEach(async () => {
    await clearDatabase()
  })

  it('round-trips all tables exactly, excludes restTimer, and accepts orphaned dayId from deleted routines', async () => {
    await seedFullDataset()
    const before: BackupTables = await repositories.maintenance.snapshotTables()
    let captured = ''
    const now = new Date('2026-04-01T12:00:00.000Z')

    const exported = await exportBackup({
      now,
      saveFile: async (file) => {
        captured = await file.text()
        return 'downloaded'
      },
    })
    expect(exported.result).toBe('downloaded')
    expect(exported.exportedAt).toBe('2026-04-01T12:00:00.000Z')
    expect(await repositories.settings.get('lastBackupAt')).toBe('2026-04-01T12:00:00.000Z')

    const parsed = parseBackupJson(captured)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data.app).toBe('gymtracker')
    expect(parsed.data.schemaVersion).toBe(1)
    expect(parsed.data.tables.settings.map((row) => row.key)).not.toContain('restTimer')
    expect(parsed.data.tables).toEqual(before)

    const targetDatabase = new GymDatabase(`gymtracker-backup-roundtrip-${generateId()}`)
    const target = createRepositories(targetDatabase)
    await importBackup(parsed.data, target)
    expect(await target.maintenance.snapshotTables()).toEqual(before)

    const exportedAgain = await exportBackup({
      now,
      repos: target,
      saveFile: async (file) => {
        captured = await file.text()
        return 'shared'
      },
    })
    expect(exportedAgain.result).toBe('shared')
    const parsedAgain = parseBackupJson(captured)
    expect(parsedAgain.ok).toBe(true)
    if (parsedAgain.ok) expect(parsedAgain.data.tables).toEqual(before)

    const withOrphanDayId = structuredClone(parsed.data)
    withOrphanDayId.tables.workoutSessions[0]!.dayId = generateId()
    expect(parseBackupJson(JSON.stringify(withOrphanDayId)).ok).toBe(true)

    await targetDatabase.delete()
  })

  it('does not update lastBackupAt when the user cancels sharing', async () => {
    await seedFullDataset()
    await exportBackup({
      now: new Date('2026-04-02T12:00:00.000Z'),
      saveFile: async () => 'cancelled',
    })
    expect(await repositories.settings.get('lastBackupAt')).toBe('2026-03-01T08:00:00.000Z')
  })

  it('rejects unsupported versions, corrupt JSON, invalid fields, duplicate keys, and orphans with table/row', async () => {
    expect(parseBackupJson('{ no json')).toMatchObject({
      ok: false,
      issues: [{ message: 'El archivo no contiene JSON válido.' }],
    })

    const unsupportedVersion = { ...emptyBackup(), schemaVersion: 99 }
    const versionResult = parseBackupJson(JSON.stringify(unsupportedVersion))
    expect(versionResult.ok).toBe(false)
    if (!versionResult.ok) {
      expect(versionResult.issues[0]?.message).toMatch(/Versión de backup no soportada/)
      expect(versionResult.issues[0]?.field).toBe('schemaVersion')
    }

    const badApp = { ...emptyBackup(), app: 'otra-app' }
    expect(parseBackupJson(JSON.stringify(badApp)).ok).toBe(false)

    const base = emptyBackup()
    const exerciseId = generateId()
    const sessionId = generateId()
    const sessionExerciseId = generateId()
    base.tables.exercises.push(exercise({ id: exerciseId, name: 'Press banca' }))
    base.tables.workoutSessions.push(workoutSession({ id: sessionId, date: '2026-02-30' }))
    base.tables.sessionExercises.push(
      sessionExercise({ id: sessionExerciseId, sessionId, exerciseId }),
    )
    const invalidDate = parseBackupJson(JSON.stringify(base))
    expect(invalidDate.ok).toBe(false)
    if (!invalidDate.ok) {
      expect(
        invalidDate.issues.some(
          (issue) =>
            issue.table === 'workoutSessions' && issue.row === 0 && issue.field === 'date',
        ),
      ).toBe(true)
    }

    base.tables.workoutSessions[0]!.date = '2026-03-10'
    base.tables.setLogs.push(setLog({ id: generateId(), sessionExerciseId: generateId() }))
    const invalidRef = parseBackupJson(JSON.stringify(base))
    expect(invalidRef.ok).toBe(false)
    if (!invalidRef.ok) {
      expect(
        invalidRef.issues.some(
          (issue) =>
            issue.table === 'setLogs' && issue.row === 0 && issue.field === 'sessionExerciseId',
        ),
      ).toBe(true)
    }

    const duplicate = emptyBackup()
    const id = generateId()
    duplicate.tables.exercises.push(exercise({ id, name: 'Sentadilla' }))
    duplicate.tables.exercises.push(exercise({ id: generateId(), name: '  sentadilla  ' }))
    duplicate.tables.bodyWeightLogs.push(bodyWeightLog({ id: generateId(), date: '2026-03-10' }))
    duplicate.tables.bodyWeightLogs.push(bodyWeightLog({ id: generateId(), date: '2026-03-10' }))
    duplicate.tables.settings.push(
      { key: 'seedDismissed', value: false, updatedAt: '2026-03-10T00:00:00.000Z' },
      { key: 'seedDismissed', value: true, updatedAt: '2026-03-10T00:00:00.000Z' },
    )
    const duplicateResult = parseBackupJson(JSON.stringify(duplicate))
    expect(duplicateResult.ok).toBe(false)
    if (!duplicateResult.ok) {
      expect(duplicateResult.issues.some((issue) => issue.table === 'exercises' && issue.field === 'nameKey')).toBe(true)
      expect(duplicateResult.issues.some((issue) => issue.table === 'bodyWeightLogs' && issue.field === 'date')).toBe(true)
      expect(duplicateResult.issues.some((issue) => issue.table === 'settings' && issue.field === 'key')).toBe(true)
    }

    const withRestTimer = {
      ...emptyBackup(),
      tables: {
        ...emptyBackup().tables,
        settings: [
          {
            key: 'restTimer',
            value: {
              startedAt: '2026-03-10T10:00:00.000Z',
              endsAt: '2026-03-10T10:01:30.000Z',
              durationSec: 90,
              sessionExerciseId: generateId(),
            },
            updatedAt: '2026-03-10T10:00:00.000Z',
          },
        ],
      },
    }
    expect(parseBackupJson(JSON.stringify(withRestTimer)).ok).toBe(false)

    const targetDatabase = new GymDatabase(`gymtracker-backup-invalid-${generateId()}`)
    const target = createRepositories(targetDatabase)
    await seedFullDataset(targetDatabase)
    const before = await target.maintenance.snapshotTables()
    const invalidData = parseBackupJson(JSON.stringify({ ...emptyBackup(), schemaVersion: 2 }))
    expect(invalidData.ok).toBe(false)
    expect(await target.maintenance.snapshotTables()).toEqual(before)
    await targetDatabase.delete()
  })

  it('sanitizes orphaned activeRoutineId and lastStatsExerciseId preferences instead of rejecting the backup', async () => {
    const data = emptyBackup()
    data.tables.settings.push(
      { key: 'activeRoutineId', value: generateId(), updatedAt: '2026-03-10T00:00:00.000Z' },
      { key: 'lastStatsExerciseId', value: generateId(), updatedAt: '2026-03-10T00:00:00.000Z' },
      { key: 'seedDismissed', value: true, updatedAt: '2026-03-10T00:00:00.000Z' },
    )

    const parsed = parseBackupJson(JSON.stringify(data))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data.tables.settings.find((row) => row.key === 'activeRoutineId')?.value).toBeNull()
    expect(parsed.data.tables.settings.find((row) => row.key === 'lastStatsExerciseId')?.value).toBeNull()

    const targetDatabase = new GymDatabase(`gymtracker-backup-prefs-${generateId()}`)
    const target = createRepositories(targetDatabase)
    await importBackup(data, target)
    expect(await target.settings.get('activeRoutineId')).toBeNull()
    expect(await target.settings.get('lastStatsExerciseId')).toBeNull()
    expect(await target.settings.get('seedDismissed')).toBe(true)
    await targetDatabase.delete()
  })

  it('rolls back every table when a failure occurs mid-transaction', async () => {
    const targetDatabase = new GymDatabase(`gymtracker-backup-rollback-${generateId()}`)
    const target = createRepositories(targetDatabase)
    await seedFullDataset(targetDatabase)
    const before = await target.maintenance.snapshotTables()

    const valid = parseBackupJson(JSON.stringify(emptyBackup()))
    expect(valid.ok).toBe(true)
    if (!valid.ok) return

    vi.spyOn(targetDatabase.setLogs, 'bulkPut').mockRejectedValueOnce(new Error('fallo a mitad'))
    await expect(importBackup(valid.data, target)).rejects.toThrow('fallo a mitad')
    expect(await target.maintenance.snapshotTables()).toEqual(before)

    expect(BACKUP_TABLE_NAMES).toHaveLength(9)
    await targetDatabase.delete()
  })


  it('acepta backup v1 con loadType ladrillos y mantiene schemaVersion 1', () => {
    const backup = emptyBackup()
    backup.tables.exercises.push({
      id: '11111111-1111-4111-8111-111111111111',
      createdAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-03-01T00:00:00.000Z',
      name: 'Mancuerna en bloque',
      primaryMuscle: 'hombros',
      secondaryMuscles: [],
      equipment: 'mancuernas',
      loadType: 'ladrillos',
      incrementKg: 1,
      restSec: 90,
      notes: '',
      archived: false,
      isSample: false,
    })
    const result = parseBackupJson(JSON.stringify(backup))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.schemaVersion).toBe(1)
      expect(result.data.tables.exercises[0]?.loadType).toBe('ladrillos')
    }
  })

  it('CSV incluye tipo_carga y no pone tonelaje kg para ladrillos', async () => {
    await repositories.exercises.save(exercise({ id: 'e1', name: 'Bloque', loadType: 'ladrillos', incrementKg: 1 }))
    await repositories.workoutSessions.save(workoutSession({ id: 's1', date: '2026-03-10', dayNameSnapshot: 'Push', status: 'completed' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se1', sessionId: 's1', exerciseId: 'e1', nameSnapshot: 'Bloque', loadTypeSnapshot: 'ladrillos', incrementSnapshot: 1 }))
    await repositories.setLogs.save(setLog({ id: 'l1', sessionExerciseId: 'se1', weight: 8, reps: 10, rir: 2, completed: true, setType: 'working', setNumber: 1 }))
    const csv = await buildSessionsCsv({ repos: repositories })
    expect(csv.startsWith('\uFEFFfecha;sesión;ejercicio;tipo_carga;')).toBe(true)
    expect(csv).toContain(';ladrillos;')
    const line = csv.trim().split('\r\n').at(-1) ?? ''
    expect(line.endsWith(';')).toBe(true)
  })
  it('exports CSV with BOM, CRLF, semicolons, comma decimals, RFC 4180 escaping and tonelaje', async () => {
    await repositories.exercises.save(
      exercise({ id: generateId(), name: 'Press "inclinado"; mancuernas' }),
    )
    const bwId = generateId()
    await repositories.bodyWeightLogs.save(
      bodyWeightLog({ id: bwId, date: '2026-03-10', weightKg: 80 }),
    )
    const sessionId = generateId()
    const seId = generateId()
    await repositories.workoutSessions.save(
      workoutSession({
        id: sessionId,
        date: '2026-03-10',
        dayNameSnapshot: 'Pecho;\n"día" A',
        startedAt: '2026-03-10T10:00:00.000Z',
        endedAt: '2026-03-10T11:00:00.000Z',
      }),
    )
    await repositories.sessionExercises.save(
      sessionExercise({
        id: seId,
        sessionId,
        exerciseId: (await repositories.exercises.list())[0]!.id,
        nameSnapshot: 'Press "inclinado"; mancuernas',
        loadTypeSnapshot: 'por_mancuerna',
      }),
    )
    await repositories.setLogs.saveMany([
      setLog({
        id: generateId(),
        sessionExerciseId: seId,
        setType: 'working',
        setNumber: 1,
        weight: 1250.5,
        reps: 3,
        rir: 1,
      }),
      setLog({
        id: generateId(),
        sessionExerciseId: seId,
        setType: 'warmup',
        setNumber: 1,
        weight: 10,
        reps: 10,
        rir: 3,
      }),
    ])

    const csv = await buildSessionsCsv()
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('\r\n')
    expect(csv.slice(1).split('\r\n')[0]).toBe(
      'fecha;sesión;ejercicio;tipo_carga;tipo de serie;número;peso;reps;RIR;completada;tonelaje',
    )
    expect(csv).toContain('"Pecho;\n""día"" A"')
    expect(csv).toContain('"Press ""inclinado""; mancuernas"')
    expect(csv).toContain('1250,5;3;1;Sí;7503')
    expect(csv).toContain('Efectiva')
    expect(csv).toContain('10;10;3;Sí;')

    let fileName = ''
    const result = await exportSessionsCsv({
      now: new Date('2026-04-01T12:00:00.000Z'),
      saveFile: async (file) => {
        fileName = file.name
        return 'downloaded'
      },
    })
    expect(result.result).toBe('downloaded')
    expect(fileName).toBe('gymtracker-series-2026-04-01.csv')
  })
})
