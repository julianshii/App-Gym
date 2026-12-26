<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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
    requireCheckbox?: string
  }>(),
  {
    title: 'Confirmar',
    confirmLabel: 'Confirmar',
    cancelLabel: 'Cancelar',
    danger: false,
    requireCheckbox: undefined,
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
const acknowledged = ref(false)
const canConfirm = computed(() => !props.requireCheckbox || acknowledged.value)

watch(
  () => props.open,
  (open) => {
    if (!open) acknowledged.value = false
  },
)

function cancel(): void {
  emit('update:open', false)
  emit('cancel')
}

function confirm(): void {
  if (!canConfirm.value) return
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
    <label
      v-if="requireCheckbox"
      class="mt-4 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2 text-sm text-text"
    >
      <input v-model="acknowledged" type="checkbox" class="h-6 w-6 shrink-0 accent-danger" />
      <span>{{ requireCheckbox }}</span>
    </label>
    <div class="mt-6 flex gap-3">
      <BaseButton variant="secondary" block @click="cancel">{{ cancelLabel }}</BaseButton>
      <BaseButton
        :variant="danger ? 'danger' : 'primary'"
        :disabled="!canConfirm"
        block
        @click="confirm"
      >
        {{ confirmLabel }}
      </BaseButton>
    </div>
  </BottomSheet>
</template>
