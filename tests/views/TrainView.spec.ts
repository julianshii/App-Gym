import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import TrainView from '@/views/TrainView.vue'
import { repositories } from '@/data'
import { db } from '@/data/db'
import { exercise, inProgressSession, routine, routineDay, routineDayExercise, sessionExercise, setLog } from '../data/factories'

async function clearDatabase(): Promise<void> {
  await Promise.all([
    db.exercises.clear(),
    db.routines.clear(),
    db.routineDays.clear(),
    db.routineDayExercises.clear(),
    db.workoutSessions.clear(),
    db.sessionExercises.clear(),
    db.setLogs.clear(),
    db.bodyWeightLogs.clear(),
    db.settings.clear(),
  ])
}

async function mountView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: TrainView },
      { path: '/sesion', component: { template: '<div>sesion</div>' } },
      { path: '/rutinas', component: { template: '<div>rutinas</div>' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(TrainView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return wrapper
}

describe('TrainView', () => {
  beforeEach(async () => {
    await clearDatabase()
  })

  it('shows resume when there is an in-progress session', async () => {
    await repositories.exercises.save(exercise({ id: 'ex-1' }))
    await repositories.workoutSessions.save(inProgressSession({ id: 's1', dayNameSnapshot: 'Pecho A' }))
    await repositories.sessionExercises.save(sessionExercise({ id: 'se-1', sessionId: 's1', exerciseId: 'ex-1' }))
    await repositories.setLogs.save(setLog({ id: 'set-1', sessionExerciseId: 'se-1' }))
    const wrapper = await mountView()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Retomar sesión')
    })
    expect(wrapper.text()).toContain('Pecho A')
  })

  it('shows active routine days', async () => {
    await repositories.routines.save(routine({ id: 'r-1', name: 'Pecho' }))
    await repositories.routineDays.save(routineDay({ id: 'd-1', routineId: 'r-1', name: 'Pecho A', order: 1 }))
    await repositories.routineDayExercises.save(routineDayExercise({ id: 'rde-1', routineDayId: 'd-1', exerciseId: 'ex-1' }))
    await repositories.settings.set('activeRoutineId', 'r-1')
    const wrapper = await mountView()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Rutina activa')
    })
    expect(wrapper.text()).toContain('Empezar Pecho A')
  })
})
