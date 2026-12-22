<script setup lang="ts">
import BaseButton from '@/components/ui/BaseButton.vue'
import { formatCalendarDate } from '@/domain/dates'
import { formatNumber } from '@/domain/numbers'
import type { BodyWeightLog } from '@/domain/types'

withDefaults(
  defineProps<{
    logs: readonly BodyWeightLog[]
    disabled?: boolean
  }>(),
  {
    disabled: false,
  },
)

const emit = defineEmits<{
  edit: [log: BodyWeightLog]
  delete: [log: BodyWeightLog]
}>()
</script>

<template>
  <section class="flex flex-col gap-3">
    <h2 class="text-sm font-semibold text-text">Registros recientes</h2>

    <ul class="flex flex-col gap-2">
      <li
        v-for="log in logs"
        :key="log.id"
        class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3.5"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-text">{{ formatCalendarDate(log.date) }}</p>
            <p v-if="log.note" class="mt-1 break-words text-xs text-text-muted">{{ log.note }}</p>
          </div>
          <p class="shrink-0 text-base font-bold tabular-nums text-text">
            {{ formatNumber(log.weightKg) }} kg
          </p>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <BaseButton
            variant="secondary"
            :disabled="disabled"
            :ariaLabel="`Editar registro del ${formatCalendarDate(log.date)}`"
            @click="emit('edit', log)"
          >
            Editar
          </BaseButton>
          <BaseButton
            variant="secondary"
            class="border-danger/40 text-danger"
            :disabled="disabled"
            :ariaLabel="`Borrar registro del ${formatCalendarDate(log.date)}`"
            @click="emit('delete', log)"
          >
            Borrar
          </BaseButton>
        </div>
      </li>
    </ul>
  </section>
</template>
