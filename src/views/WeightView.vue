<script setup lang="ts">
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
</script>

<template>
  <div>
    <PageHeader title="Peso corporal" subtitle="Registro diario en kilogramos" />
    <EmptyState
      title="No hay pesadas registradas"
      description="Guardá tu peso para calcular cargas relativas y seguir la media móvil de 7 días."
    >
      <template #icon>
        <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M12 4a8 8 0 0 1 8 8v4a8 8 0 0 1-16 0v-4a8 8 0 0 1 8-8zm0 4v3l2 2" />
        </svg>
      </template>
    </EmptyState>
  </div>
</template>
