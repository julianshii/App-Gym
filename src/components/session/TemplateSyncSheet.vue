<script setup lang="ts">
import BaseButton from '@/components/ui/BaseButton.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import type { TemplateSyncMode } from '@/services/sessions'

defineProps<{ open: boolean; exerciseName: string }>()
const emit = defineEmits<{
  'update:open': [open: boolean]
  mode: [mode: TemplateSyncMode]
}>()

function choose(mode: TemplateSyncMode): void {
  emit('mode', mode)
  emit('update:open', false)
}
</script>

<template>
  <BottomSheet :open="open" title="Sincronizar con la rutina" @update:open="emit('update:open', $event)">
    <p class="text-sm text-text-muted">
      Este cambio también puede quedar guardado en el día de la rutina.
      Las series y objetivos ya cargados no se modifican.
    </p>
    <p class="mt-2 text-sm font-semibold text-text">{{ exerciseName }}</p>
    <div class="mt-5 flex flex-col gap-2">
      <BaseButton block @click="choose('session-only')">Solo esta sesión</BaseButton>
      <BaseButton variant="secondary" block @click="choose('also-routine')">También en la rutina</BaseButton>
      <BaseButton variant="secondary" block @click="choose('cancel')">Cancelar</BaseButton>
    </div>
  </BottomSheet>
</template>
