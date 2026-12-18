import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import TrainView from '@/views/TrainView.vue'
import RoutinesView from '@/views/RoutinesView.vue'
import StatsView from '@/views/StatsView.vue'
import WeightView from '@/views/WeightView.vue'
import SettingsView from '@/views/SettingsView.vue'

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'train', component: TrainView },
  { path: '/rutinas', name: 'routines', component: RoutinesView },
  { path: '/estadisticas', name: 'stats', component: StatsView },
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
