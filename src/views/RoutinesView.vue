<script setup lang="ts">
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
</script>

<template>
  <div>
    <PageHeader title="Rutinas" subtitle="Pecho · Espalda · Piernas · Superior" />
    <EmptyState
      title="No hay rutinas guardadas"
      description="Armá tus días de entrenamiento para empezar cada sesión con una planificación."
    >
      <template #icon>
        <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M7 4h10v16H7zM10 4V2h4v2M10 9h4M10 13h4M10 17h2" />
        </svg>
      </template>
    </EmptyState>
  </div>
</template>
