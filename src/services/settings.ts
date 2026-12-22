import { repositories as defaultRepositories, type Repositories } from '@/data'
import { getRoutineDraft, type RoutineDraft } from '@/services/routines'

export interface ActiveRoutine {
  id: string
  draft: RoutineDraft
}

export async function getActiveRoutine(repos: Repositories = defaultRepositories): Promise<ActiveRoutine | null> {
  return repos.transaction(['routines', 'routineDays', 'routineDayExercises', 'exercises', 'settings'], async () => {
    const id = await repos.settings.get('activeRoutineId')
    if (!id) return null
    const draft = await getRoutineDraft(id, repos)
    if (!draft) {
      await repos.settings.set('activeRoutineId', null)
      return null
    }
    return { id, draft }
  })
}

export async function setActiveRoutine(id: string | null, repos: Repositories = defaultRepositories): Promise<void> {
  await repos.transaction(['routines', 'settings'], async () => {
    if (id && !(await repos.routines.get(id))) throw new Error('No se encontró la rutina.')
    await repos.settings.set('activeRoutineId', id)
  })
}
