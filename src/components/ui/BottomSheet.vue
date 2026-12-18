<script setup lang="ts">
import { computed, useId } from 'vue'
import BaseButton from './BaseButton.vue'
import { useSheetHistory } from '@/composables/useSheetHistory'

const props = withDefaults(
  defineProps<{
    open: boolean
    title?: string
    manageHistory?: boolean
  }>(),
  {
    title: '',
    manageHistory: true,
  },
)

const emit = defineEmits<{
  'update:open': [open: boolean]
  close: []
}>()

const titleId = useId()
const isOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
})

function close(): void {
  emit('update:open', false)
  emit('close')
}

if (props.manageHistory) useSheetHistory(isOpen, close)
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-end justify-center bg-black/70"
      @click.self="close"
    >
      <section
        role="dialog"
        aria-modal="true"
        :aria-labelledby="title ? titleId : undefined"
        :aria-label="title ? undefined : 'Panel'"
        class="w-full max-w-md rounded-t-2xl border border-border bg-surface px-safe pt-safe pb-safe"
      >
        <header class="mb-4 flex items-center justify-between gap-3">
          <h2 :id="titleId" class="min-w-0 text-lg font-semibold text-text">{{ title }}</h2>
          <BaseButton variant="secondary" ariaLabel="Cerrar panel" @click="close">Cerrar</BaseButton>
        </header>
        <slot />
      </section>
    </div>
  </Teleport>
</template>
