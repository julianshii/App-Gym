import { onScopeDispose, readonly, ref } from 'vue'
import { platform } from '@/services/platform'
import type { PwaSnapshot } from '@/services/platform'

const snapshot = ref<PwaSnapshot>(platform.pwa.getSnapshot())
let unsubscribe: (() => void) | null = null
let refs = 0

function ensureSubscribed(): void {
  if (unsubscribe) return
  unsubscribe = platform.pwa.subscribe((next) => {
    snapshot.value = next
  })
}

export function usePwa() {
  refs += 1
  ensureSubscribed()
  onScopeDispose(() => {
    refs -= 1
    if (refs <= 0 && unsubscribe) {
      unsubscribe()
      unsubscribe = null
      refs = 0
    }
  })

  return {
    snapshot: readonly(snapshot),
    install: () => platform.pwa.install(),
    checkForUpdate: () => platform.pwa.checkForUpdate(),
    applyUpdate: () => platform.pwa.applyUpdate(),
    dismissNeedRefresh: () => platform.pwa.dismissNeedRefresh(),
    dismissOfflineReady: () => platform.pwa.dismissOfflineReady(),
  }
}
