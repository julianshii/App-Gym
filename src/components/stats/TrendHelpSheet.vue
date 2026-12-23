<script setup lang="ts">
import BottomSheet from '@/components/ui/BottomSheet.vue'

defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()
</script>

<template>
  <BottomSheet
    :open="open"
    title="Cómo se calcula la tendencia"
    @update:open="emit('update:open', $event)"
  >
    <div class="flex flex-col gap-3 text-sm leading-relaxed text-text-muted">
      <p>
        La tendencia analiza el <strong class="text-text">mejor e1RM de cada día</strong>
        dentro del rango seleccionado (si entrenaste más de una vez el mismo día, se toma
        el valor más alto).
      </p>
      <p>
        Ajusta una <strong class="text-text">regresión lineal</strong> usando los días
        calendario transcurridos desde la primera sesión del rango como eje X y el e1RM
        como eje Y. Luego calcula el cambio relativo entre el inicio y el final de esa
        recta dividido por el e1RM promedio del rango.
      </p>
      <ul class="flex flex-col gap-1.5 rounded-xl border border-border bg-surface-raised p-3 text-xs">
        <li class="flex items-start gap-2">
          <span class="font-bold text-success">↑ Mejorando:</span>
          <span>variación estimada igual o mayor a +1 % (+0,01).</span>
        </li>
        <li class="flex items-start gap-2">
          <span class="font-bold text-text">= Estancado:</span>
          <span>variación estimada entre −1 % y +1 %.</span>
        </li>
        <li class="flex items-start gap-2">
          <span class="font-bold text-warning">↓ Bajando:</span>
          <span>variación estimada igual o menor a −1 % (−0,01).</span>
        </li>
        <li class="flex items-start gap-2">
          <span class="font-bold text-text-muted">– Sin datos suficientes:</span>
          <span>menos de 3 días distintos entrenados en el rango.</span>
        </li>
      </ul>
      <p class="text-xs">
        Solo cuentan series efectivas completadas (efectivas y drop). Las series de
        calentamiento e incompletas se excluyen.
      </p>
    </div>
  </BottomSheet>
</template>
