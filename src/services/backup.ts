import { z } from 'zod'
import {
  BACKUP_TABLE_NAMES,
  repositories as defaultRepositories,
  type BackupTables,
  type Repositories,
  type TableName,
} from '@/data'
import { exerciseNameKey } from '@/data/repositories/dexie/exercises'
import { nearestBodyWeight } from '@/domain/bodyWeight'
import { localDateISO } from '@/domain/dates'
import { SET_TYPE_LABELS } from '@/domain/labels'
import type { IsoTimestamp, MuscleGroup, WorkoutSession } from '@/domain/types'
import { setVolume } from '@/domain/volume'
import { platform, type FileShareResult, type PlatformAdapter } from './platform'

export const APP_ID = 'gymtracker'
export const BACKUP_SCHEMA_VERSION = 1

const MUSCLE_GROUP_VALUES = [
  'pecho',
  'espalda',
  'hombros',
  'biceps',
  'triceps',
  'antebrasos',
  'core',
  'cuadriceps',
  'femorales',
  'gluteos',
  'pantorrillas',
  'trapecio',
  'lumbar',
  'otro',
] as const satisfies readonly MuscleGroup[]

const ENTITY_BASE = {
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}

const MuscleGroupSchema = z.enum(MUSCLE_GROUP_VALUES)
const EquipmentSchema = z.enum(['barra', 'mancuernas', 'polea', 'máquina', 'peso corporal'])
// schemaVersion se mantiene en 1: 'ladrillos' es agregado compatible (backups v1 previos no lo traen).
const LoadTypeSchema = z.enum(['total', 'por_mancuerna', 'peso_corporal_mas_lastre', 'ladrillos'])
const SetTypeSchema = z.enum(['warmup', 'working', 'drop'])
const SessionStatusSchema = z.enum(['in_progress', 'completed'])
const RangeKeySchema = z.enum(['1M', '3M', '6M', '1A', 'all'])

const ExerciseSchema = z.object({
  ...ENTITY_BASE,
  name: z.string().min(1),
  primaryMuscle: MuscleGroupSchema,
  secondaryMuscles: z.array(MuscleGroupSchema),
  equipment: EquipmentSchema,
  loadType: LoadTypeSchema,
  incrementKg: z.number().finite().nonnegative(),
  restSec: z.number().int().nonnegative(),
  notes: z.string(),
  archived: z.boolean(),
  isSample: z.boolean(),
})

const RoutineSchema = z.object({
  ...ENTITY_BASE,
  name: z.string().min(1),
  isSample: z.boolean(),
})

const RoutineDaySchema = z.object({
  ...ENTITY_BASE,
  routineId: z.uuid(),
  name: z.string().min(1),
  order: z.number().int().nonnegative(),
  isSample: z.boolean(),
})

const RoutineDayExerciseSchema = z.object({
  ...ENTITY_BASE,
  routineDayId: z.uuid(),
  exerciseId: z.uuid(),
  order: z.number().int().nonnegative(),
  warmupSets: z.number().int().nonnegative(),
  workingSets: z.number().int().nonnegative(),
  repRange: z.object({ min: z.number().int().nonnegative(), max: z.number().int().nonnegative() }),
  rirTarget: z
    .object({ min: z.number().int().nonnegative(), max: z.number().int().nonnegative() })
    .nullable(),
  restSec: z.number().int().nonnegative().nullable(),
  note: z.string(),
  isSample: z.boolean(),
})

const WorkoutSessionSchema = z.object({
  ...ENTITY_BASE,
  date: z.iso.date(),
  status: SessionStatusSchema,
  dayId: z.uuid().nullable(),
  dayNameSnapshot: z.string(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  notes: z.string(),
  bodyWeightKg: z.number().finite().positive().nullable(),
  isSample: z.boolean(),
})

const SessionExerciseSchema = z.object({
  ...ENTITY_BASE,
  sessionId: z.uuid(),
  exerciseId: z.uuid(),
  order: z.number().int().nonnegative(),
  nameSnapshot: z.string(),
  loadTypeSnapshot: LoadTypeSchema,
  incrementSnapshot: z.number().finite().nonnegative(),
  restSecSnapshot: z.number().int().nonnegative(),
  note: z.string(),
  isSample: z.boolean(),
})

const SetLogSchema = z.object({
  ...ENTITY_BASE,
  sessionExerciseId: z.uuid(),
  setType: SetTypeSchema,
  setNumber: z.number().int().positive(),
  weight: z.number().finite().nullable(),
  reps: z.number().int().nonnegative().nullable(),
  rir: z.number().int().nonnegative().nullable(),
  completed: z.boolean(),
  completedAt: z.iso.datetime().nullable(),
  isSample: z.boolean(),
})

const BodyWeightLogSchema = z.object({
  ...ENTITY_BASE,
  date: z.iso.date(),
  weightKg: z.number().finite().positive(),
  note: z.string(),
  isSample: z.boolean(),
})

const SettingRowSchema = z.discriminatedUnion('key', [
  z.object({
    key: z.literal('activeRoutineId'),
    value: z.uuid().nullable(),
    updatedAt: z.iso.datetime(),
  }),
  z.object({
    key: z.literal('lastStatsExerciseId'),
    value: z.uuid().nullable(),
    updatedAt: z.iso.datetime(),
  }),
  z.object({ key: z.literal('lastStatsRange'), value: RangeKeySchema, updatedAt: z.iso.datetime() }),
  z.object({ key: z.literal('seedDismissed'), value: z.boolean(), updatedAt: z.iso.datetime() }),
  z.object({
    key: z.literal('lastBackupAt'),
    value: z.iso.datetime().nullable(),
    updatedAt: z.iso.datetime(),
  }),
])

export const BackupFileSchema = z.object({
  app: z.literal(APP_ID, {
    error: `El archivo no es un backup de GymTracker (app debe ser '${APP_ID}').`,
  }),
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION, {
    error: `Versión de backup no soportada. Esta app admite únicamente schemaVersion ${BACKUP_SCHEMA_VERSION}.`,
  }),
  exportedAt: z.iso.datetime(),
  tables: z.object({
    exercises: z.array(ExerciseSchema),
    routines: z.array(RoutineSchema),
    routineDays: z.array(RoutineDaySchema),
    routineDayExercises: z.array(RoutineDayExerciseSchema),
    workoutSessions: z.array(WorkoutSessionSchema),
    sessionExercises: z.array(SessionExerciseSchema),
    setLogs: z.array(SetLogSchema),
    bodyWeightLogs: z.array(BodyWeightLogSchema),
    settings: z.array(SettingRowSchema),
  }),
})

export interface BackupFile {
  app: typeof APP_ID
  schemaVersion: typeof BACKUP_SCHEMA_VERSION
  exportedAt: IsoTimestamp
  tables: BackupTables
}

export interface BackupIssue {
  table: TableName | null
  row: number | null
  field: string | null
  message: string
}

export type BackupValidationResult =
  | { ok: true; data: BackupFile }
  | { ok: false; issues: BackupIssue[] }

export type BackupCounts = Record<TableName, number>

export interface ExportBackupOptions {
  now?: Date
  repos?: Repositories
  saveFile?: PlatformAdapter['saveOrShareFile']
}

export interface ExportBackupResult {
  result: FileShareResult
  exportedAt: IsoTimestamp
  counts: BackupCounts
}

interface ZodIssueLike {
  readonly path: readonly PropertyKey[]
  readonly message: string
}

function isTableName(value: unknown): value is TableName {
  return typeof value === 'string' && (BACKUP_TABLE_NAMES as readonly string[]).includes(value)
}

function zodIssuesToBackupIssues(issues: readonly ZodIssueLike[]): BackupIssue[] {
  return issues.map((issue) => {
    const path = issue.path
    const table = path[0] === 'tables' && isTableName(path[1]) ? path[1] : null
    const row = table !== null && typeof path[2] === 'number' ? path[2] : null
    const field = (table !== null ? path.slice(3) : path).map(String).join('.') || null
    return { table, row, field, message: issue.message }
  })
}

function checkUnique<T>(
  rows: readonly T[],
  table: TableName,
  keyOf: (row: T) => string,
  field: string,
  label: string,
  issues: BackupIssue[],
): void {
  const seen = new Map<string, number>()
  rows.forEach((row, index) => {
    const key = keyOf(row)
    const previous = seen.get(key)
    if (previous !== undefined) {
      issues.push({
        table,
        row: index,
        field,
        message: `${label} duplicado (${key}); primera aparición en la fila ${previous + 1}.`,
      })
    } else {
      seen.set(key, index)
    }
  })
}

function checkReferences<T>(
  rows: readonly T[],
  table: TableName,
  field: string,
  refIds: ReadonlySet<string>,
  getRef: (row: T) => string | null,
  issues: BackupIssue[],
): void {
  rows.forEach((row, index) => {
    const ref = getRef(row)
    if (ref !== null && !refIds.has(ref)) {
      issues.push({
        table,
        row: index,
        field,
        message: `Referencia inexistente (${field}: ${ref}).`,
      })
    }
  })
}

export function validateBackupIntegrity(data: BackupFile): BackupIssue[] {
  const { tables } = data
  const issues: BackupIssue[] = []

  checkUnique(tables.settings, 'settings', (row) => row.key, 'key', 'Clave de settings', issues)
  for (const table of BACKUP_TABLE_NAMES) {
    if (table === 'settings') continue
    const rows: readonly { id: string }[] = tables[table]
    checkUnique(rows, table, (row) => row.id, 'id', 'ID', issues)
  }

  const activeNameKeys = new Map<string, number>()
  tables.exercises.forEach((exercise, index) => {
    const nameKey = exerciseNameKey(exercise.name, exercise.archived)
    if (nameKey === null) return
    const previous = activeNameKeys.get(nameKey)
    if (previous !== undefined) {
      issues.push({
        table: 'exercises',
        row: index,
        field: 'nameKey',
        message: `Nombre de ejercicio activo duplicado (${nameKey}); primera aparición en la fila ${previous + 1}.`,
      })
    } else {
      activeNameKeys.set(nameKey, index)
    }
  })

  checkUnique(
    tables.bodyWeightLogs,
    'bodyWeightLogs',
    (log) => log.date,
    'date',
    'Fecha de peso corporal',
    issues,
  )

  if (tables.workoutSessions.filter((session) => session.status === 'in_progress').length > 1) {
    issues.push({
      table: 'workoutSessions',
      row: null,
      field: 'status',
      message: 'No puede haber más de una sesión en curso (in_progress).',
    })
  }

  const exerciseIds = new Set(tables.exercises.map((exercise) => exercise.id))
  const routineIds = new Set(tables.routines.map((routine) => routine.id))
  const routineDayIds = new Set(tables.routineDays.map((day) => day.id))
  const sessionIds = new Set(tables.workoutSessions.map((session) => session.id))
  const sessionExerciseIds = new Set(tables.sessionExercises.map((item) => item.id))

  checkReferences(tables.routineDays, 'routineDays', 'routineId', routineIds, (row) => row.routineId, issues)
  checkReferences(
    tables.routineDayExercises,
    'routineDayExercises',
    'routineDayId',
    routineDayIds,
    (row) => row.routineDayId,
    issues,
  )
  checkReferences(
    tables.routineDayExercises,
    'routineDayExercises',
    'exerciseId',
    exerciseIds,
    (row) => row.exerciseId,
    issues,
  )
  checkReferences(
    tables.sessionExercises,
    'sessionExercises',
    'sessionId',
    sessionIds,
    (row) => row.sessionId,
    issues,
  )
  checkReferences(
    tables.sessionExercises,
    'sessionExercises',
    'exerciseId',
    exerciseIds,
    (row) => row.exerciseId,
    issues,
  )
  checkReferences(
    tables.setLogs,
    'setLogs',
    'sessionExerciseId',
    sessionExerciseIds,
    (row) => row.sessionExerciseId,
    issues,
  )
  return issues
}

export function sanitizeBackupPreferences(data: BackupFile): BackupFile {
  const routineIds = new Set(data.tables.routines.map((routine) => routine.id))
  const exerciseIds = new Set(data.tables.exercises.map((exercise) => exercise.id))
  return {
    ...data,
    tables: {
      ...data.tables,
      settings: data.tables.settings.map((row) => {
        if (row.key === 'activeRoutineId' && row.value !== null && !routineIds.has(row.value)) {
          return { ...row, value: null }
        }
        if (row.key === 'lastStatsExerciseId' && row.value !== null && !exerciseIds.has(row.value)) {
          return { ...row, value: null }
        }
        return row
      }),
    },
  }
}

export function parseBackupJson(text: string): BackupValidationResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    return {
      ok: false,
      issues: [{ table: null, row: null, field: null, message: 'El archivo no contiene JSON válido.' }],
    }
  }

  const result = BackupFileSchema.safeParse(parsed)
  if (!result.success) {
    return { ok: false, issues: zodIssuesToBackupIssues(result.error.issues) }
  }

  const issues = validateBackupIntegrity(result.data)
  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, data: sanitizeBackupPreferences(result.data) }
}

export function countTables(tables: BackupTables): BackupCounts {
  return {
    exercises: tables.exercises.length,
    routines: tables.routines.length,
    routineDays: tables.routineDays.length,
    routineDayExercises: tables.routineDayExercises.length,
    workoutSessions: tables.workoutSessions.length,
    sessionExercises: tables.sessionExercises.length,
    setLogs: tables.setLogs.length,
    bodyWeightLogs: tables.bodyWeightLogs.length,
    settings: tables.settings.length,
  }
}

export async function getBackupCounts(repos: Repositories = defaultRepositories): Promise<BackupCounts> {
  return countTables(await repos.maintenance.snapshotTables())
}

export async function exportBackup(options: ExportBackupOptions = {}): Promise<ExportBackupResult> {
  const now = options.now ?? new Date()
  const repos = options.repos ?? defaultRepositories
  const saveFile = options.saveFile ?? ((file: File) => platform.saveOrShareFile(file))
  const tables = await repos.maintenance.snapshotTables()
  const exportedAt = now.toISOString()
  const content: BackupFile = {
    app: APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    tables,
  }
  const file = new File([JSON.stringify(content)], `gymtracker-backup-${localDateISO(now)}.json`, {
    type: 'application/json',
  })
  const result = await saveFile(file)
  if (result !== 'cancelled') await repos.settings.set('lastBackupAt', exportedAt)
  return { result, exportedAt, counts: countTables(tables) }
}

export async function importBackup(
  data: BackupFile,
  repos: Repositories = defaultRepositories,
): Promise<void> {
  await repos.maintenance.restoreTables(sanitizeBackupPreferences(data).tables)
}

const CSV_HEADER = [
  'fecha',
  'sesión',
  'ejercicio',
  'tipo_carga',
  'tipo de serie',
  'número',
  'peso',
  'reps',
  'RIR',
  'completada',
  'tonelaje',
]

function csvNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100
  const normalized = Object.is(rounded, -0) ? 0 : rounded
  return String(normalized).replace('.', ',')
}

function csvField(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

function byDateAsc(a: WorkoutSession, b: WorkoutSession): number {
  return (
    (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
    (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  )
}

export async function buildSessionsCsv(options: { repos?: Repositories } = {}): Promise<string> {
  const repos = options.repos ?? defaultRepositories
  const [sessions, weightLogs] = await Promise.all([
    repos.workoutSessions.list(),
    repos.bodyWeightLogs.listDescending(),
  ])
  const completed = sessions.filter((session) => session.status === 'completed').sort(byDateAsc)
  const rows: string[] = [CSV_HEADER.map(csvField).join(';')]

  for (const session of completed) {
    const bwKg = nearestBodyWeight(weightLogs, session.date)?.log.weightKg ?? null
    const exercises = await repos.sessionExercises.listBySession(session.id)
    for (const exercise of exercises) {
      const sets = await repos.setLogs.listBySessionExercise(exercise.id)
      for (const set of sets) {
        const volume = setVolume(set, exercise.loadTypeSnapshot, bwKg)
        rows.push(
          [
            session.date,
            session.dayNameSnapshot,
            exercise.nameSnapshot,
            exercise.loadTypeSnapshot,
            SET_TYPE_LABELS[set.setType],
            String(set.setNumber),
            set.weight === null ? '' : csvNumber(set.weight),
            set.reps === null ? '' : String(set.reps),
            set.rir === null ? '' : String(set.rir),
            set.completed ? 'Sí' : 'No',
            volume === null ? '' : csvNumber(volume),
          ]
            .map(csvField)
            .join(';'),
        )
      }
    }
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`
}

export interface ExportSessionsCsvOptions extends ExportBackupOptions {
  csvBuilder?: () => Promise<string>
}

export async function exportSessionsCsv(
  options: ExportSessionsCsvOptions = {},
): Promise<{ result: FileShareResult; fileName: string }> {
  const now = options.now ?? new Date()
  const saveFile = options.saveFile ?? ((file: File) => platform.saveOrShareFile(file))
  const content = await (options.csvBuilder ?? (() => buildSessionsCsv({ repos: options.repos })))()
  const fileName = `gymtracker-series-${localDateISO(now)}.csv`
  const file = new File([content], fileName, { type: 'text/csv;charset=utf-8' })
  const result = await saveFile(file)
  return { result, fileName }
}
