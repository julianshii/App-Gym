<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import NumberStepper from '@/components/ui/NumberStepper.vue'
import { BODY_WEIGHT_NOTE_MAX_LENGTH, validateBodyWeightInput } from '@/services/bodyWeight'
import type { BodyWeightLog, CalendarDate } from '@/domain/types'

const props = withDefaults(
  defineProps<{
    date: CalendarDate
    logs: readonly BodyWeightLog[]
    today: CalendarDate
    saving?: boolean
    submitError?: string | null
  }>(),
  {
    saving: false,
    submitError: null,
  },
)

const emit = defineEmits<{
  'update:date': [value: CalendarDate]
  submit: [payload: { date: CalendarDate; weightKg: number; note: string }]
}>()

const formEl = ref<HTMLFormElement | null>(null)
const dateId = useId()
const noteId = useId()

const weightKg = ref<number | null>(null)
const note = ref('')
const validationError = ref<string | null>(null)
const dirty = ref(false)

const existingForDate = computed(
  () => props.logs.find((log) => log.date === props.date) ?? null,
)
const isUpdating = computed(() => existingForDate.value !== null)
const buttonLabel = computed(() => (isUpdating.value ? 'Actualizar' : 'Guardar'))
const displayedError = computed(() => validationError.value ?? props.submitError)

function syncFromProps(): void {
  const existing = existingForDate.value
  if (existing) {
    weightKg.value = existing.weightKg
    note.value = existing.note
  } else {
    weightKg.value = props.logs[0]?.weightKg ?? null
    note.value = ''
  }
  validationError.value = null
  dirty.value = false
}

watch(
  () => props.date,
  () => {
    syncFromProps()
  },
  { immediate: true },
)

watch(
  () => {
    const existing = existingForDate.value
    const latest = props.logs[0]
    return `${existing?.id ?? ''}|${existing?.updatedAt ?? ''}|${latest?.id ?? ''}|${latest?.weightKg ?? ''}`
  },
  (_next, prev) => {
    if (prev === undefined) return
    if (!dirty.value || existingForDate.value === null) {
      syncFromProps()
    }
  },
)

function onDateInput(event: Event): void {
  if (!(event.currentTarget instanceof HTMLInputElement)) return
  emit('update:date', event.currentTarget.value)
}

function onWeightUpdate(value: number | null): void {
  dirty.value = true
  weightKg.value = value
  if (validationError.value) validationError.value = null
}

function onNoteInput(event: Event): void {
  if (!(event.currentTarget instanceof HTMLInputElement)) return
  dirty.value = true
  note.value = event.currentTarget.value
  if (validationError.value) validationError.value = null
}

function onSubmit(): void {
  const validation = validateBodyWeightInput(
    {
      date: props.date,
      weightKg: weightKg.value,
      note: note.value,
    },
    props.today,
  )

  if (!validation.valid || !validation.normalized) {
    validationError.value = validation.error ?? 'Revisá los datos ingresados.'
    return
  }

  validationError.value = null
  emit('submit', {
    date: validation.normalized.date,
    weightKg: validation.normalized.weightKg,
    note: validation.normalized.note ?? '',
  })
}

function scrollToForm(): void {
  formEl.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

function markClean(): void {
  dirty.value = false
}

defineExpose({
  scrollToForm,
  markClean,
})
</script>

<template>
  <form
    ref="formEl"
    novalidate
    class="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4"
    @submit.prevent="onSubmit"
  >
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-semibold text-text">
        {{ isUpdating ? 'Editar pesada' : 'Nueva pesada' }}
      </h2>
      <span
        v-if="isUpdating"
        class="rounded-full border border-accent/40 bg-accent/15 px-2.5 py-0.5 text-xs font-medium text-accent"
      >
        Registro existente
      </span>
    </div>

    <NumberStepper
      :model-value="weightKg"
      label="Peso (kg)"
      :step="0.1"
      inputmode="decimal"
      @update:model-value="onWeightUpdate"
    />

    <div class="flex flex-col gap-1.5">
      <label :for="dateId" class="text-sm font-medium text-text">Fecha</label>
      <input
        :id="dateId"
        :value="date"
        type="date"
        :max="today"
        class="min-h-12 w-full min-w-0 rounded-xl border border-border bg-surface-raised px-3 text-base text-text"
        @input="onDateInput"
      />
    </div>

    <div class="flex flex-col gap-1.5">
      <label :for="noteId" class="text-sm font-medium text-text">Nota (opcional)</label>
      <input
        :id="noteId"
        :value="note"
        type="text"
        :maxlength="BODY_WEIGHT_NOTE_MAX_LENGTH"
        placeholder="Ej. en ayunas, post entreno..."
        enterkeyhint="done"
        class="min-h-12 w-full min-w-0 rounded-xl border border-border bg-surface-raised px-3 text-base text-text placeholder:text-text-muted/70"
        @input="onNoteInput"
      />
    </div>

    <p
      v-if="displayedError"
      role="alert"
      class="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger"
    >
      {{ displayedError }}
    </p>

    <BaseButton type="submit" block :disabled="saving">
      {{ saving ? 'Guardando...' : buttonLabel }}
    </BaseButton>
  </form>
</template>
