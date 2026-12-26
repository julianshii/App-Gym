<script setup lang="ts">
import { computed } from 'vue'

type Variant = 'primary' | 'secondary' | 'danger'

type Size = 'md' | 'sm'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    size?: Size
    type?: 'button' | 'submit'
    disabled?: boolean
    loading?: boolean
    block?: boolean
    ariaLabel?: string
  }>(),
  {
    variant: 'primary',
    size: 'md',
    type: 'button',
    disabled: false,
    loading: false,
    block: false,
    ariaLabel: undefined,
  },
)

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()

const classes = computed(() => [
  'min-h-12 min-w-12 rounded-xl font-semibold transition-opacity',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:pointer-events-none disabled:opacity-40',
  props.size === 'sm' ? 'px-3 py-2 text-sm' : 'px-4 py-3 text-sm',
  props.block ? 'w-full' : '',
  props.variant === 'primary' ? 'bg-accent text-bg' : '',
  props.variant === 'secondary' ? 'border border-border bg-surface-raised text-text' : '',
  props.variant === 'danger' ? 'bg-danger text-bg' : '',
])
</script>

<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    :aria-label="ariaLabel"
    :class="classes"
    @click="emit('click', $event)"
  >
    <slot />
  </button>
</template>
