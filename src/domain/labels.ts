import type { Equipment, LoadType, MuscleGroup } from './types'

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
}

export const LOAD_TYPE_HELP: Record<LoadType, string> = {
  total: 'Cargás el peso total (barra, máquina, polea o disco).',
  por_mancuerna: 'Cargás el peso de una sola mancuerna.',
  peso_corporal_mas_lastre: 'Usá el lastre externo. Puede ser negativo en asistidas.',
}

export const MUSCLE_GROUPS = Object.keys(MUSCLE_GROUP_LABELS) as MuscleGroup[]
export const EQUIPMENT_OPTIONS = Object.keys(EQUIPMENT_LABELS) as Equipment[]
export const LOAD_TYPES = Object.keys(LOAD_TYPE_LABELS) as LoadType[]
