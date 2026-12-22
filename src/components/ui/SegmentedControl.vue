<script setup lang="ts">
type Option = {
  value: string
  label: string
}

const props = defineProps<{
  modelValue: string
  options: ReadonlyArray<Option>
  ariaLabel: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

function select(option: Option): void {
  if (option.value === props.modelValue) return
  emit('update:modelValue', option.value)
}
</script>

<template>
  <div
    role="group"
    :aria-label="ariaLabel"
    class="grid w-full gap-1 rounded-xl border border-border bg-surface p-1"
    :style="{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      class="min-h-12 min-w-0 whitespace-nowrap rounded-lg px-1 text-sm font-medium"
      :class="option.value === modelValue ? 'bg-accent text-bg' : 'text-text-muted'"
      :aria-pressed="option.value === modelValue"
      @click="select(option)"
    >
      {{ option.label }}
    </button>
  </div>
</template>
