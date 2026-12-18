import { onBeforeUnmount, watch, type Ref } from 'vue'
import { generateId } from '@/domain/ids'

const STATE_KEY = 'gymTrackerSheetId'

type SheetEntry = {
  id: string
  close: () => void
  ignoreNextPop: boolean
}

const stack: SheetEntry[] = []
const pendingCloses = new Set<SheetEntry>()
let listening = false
let pumping = false
let awaitingPop = false

function readState(): Record<string, unknown> {
  const state = history.state
  if (state === null || typeof state !== 'object') return {}
  return { ...(state as Record<string, unknown>) }
}

function readMarker(): string | null {
  const marker = readState()[STATE_KEY]
  return typeof marker === 'string' ? marker : null
}

function ensureListening(): void {
  if (listening) return
  window.addEventListener('popstate', onPopState)
  listening = true
}

function stopListeningIfEmpty(): void {
  if (stack.length > 0 || !listening) return
  window.removeEventListener('popstate', onPopState)
  listening = false
}

function removeEntry(entry: SheetEntry): void {
  const index = stack.indexOf(entry)
  if (index !== -1) stack.splice(index, 1)
  pendingCloses.delete(entry)
  stopListeningIfEmpty()
}

function clearMarker(entry: SheetEntry): void {
  if (readMarker() !== entry.id) return
  const state = readState()
  delete state[STATE_KEY]
  history.replaceState(state, '')
}

function pumpPendingCloses(): void {
  if (pumping || awaitingPop) return
  pumping = true

  try {
    while (pendingCloses.size > 0) {
      const target = pendingCloses.values().next().value
      if (!target) return

      const index = stack.indexOf(target)
      if (index === -1) {
        pendingCloses.delete(target)
        continue
      }

      const top = stack[stack.length - 1]
      if (top !== target) {
        if (top) {
          pendingCloses.delete(target)
          pendingCloses.delete(top)
          pendingCloses.add(top)
          pendingCloses.add(target)
          top.close()
        }
        return
      }

      pendingCloses.delete(target)
      target.ignoreNextPop = true
      awaitingPop = true
      history.back()
      return
    }
  } finally {
    pumping = false
  }
}

function onPopState(): void {
  awaitingPop = false
  const top = stack[stack.length - 1]
  if (!top) return

  removeEntry(top)
  if (!top.ignoreNextPop) top.close()
  pumpPendingCloses()
}

export function useSheetHistory(isOpen: Ref<boolean>, close: () => void): void {
  const entry: SheetEntry = {
    id: generateId(),
    close,
    ignoreNextPop: false,
  }

  watch(
    isOpen,
    (open) => {
      if (open) {
        if (stack.includes(entry)) return
        history.pushState({ ...readState(), [STATE_KEY]: entry.id }, '')
        stack.push(entry)
        ensureListening()
        return
      }

      if (!stack.includes(entry)) return
      pendingCloses.add(entry)
      pumpPendingCloses()
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    if (isOpen.value) clearMarker(entry)
    removeEntry(entry)
    pumpPendingCloses()
  })
}
