import { repositories as defaultRepositories, type Repositories } from '@/data'
import { isDuplicateExerciseNameError } from '@/data/errors'
import { generateId } from '@/domain/ids'
import { parseDecimal } from '@/domain/numbers'
import type { Equipment, Exercise, LoadType, MuscleGroup } from '@/domain/types'

export interface ExerciseInput {
  name: string
  primaryMuscle: MuscleGroup
  secondaryMuscles: MuscleGroup[]
  equipment: Equipment
  loadType: LoadType
  incrementKg: string
  restSec: string
  notes: string
}

export interface ExerciseFieldErrors {
  name?: string
  incrementKg?: string
  restSec?: string
  secondaryMuscles?: string
  general?: string
}

export class ExerciseValidationError extends Error {
  readonly fieldErrors: ExerciseFieldErrors

  constructor(fieldErrors: ExerciseFieldErrors) {
    super(fieldErrors.general ?? fieldErrors.name ?? 'Revisá los datos del ejercicio')
    this.name = 'ExerciseValidationError'
    this.fieldErrors = fieldErrors
  }
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

function parseIncrement(value: string, loadType: LoadType): number | null {
  if (loadType === 'ladrillos') {
    const trimmed = value.trim()
    if (!/^\d+$/.test(trimmed)) return null
    const parsed = Number(trimmed)
    if (!Number.isInteger(parsed) || parsed < 1) return null
    return parsed
  }
  const parsed = parseDecimal(value)
  if (parsed === null || !Number.isFinite(parsed) || parsed <= 0) return null
  return parsed
}

function parseRestSec(value: string): number | null {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed) || parsed < 0) return null
  return parsed
}

function uniqueSecondary(primary: MuscleGroup, secondary: MuscleGroup[]): MuscleGroup[] {
  const out: MuscleGroup[] = []
  for (const muscle of secondary) {
    if (muscle === primary) continue
    if (out.includes(muscle)) continue
    out.push(muscle)
  }
  return out
}

export function validateExerciseInput(input: ExerciseInput): {
  value: Omit<Exercise, 'id' | 'createdAt' | 'updatedAt' | 'archived' | 'isSample'>
  errors: ExerciseFieldErrors
} {
  const errors: ExerciseFieldErrors = {}
  const name = normalizeName(input.name)
  if (!name) errors.name = 'El nombre es obligatorio.'

  // incrementKg almacena el incremento de carga: kg (decimal) o ladrillos enteros cuando loadType === 'ladrillos' (sin migrar DB).
  const incrementKg = parseIncrement(input.incrementKg, input.loadType)
  if (incrementKg === null) {
    errors.incrementKg =
      input.loadType === 'ladrillos'
        ? 'Ingresá un incremento entero mayor a 0.'
        : 'Ingresá un incremento mayor a 0.'
  }

  const restSec = parseRestSec(input.restSec)
  if (restSec === null) errors.restSec = 'Ingresá un descanso en segundos (0 o más).'

  const secondaryMuscles = uniqueSecondary(input.primaryMuscle, input.secondaryMuscles)

  return {
    value: {
      name,
      primaryMuscle: input.primaryMuscle,
      secondaryMuscles,
      equipment: input.equipment,
      loadType: input.loadType,
      incrementKg: incrementKg ?? 0,
      restSec: restSec ?? 0,
      notes: input.notes.trim(),
    },
    errors,
  }
}

function assertNoErrors(errors: ExerciseFieldErrors): void {
  if (Object.keys(errors).length > 0) throw new ExerciseValidationError(errors)
}

function mapDuplicate(error: unknown): never {
  if (isDuplicateExerciseNameError(error)) {
    throw new ExerciseValidationError({ name: error.message })
  }
  throw error
}

export async function listExercises(options: { includeArchived?: boolean } = {}, repos: Repositories = defaultRepositories): Promise<Exercise[]> {
  const all = await repos.exercises.list()
  const filtered = options.includeArchived ? all : all.filter((e) => !e.archived)
  return filtered.sort((a, b) => {
    if (a.archived !== b.archived) return a.archived ? 1 : -1
    return a.name.localeCompare(b.name, 'es-AR', { sensitivity: 'base' }) || a.id.localeCompare(b.id)
  })
}

export async function getExercise(id: string, repos: Repositories = defaultRepositories): Promise<Exercise | null> {
  return repos.exercises.get(id)
}

export async function createExercise(input: ExerciseInput, repos: Repositories = defaultRepositories): Promise<Exercise> {
  const { value, errors } = validateExerciseInput(input)
  assertNoErrors(errors)
  const now = new Date().toISOString()
  const exercise: Exercise = {
    ...value,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
    archived: false,
    isSample: false,
  }
  try {
    return await repos.exercises.save(exercise)
  } catch (error) {
    mapDuplicate(error)
  }
}

export async function updateExercise(id: string, input: ExerciseInput, repos: Repositories = defaultRepositories): Promise<Exercise> {
  const existing = await repos.exercises.get(id)
  if (!existing) throw new Error('El ejercicio no existe.')
  if (existing.archived) throw new Error('No se puede editar un ejercicio archivado.')
  const { value, errors } = validateExerciseInput(input)
  assertNoErrors(errors)
  try {
    const updated = await repos.exercises.update(id, value)
    if (!updated) throw new Error('El ejercicio no existe.')
    return updated
  } catch (error) {
    mapDuplicate(error)
  }
}

export async function deleteExerciseWithOutcome(
  id: string,
  repos: Repositories = defaultRepositories,
): Promise<{ outcome: 'deleted' | 'archived' }> {
  const outcome = await repos.exercises.deleteOrArchive(id)
  return { outcome }
}
