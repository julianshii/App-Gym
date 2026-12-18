<script setup lang="ts">
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
</script>

<template>
  <div>
    <PageHeader title="Entrenar" subtitle="Sesión de hoy" />
    <EmptyState
      title="Todavía no hay una sesión en curso"
      description="Iniciá una rutina para registrar series, cargas y descansos."
    >
      <template #icon>
        <svg viewBox="0 0 24 24" class="h-10 w-10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M4 9v6m-2-3h4m12-3v6m2-3h-4M8 6v12m8-12v12M8 12h8" />
        </svg>
      </template>
    </EmptyState>
  </div>
</template>
