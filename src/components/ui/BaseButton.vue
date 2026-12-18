<script setup lang="ts">
import { computed } from 'vue'

type Variant = 'primary' | 'secondary' | 'danger'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    type?: 'button' | 'submit'
    disabled?: boolean
    block?: boolean
    ariaLabel?: string
  }>(),
  {
    variant: 'primary',
    type: 'button',
    disabled: false,
    block: false,
    ariaLabel: undefined,
  },
)

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()

const classes = computed(() => [
  'min-h-12 min-w-12 rounded-xl px-4 py-3 text-sm font-semibold transition-opacity',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:pointer-events-none disabled:opacity-40',
  props.block ? 'w-full' : '',
  props.variant === 'primary' ? 'bg-accent text-bg' : '',
  props.variant === 'secondary' ? 'border border-border bg-surface-raised text-text' : '',
  props.variant === 'danger' ? 'bg-danger text-bg' : '',
])
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    :aria-label="ariaLabel"
    :class="classes"
    @click="emit('click', $event)"
  >
    <slot />
  </button>
</template>
