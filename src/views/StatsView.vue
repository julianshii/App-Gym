<script setup lang="ts">
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
</script>

<template>
  <div>
    <PageHeader title="Estadísticas" subtitle="Progreso derivado de tus series" />
    <EmptyState
      title="Sin datos para analizar"
      description="Completá algunas sesiones para ver volumen, fuerte relativa y tendencias."
    >
      <template #icon>
        <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M4 20V10m5 10V5m5 15v-7m5 7V8" />
        </svg>
      </template>
    </EmptyState>
  </div>
</template>
