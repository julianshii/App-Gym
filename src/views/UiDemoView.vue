<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import NumberStepper from '@/components/ui/NumberStepper.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { formatNumber } from '@/domain/numbers'

const router = useRouter()
const value = ref<number | null>(82.5)
const segment = ref('a')
const sheetOpen = ref(false)
const confirmOpen = ref(false)
const options = [
  { value: 'a', label: 'Uno' },
  { value: 'b', label: 'Dos' },
  { value: 'c', label: 'Tres' },
]
</script>

<template>
  <div class="flex flex-col gap-8">
    <PageHeader title="UI demo" subtitle="Componentes base de la Fase 0">
      <template #actions>
        <BaseButton variant="secondary" @click="router.push('/')">Salir</BaseButton>
      </template>
    </PageHeader>

    <section class="flex flex-col gap-3">
      <h2 class="text-base font-semibold">Botones</h2>
      <div class="flex flex-wrap gap-3">
        <BaseButton>Primario</BaseButton>
        <BaseButton variant="secondary">Secundario</BaseButton>
        <BaseButton variant="danger">Peligro</BaseButton>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-base font-semibold">Stepper</h2>
      <NumberStepper v-model="value" label="Peso" :step="0.5" />
      <p class="text-sm text-text-muted">Valor: {{ formatNumber(value ?? 0) }} kg</p>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-base font-semibold">Control segmentado</h2>
      <SegmentedControl v-model="segment" :options="options" :ariaLabel="'Demo segmentada'" />
      <p class="text-sm text-text-muted">Selección: {{ segment }}</p>
    </section>

    <section>
      <h2 class="mb-3 text-base font-semibold">Estado vacío</h2>
      <EmptyState title="Estado vacío de ejemplo" description="Componente reutilizable para secciones sin datos." />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-base font-semibold">Bottom sheets</h2>
      <BaseButton variant="secondary" @click="sheetOpen = true">Abrir sheet</BaseButton>
      <BaseButton variant="danger" @click="confirmOpen = true">Abrir confirmación</BaseButton>
    </section>

    <BottomSheet v-model:open="sheetOpen" title="Sheet de ejemplo">
      <p class="text-sm text-text-muted">Probá el gesto atrás: cierra este panel antes de salir de la vista.</p>
      <div class="mt-6 flex flex-col gap-3">
        <BaseButton variant="secondary" @click="confirmOpen = true">Abrir confirmación</BaseButton>
        <BaseButton block @click="sheetOpen = false">Cerrar</BaseButton>
      </div>
    </BottomSheet>

    <ConfirmSheet
      v-model:open="confirmOpen"
      title="Descartar cambios"
      message="Esta acción solo se usa para demostrar el componente."
      confirm-label="Descartar"
      danger
      @confirm="confirmOpen = false"
      @cancel="confirmOpen = false"
    />
  </div>
</template>
