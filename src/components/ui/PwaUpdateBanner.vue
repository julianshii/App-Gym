<script setup lang="ts">
import { computed } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import { usePwa } from '@/composables/usePwa'
import { usePwaUpdate } from '@/composables/usePwaUpdate'

const pwa = usePwa()
const { updating, updateError, applyUpdateSafely } = usePwaUpdate()

const visible = computed(() => pwa.snapshot.value.needRefresh || pwa.snapshot.value.offlineReady)
</script>

<template>
  <section
    v-if="visible"
    class="mx-auto mb-4 w-full max-w-md rounded-2xl border border-border bg-surface p-4"
    aria-label="Estado de la aplicación"
  >
    <div v-if="pwa.snapshot.value.needRefresh" class="flex flex-col gap-3">
      <div>
        <p class="text-sm font-semibold text-text">Nueva versión disponible</p>
        <p class="mt-1 text-sm text-text-muted">
          Actualizá para usar la última versión. Si hay una sesión en curso, se guarda antes de recargar.
        </p>
      </div>

      <p
        v-if="updateError"
        class="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
      >
        {{ updateError }}
      </p>

      <div class="flex flex-col gap-2">
        <BaseButton :loading="updating" :disabled="updating" @click="applyUpdateSafely">
          Actualizar
        </BaseButton>
        <BaseButton variant="secondary" :disabled="updating" @click="pwa.dismissNeedRefresh()">
          Después
        </BaseButton>
      </div>
    </div>

    <div v-else class="flex items-start justify-between gap-3">
      <div>
        <p class="text-sm font-semibold text-text">Listo para usar sin conexión</p>
        <p class="mt-1 text-sm text-text-muted">La app ya quedó guardada en este dispositivo.</p>
      </div>
      <BaseButton variant="secondary" size="sm" @click="pwa.dismissOfflineReady()">
        Cerrar
      </BaseButton>
    </div>
  </section>
</template>
