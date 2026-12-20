import { repositories as defaultRepositories, type Repositories } from '@/data'
import { generateId } from '@/domain/ids'
import { parseRepRange, parseRirTarget } from '@/domain/stats'
import type { Exercise, RepRange, RirTarget, Routine, RoutineDay, RoutineDayExercise } from '@/domain/types'

export interface RoutineDayExerciseDraft {
  id: string
  exerciseId: string
  exerciseName: string
  order: number
  warmupSets: number
  workingSets: number
  repRangeText: string
  rirTargetText: string
  restSec: string
  note: string
  isSample: boolean
}

export interface RoutineDayDraft {
  id: string
  name: string
  order: number
  isSample: boolean
  exercises: RoutineDayExerciseDraft[]
}

export interface RoutineDraft {
  id: string | null
  name: string
  isSample: boolean
  days: RoutineDayDraft[]
}

export interface RoutineSummary {
  routine: Routine
  dayCount: number
  exerciseCount: number
}

export interface RoutineDayExerciseErrors {
  exerciseId?: string
  warmupSets?: string
  workingSets?: string
  repRange?: string
  rirTarget?: string
  restSec?: string
}

export interface RoutineDayErrors {
  name?: string
  exercises: Record<string, RoutineDayExerciseErrors>
}

export interface RoutineDraftErrors {
  name?: string
  days: Record<string, RoutineDayErrors>
  general?: string
}

export class RoutineValidationError extends Error {
  readonly fieldErrors: RoutineDraftErrors

  constructor(fieldErrors: RoutineDraftErrors) {
    super(fieldErrors.general ?? fieldErrors.name ?? 'Revisá los datos de la rutina')
    this.name = 'RoutineValidationError'
    this.fieldErrors = fieldErrors
  }
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

function nowIso(): string {
  return new Date().toISOString()
}

function sortByOrder<T extends { order: number; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

export function normalizeOrders<T extends { order: number }>(items: T[]): T[] {
  return items.map((item, index) => ({ ...item, order: index + 1 }))
}

function parseCount(value: number, field: string): { value?: number; error?: string } {
  if (!Number.isInteger(value) || value < 0) return { error: `${field} debe ser 0 o más.` }
  return { value }
}

function parseOptionalRestSec(value: string): { value?: number | null; error?: string } {
  const trimmed = value.trim()
  if (!trimmed) return { value: null }
  if (!/^\d+$/.test(trimmed)) return { error: 'Usá segundos enteros (0 o más), o dejalo vacío.' }
  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed) || parsed < 0) return { error: 'Usá segundos enteros (0 o más), o dejalo vacío.' }
  return { value: parsed }
}

function parseRequiredRepRange(value: string): { value?: RepRange; error?: string } {
  const parsed = parseRepRange(value)
  if (!parsed) return { error: 'Usá un rango válido, por ejemplo 8-10 o 8.' }
  return { value: parsed }
}

function parseOptionalRirTarget(value: string): { value?: RirTarget | null; error?: string } {
  const trimmed = value.trim()
  if (!trimmed) return { value: null }
  const parsed = parseRirTarget(trimmed)
  if (!parsed) return { error: 'Usá un RIR válido, por ejemplo 1-2 o 0.' }
  return { value: parsed }
}

export function routineDayExerciseToDraft(
  item: RoutineDayExercise,
  exerciseName: string,
): RoutineDayExerciseDraft {
  return {
    id: item.id,
    exerciseId: item.exerciseId,
    exerciseName,
    order: item.order,
    warmupSets: item.warmupSets,
    workingSets: item.workingSets,
    repRangeText: item.repRange.min === item.repRange.max ? String(item.repRange.min) : `${item.repRange.min}-${item.repRange.max}`,
    rirTargetText:
      item.rirTarget === null
        ? ''
        : item.rirTarget.min === item.rirTarget.max
          ? String(item.rirTarget.min)
          : `${item.rirTarget.min}-${item.rirTarget.max}`,
    restSec: item.restSec === null ? '' : String(item.restSec),
    note: item.note,
    isSample: item.isSample,
  }
}

export function createEmptyRoutineDayDraft(order: number, name?: string): RoutineDayDraft {
  return {
    id: generateId(),
    name: name ?? `Día ${order}`,
    order,
    isSample: false,
    exercises: [],
  }
}

export function createEmptyRoutineDraft(): RoutineDraft {
  return { id: null, name: '', isSample: false, days: [createEmptyRoutineDayDraft(1, 'Día 1')] }
}

export function createRoutineExerciseDraft(exercise: Exercise, order: number): RoutineDayExerciseDraft {
  return {
    id: generateId(),
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    order,
    warmupSets: 0,
    workingSets: 3,
    repRangeText: '8-10',
    rirTargetText: '1-2',
    restSec: '',
    note: '',
    isSample: false,
  }
}

export function validateRoutineDraft(draft: RoutineDraft): { errors: RoutineDraftErrors; valid: boolean } {
  const errors: RoutineDraftErrors = { days: {} }
  const name = normalizeName(draft.name)
  if (!name) errors.name = 'El nombre de la rutina es obligatorio.'
  if (draft.days.length === 0) errors.general = 'Agregá al menos un día a la rutina.'

  for (const day of draft.days) {
    const dayErrors: RoutineDayErrors = { exercises: {} }
    if (!normalizeName(day.name)) dayErrors.name = 'El nombre del día es obligatorio.'
    for (const item of day.exercises) {
      const itemErrors: RoutineDayExerciseErrors = {}
      if (!item.exerciseId) itemErrors.exerciseId = 'Seleccioná un ejercicio.'
      const warmup = parseCount(item.warmupSets, 'Calentamiento')
      if (warmup.error) itemErrors.warmupSets = warmup.error
      const working = parseCount(item.workingSets, 'Efectivas')
      if (working.error) itemErrors.workingSets = working.error
      if (!parseRequiredRepRange(item.repRangeText).value) itemErrors.repRange = parseRequiredRepRange(item.repRangeText).error
      const rir = parseOptionalRirTarget(item.rirTargetText)
      if (rir.error) itemErrors.rirTarget = rir.error
      const rest = parseOptionalRestSec(item.restSec)
      if (rest.error) itemErrors.restSec = rest.error
      if (Object.keys(itemErrors).length > 0) dayErrors.exercises[item.id] = itemErrors
    }
    if (dayErrors.name || Object.keys(dayErrors.exercises).length > 0) errors.days[day.id] = dayErrors
  }

  const valid = !errors.name && !errors.general && Object.keys(errors.days).length === 0
  return { errors, valid }
}

function assertValid(draft: RoutineDraft): void {
  const { errors, valid } = validateRoutineDraft(draft)
  if (!valid) throw new RoutineValidationError(errors)
}

function toDayExercise(item: RoutineDayExerciseDraft, routineDayId: string, createdAt: string, updatedAt: string): RoutineDayExercise {
  const repRange = parseRequiredRepRange(item.repRangeText).value
  const rir = parseOptionalRirTarget(item.rirTargetText)
  const rest = parseOptionalRestSec(item.restSec)
  if (!repRange || rir.error || rest.error) throw new Error('Datos de ejercicio inválidos.')
  const warmup = parseCount(item.warmupSets, 'Calentamiento').value
  const working = parseCount(item.workingSets, 'Efectivas').value
  if (warmup === undefined || working === undefined) throw new Error('Datos de ejercicio inválidos.')
  return {
    id: item.id,
    createdAt,
    updatedAt,
    routineDayId,
    exerciseId: item.exerciseId,
    order: item.order,
    warmupSets: warmup,
    workingSets: working,
    repRange,
    rirTarget: rir.value ?? null,
    restSec: rest.value ?? null,
    note: item.note.trim(),
    isSample: item.isSample,
  }
}

export async function listRoutineSummaries(repos: Repositories = defaultRepositories): Promise<RoutineSummary[]> {
  const [routines, days, items] = await Promise.all([
    repos.routines.list(),
    repos.routineDays.list(),
    repos.routineDayExercises.list(),
  ])
  const dayCount = new Map<string, number>()
  const exerciseCount = new Map<string, number>()
  for (const day of days) {
    dayCount.set(day.routineId, (dayCount.get(day.routineId) ?? 0) + 1)
  }
  const dayById = new Map(days.map((d) => [d.id, d]))
  for (const item of items) {
    const day = dayById.get(item.routineDayId)
    if (!day) continue
    exerciseCount.set(day.routineId, (exerciseCount.get(day.routineId) ?? 0) + 1)
  }
  return routines
    .sort((a, b) => a.name.localeCompare(b.name, 'es-AR', { sensitivity: 'base' }) || a.id.localeCompare(b.id))
    .map((routine) => ({
      routine,
      dayCount: dayCount.get(routine.id) ?? 0,
      exerciseCount: exerciseCount.get(routine.id) ?? 0,
    }))
}

export async function getRoutineDraft(id: string, repos: Repositories = defaultRepositories): Promise<RoutineDraft | null> {
  const routine = await repos.routines.get(id)
  if (!routine) return null
  const [days, items, exercises] = await Promise.all([
    repos.routineDays.listByRoutine(id),
    repos.routineDayExercises.list(),
    repos.exercises.list(),
  ])
  const exerciseName = new Map(exercises.filter((e) => !e.archived).map((e) => [e.id, e.name]))
  const dayIds = new Set(days.map((d) => d.id))
  const itemsByDay = new Map<string, RoutineDayExerciseDraft[]>()
  for (const item of sortByOrder(items.filter((i) => dayIds.has(i.routineDayId)))) {
    const list = itemsByDay.get(item.routineDayId) ?? []
    list.push(routineDayExerciseToDraft(item, exerciseName.get(item.exerciseId) ?? 'Ejercicio eliminado'))
    itemsByDay.set(item.routineDayId, list)
  }
  return {
    id: routine.id,
    name: routine.name,
    isSample: routine.isSample,
    days: sortByOrder(days).map((day) => ({
      id: day.id,
      name: day.name,
      order: day.order,
      isSample: day.isSample,
      exercises: normalizeOrders(itemsByDay.get(day.id) ?? []),
    })),
  }
}

export async function saveRoutineDraft(draft: RoutineDraft, repos: Repositories = defaultRepositories): Promise<string> {
  assertValid(draft)
  const now = nowIso()
  const routineId = draft.id ?? generateId()
  const existingRoutine = draft.id ? await repos.routines.get(draft.id) : null
  const existingDays = draft.id ? await repos.routineDays.listByRoutine(draft.id) : []
  const existingDayIds = new Set(existingDays.map((d) => d.id))
  const draftDayIds = new Set(draft.days.map((d) => d.id))
  const removedDayIds = [...existingDayIds].filter((id) => !draftDayIds.has(id))

  const routine: Routine = {
    id: routineId,
    name: normalizeName(draft.name),
    isSample: existingRoutine?.isSample ?? draft.isSample,
    createdAt: existingRoutine?.createdAt ?? now,
    updatedAt: now,
  }

  const days: RoutineDay[] = normalizeOrders(draft.days).map((day, index) => {
    const existing = existingDays.find((d) => d.id === day.id)
    return {
      id: day.id,
      routineId,
      name: normalizeName(day.name),
      order: index + 1,
      isSample: existing?.isSample ?? day.isSample,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
  })

  const existingItems = (await Promise.all(days.map((day) => repos.routineDayExercises.listByDay(day.id)))).flat()
  const existingItemIds = new Set(existingItems.map((i) => i.id))
  const draftItems = draft.days.flatMap((day) => normalizeOrders(day.exercises).map((item) => ({ dayId: day.id, item })))
  const draftItemIds = new Set(draftItems.map((x) => x.item.id))
  const removedItemIds = [...existingItemIds].filter((id) => !draftItemIds.has(id))
  for (const removedDayId of removedDayIds) {
    const removed = await repos.routineDayExercises.listByDay(removedDayId)
    for (const item of removed) if (!removedItemIds.includes(item.id)) removedItemIds.push(item.id)
  }

  const items: RoutineDayExercise[] = draftItems.map(({ dayId, item }) => {
    const existing = existingItems.find((i) => i.id === item.id)
    return toDayExercise({ ...item, isSample: existing?.isSample ?? item.isSample }, dayId, existing?.createdAt ?? now, now)
  })

  await repos.transaction(
    ['routines', 'routineDays', 'routineDayExercises'],
    async () => {
      await repos.routines.save(routine)
      for (const id of removedDayIds) {
        await repos.routineDays.deleteCascade(id)
      }
      for (const day of days) {
        await repos.routineDays.save(day)
      }
      for (const itemId of removedItemIds) {
        await repos.routineDayExercises.delete(itemId)
      }
      for (const item of items) {
        await repos.routineDayExercises.save(item)
      }
    },
  )

  return routineId
}

export async function deleteRoutine(id: string, repos: Repositories = defaultRepositories): Promise<void> {
  await repos.transaction(['routines', 'routineDays', 'routineDayExercises', 'settings'], async () => {
    await repos.routines.deleteCascade(id)
    const active = await repos.settings.get('activeRoutineId')
    if (active === id) await repos.settings.set('activeRoutineId', null)
  })
}

export async function duplicateRoutine(id: string, repos: Repositories = defaultRepositories): Promise<string | null> {
  const draft = await getRoutineDraft(id, repos)
  if (!draft) return null
  const now = nowIso()
  const routineId = generateId()
  const copy: RoutineDraft = {
    id: routineId,
    name: `${draft.name} (copia)`,
    isSample: false,
    days: draft.days.map((day, dayIndex) => ({
      ...day,
      id: generateId(),
      order: dayIndex + 1,
      name: day.name,
      isSample: false,
      exercises: day.exercises.map((item, itemIndex) => ({
        ...item,
        id: generateId(),
        order: itemIndex + 1,
        isSample: false,
      })),
    })),
  }
  const routine: Routine = { id: routineId, name: copy.name, isSample: false, createdAt: now, updatedAt: now }
  const days: RoutineDay[] = copy.days.map((d) => ({ id: d.id, routineId, name: d.name, order: d.order, isSample: false, createdAt: now, updatedAt: now }))
  const items: RoutineDayExercise[] = copy.days.flatMap((d) =>
    d.exercises.map((item) => toDayExercise({ ...item, isSample: false }, d.id, now, now)),
  )
  await repos.transaction(['routines', 'routineDays', 'routineDayExercises'], async () => {
    await repos.routines.save(routine)
    for (const day of days) await repos.routineDays.save(day)
    for (const item of items) await repos.routineDayExercises.save(item)
  })
  return routineId
}

export function duplicateDayDraft(day: RoutineDayDraft, order: number): RoutineDayDraft {
  return {
    ...day,
    id: generateId(),
    name: `${day.name} (copia)`,
    order,
    isSample: false,
    exercises: day.exercises.map((item, index) => ({
      ...item,
      id: generateId(),
      order: index + 1,
      isSample: false,
    })),
  }
}
