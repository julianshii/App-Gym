<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    subtitle?: string
  }>(),
  {
    subtitle: '',
  },
)
</script>

<template>
  <header class="mb-6 flex items-start justify-between gap-3">
    <div class="min-w-0">
      <h1 class="truncate text-2xl font-bold text-text">{{ title }}</h1>
      <p v-if="subtitle" class="mt-1 text-sm text-text-muted">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.actions" class="flex min-h-12 shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
