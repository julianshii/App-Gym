import { ref } from 'vue'
import { platform } from '@/services/platform'
import { flushActiveSession } from '@/stores/sessionStore'

export function usePwaUpdate() {
  const updating = ref(false)
  const updateError = ref<string | null>(null)

  async function applyUpdateSafely(): Promise<boolean> {
    updating.value = true
    updateError.value = null
    try {
      await flushActiveSession()
    } catch {
      updateError.value = 'No se pudo guardar la sesión. Probá de nuevo antes de actualizar.'
      updating.value = false
      return false
    }

    try {
      await platform.pwa.applyUpdate()
      return true
    } catch {
      updateError.value = 'No se pudo aplicar la actualización.'
      updating.value = false
      return false
    }
  }

  function clearUpdateError(): void {
    updateError.value = null
  }

  return {
    updating,
    updateError,
    applyUpdateSafely,
    clearUpdateError,
  }
}
