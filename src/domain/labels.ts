import type { ComparisonResult, Equipment, LoadType, MuscleGroup, SetType } from './types'

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  pecho: 'Pecho',
  espalda: 'Espalda',
  hombros: 'Hombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  antebrasos: 'Antebrazos',
  core: 'Core',
  cuadriceps: 'Cuádriceps',
  femorales: 'Femorales',
  gluteos: 'Glúteos',
  pantorrillas: 'Pantorrillas',
  trapecio: 'Trapecio',
  lumbar: 'Lumbar',
  otro: 'Otro',
}

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  barra: 'Barra',
  mancuernas: 'Mancuernas',
  polea: 'Polea',
  'máquina': 'Máquina',
  'peso corporal': 'Peso corporal',
}

export const LOAD_TYPE_LABELS: Record<LoadType, string> = {
  total: 'Carga total',
  por_mancuerna: 'Por mancuerna',
  peso_corporal_mas_lastre: 'Peso corporal + lastre',
  ladrillos: 'Ladrillos',
}

export const LOAD_TYPE_SHORT_LABELS: Record<LoadType, string> = {
  total: 'Total',
  por_mancuerna: 'Mancuerna',
  peso_corporal_mas_lastre: 'PC + lastre',
  ladrillos: 'Ladrillos',
}

export const SET_TYPE_LABELS: Record<SetType, string> = {
  warmup: 'Calentamiento',
  working: 'Efectiva',
  drop: 'Drop',
}

export const LOAD_TYPE_HELP: Record<LoadType, string> = {
  total: 'Cargás el peso total (barra, máquina, polea o disco).',
  por_mancuerna: 'Cargás el peso de una sola mancuerna.',
  peso_corporal_mas_lastre: 'Usá el lastre externo. Puede ser negativo en asistidas.',
  ladrillos: 'Cargás bloques/ladrillos enteros (sin medios). Se registran como cantidad, no como kg.',
}

export function formatLoadUnit(loadType: LoadType, value: number | null): string {
  if (loadType === 'ladrillos') {
    if (value === null || !Number.isFinite(value)) return 'ladrillos'
    const n = Math.abs(value)
    return n === 1 ? 'ladrillo' : 'ladrillos'
  }
  return 'kg'
}

export function formatLoadValue(loadType: LoadType, value: number): string {
  const formatted = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(value)
  if (loadType === 'ladrillos') return `${formatted} ${formatLoadUnit(loadType, value)}`
  return `${formatted} kg`
}

export const COMPARISON_LABELS: Record<ComparisonResult, { icon: string; text: string; classes: string }> = {
  better: { icon: '↑', text: 'Mejoró', classes: 'border-success/60 bg-success/15 text-success' },
  same: { icon: '=', text: 'Igual', classes: 'border-border bg-surface text-text-muted' },
  worse: { icon: '↓', text: 'Bajó', classes: 'border-warning/60 bg-warning/15 text-warning' },
  neutral: { icon: '–', text: 'Sin comparar', classes: 'border-border bg-surface text-text-muted' },
}

export const MUSCLE_GROUPS = Object.keys(MUSCLE_GROUP_LABELS) as MuscleGroup[]
export const EQUIPMENT_OPTIONS = Object.keys(EQUIPMENT_LABELS) as Equipment[]
export const LOAD_TYPES = Object.keys(LOAD_TYPE_LABELS) as LoadType[]
