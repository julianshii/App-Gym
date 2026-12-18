<script setup lang="ts">
import { computed } from 'vue'
import BaseButton from './BaseButton.vue'
import BottomSheet from './BottomSheet.vue'
import { useSheetHistory } from '@/composables/useSheetHistory'

const props = withDefaults(
  defineProps<{
    open: boolean
    title?: string
    message: string
    confirmLabel?: string
    cancelLabel?: string
    danger?: boolean
  }>(),
  {
    title: 'Confirmar',
    confirmLabel: 'Confirmar',
    cancelLabel: 'Cancelar',
    danger: false,
  },
)

const emit = defineEmits<{
  'update:open': [open: boolean]
  confirm: []
  cancel: []
}>()

const isOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
})

function cancel(): void {
  emit('update:open', false)
  emit('cancel')
}

function confirm(): void {
  emit('confirm')
  emit('update:open', false)
}

function onSheetUpdate(value: boolean): void {
  if (value) {
    emit('update:open', true)
    return
  }
  cancel()
}

useSheetHistory(isOpen, cancel)
</script>

<template>
  <BottomSheet
    :open="open"
    :title="title"
    :manage-history="false"
    @update:open="onSheetUpdate"
  >
    <p class="text-sm text-text-muted">{{ message }}</p>
    <slot />
    <div class="mt-6 flex gap-3">
      <BaseButton variant="secondary" block @click="cancel">{{ cancelLabel }}</BaseButton>
      <BaseButton :variant="danger ? 'danger' : 'primary'" block @click="confirm">
        {{ confirmLabel }}
      </BaseButton>
    </div>
  </BottomSheet>
</template>
