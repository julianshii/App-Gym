<script setup lang="ts">
import { ref, watch } from 'vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import NumberStepper from '@/components/ui/NumberStepper.vue'
import type { RestTimerStatus } from '@/composables/useRestTimer'

const props = defineProps<{
  status: RestTimerStatus
  formattedRemaining: string
  durationSec: number
  expiredInBackground: boolean
  showBackgroundAlertNotice: boolean
  error: string | null
}>()

const emit = defineEmits<{
  adjust: [deltaSec: number]
  'set-duration': [durationSec: number]
  restart: []
  cancel: []
  dismiss: []
}>()

const editing = ref(false)
const draftDuration = ref<number | null>(props.durationSec)

watch(
  () => props.durationSec,
  (next) => {
    if (!editing.value) draftDuration.value = next
  },
)

function openEditor() {
  draftDuration.value = props.durationSec
  editing.value = !editing.value
}

function applyDuration() {
  if (draftDuration.value !== null && draftDuration.value >= 5) {
    emit('set-duration', draftDuration.value)
  }
  editing.value = false
}
</script>

<template>
  <section
    v-if="status !== 'idle'"
    class="sticky top-2 z-30 rounded-2xl border border-accent/40 bg-surface-raised/95 p-3 shadow-lg backdrop-blur"
    aria-label="Temporizador de descanso"
  >
    <template v-if="status === 'running'">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-medium text-text-muted">Descanso</p>
          <p class="font-mono text-2xl font-bold tabular-nums text-accent">{{ formattedRemaining }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="min-h-12 min-w-12 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-text"
            aria-label="Restar 15 segundos"
            @click="emit('adjust', -15)"
          >
            −15 s
          </button>
          <button
            type="button"
            class="min-h-12 min-w-12 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-text"
            aria-label="Sumar 15 segundos"
            @click="emit('adjust', 15)"
          >
            +15 s
          </button>
        </div>
      </div>

      <div class="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          class="min-h-12 min-w-0 flex-1 rounded-xl border border-border bg-surface px-2 text-xs font-semibold text-text"
          @click="openEditor"
        >
          Editar
        </button>
        <button
          type="button"
          class="min-h-12 min-w-0 flex-1 rounded-xl border border-border bg-surface px-2 text-xs font-semibold text-text"
          @click="emit('restart')"
        >
          Reiniciar
        </button>
        <button
          type="button"
          class="min-h-12 min-w-0 flex-1 rounded-xl border border-danger/40 bg-surface px-2 text-xs font-semibold text-danger"
          @click="emit('cancel')"
        >
          Cancelar
        </button>
      </div>

      <BottomSheet :open="editing" title="Duración del descanso" @update:open="editing = $event">
        <div class="flex flex-col gap-3">
          <NumberStepper
            v-model="draftDuration"
            label="Duración (segundos)"
            :step="15"
            :min="5"
            :max="600"
            inputmode="numeric"
          />
          <button
            type="button"
            class="min-h-12 rounded-xl bg-accent px-4 text-sm font-semibold text-bg"
            @click="applyDuration"
          >
            Aplicar
          </button>
        </div>
      </BottomSheet>

      <p v-if="showBackgroundAlertNotice" class="mt-2 text-xs text-text-muted">
        El cronómetro sigue exacto por timestamp, pero el navegador no garantiza alertas con la pantalla bloqueada.
      </p>
    </template>

    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-success">Descanso terminado</p>
          <p v-if="expiredInBackground" class="text-xs text-text-muted">
            Venció mientras no estabas en la pantalla.
          </p>
        </div>
        <button
          type="button"
          class="min-h-12 min-w-12 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-text"
          @click="emit('dismiss')"
        >
          OK
        </button>
      </div>
    </template>

    <p v-if="error" class="mt-2 text-xs text-danger">{{ error }}</p>
  </section>
</template>
