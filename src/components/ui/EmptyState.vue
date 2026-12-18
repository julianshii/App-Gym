<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    description: string
  }>(),
  {},
)
</script>

<template>
  <section class="flex min-h-64 flex-col items-center justify-center gap-3 px-safe text-center">
    <div v-if="$slots.icon" class="flex min-h-12 min-w-12 items-center justify-center text-accent">
      <slot name="icon" />
    </div>
    <h2 class="text-lg font-semibold text-text">{{ title }}</h2>
    <p class="max-w-xs text-sm leading-relaxed text-text-muted">{{ description }}</p>
    <slot />
  </section>
</template>
