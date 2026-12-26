import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import TrainView from '@/views/TrainView.vue'
import RoutinesView from '@/views/RoutinesView.vue'
import ExercisesView from '@/views/ExercisesView.vue'
import StatsView from '@/views/StatsView.vue'
import WeightView from '@/views/WeightView.vue'
import SettingsView from '@/views/SettingsView.vue'

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'train', component: TrainView },
  { path: '/sesion', name: 'session', component: () => import('@/views/SessionView.vue') },
  { path: '/sesion/resumen/:id', name: 'session-summary', component: () => import('@/views/SessionSummaryView.vue') },
  { path: '/rutinas', name: 'routines', component: RoutinesView },
  { path: '/rutinas/nueva', name: 'routine-new', component: () => import('@/views/RoutineFormView.vue') },
  { path: '/rutinas/nueva/dias/:dayId', name: 'routine-day-new', component: () => import('@/views/RoutineDayEditorView.vue') },
  { path: '/rutinas/:id/editar', name: 'routine-edit', component: () => import('@/views/RoutineFormView.vue') },
  {
    path: '/rutinas/:id/dias/:dayId',
    name: 'routine-day-edit',
    component: () => import('@/views/RoutineDayEditorView.vue'),
  },
  { path: '/rutinas/ejercicios', name: 'exercise-list', component: ExercisesView },
  { path: '/rutinas/ejercicios/nuevo', name: 'exercise-new', component: () => import('@/views/ExerciseFormView.vue') },
  { path: '/rutinas/ejercicios/:id', name: 'exercise-edit', component: () => import('@/views/ExerciseFormView.vue') },
  { path: '/ejercicios', redirect: '/rutinas?tab=exercises' },
  { path: '/estadisticas', name: 'stats', component: StatsView },
  { path: '/historial', name: 'history', component: () => import('@/views/HistoryView.vue') },
  { path: '/historial/:id', name: 'history-detail', component: () => import('@/views/HistorySessionDetailView.vue') },
  { path: '/peso', name: 'weight', component: WeightView },
  { path: '/ajustes', name: 'settings', component: SettingsView },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

if (import.meta.env.DEV) {
  routes.push({
    path: '/ui-demo',
    name: 'ui-demo',
    component: () => import('@/views/UiDemoView.vue'),
  })
}

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
})
