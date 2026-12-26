<script setup lang="ts">
import { useId, watch, ref } from 'vue'
import { parseDecimal, roundToStep } from '@/domain/numbers'

const props = withDefaults(
  defineProps<{
    modelValue: number | null
    label?: string
    step?: number
    min?: number
    max?: number
    inputmode?: 'decimal' | 'numeric' | 'text'
    integer?: boolean
  }>(),
  {
    label: '',
    step: 1,
    min: Number.NEGATIVE_INFINITY,
    max: Number.POSITIVE_INFINITY,
    inputmode: 'decimal',
    integer: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
}>()

const inputId = useId()
const focused = ref(false)
const draft = ref('')

function parseValue(input: string): number | null {
  if (props.integer) {
    const trimmed = input.trim()
    if (!/^-?\d+$/.test(trimmed)) return null
    const value = Number(trimmed)
    return Number.isInteger(value) ? (Object.is(value, -0) ? 0 : value) : null
  }
  return parseDecimal(input)
}

function toDraft(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return ''
  if (props.integer) return String(Math.trunc(value))
  return new Intl.NumberFormat('es-AR', {
    useGrouping: false,
    maximumFractionDigits: 2,
  }).format(value)
}

function clamp(value: number): number {
  const clamped = Math.min(props.max, Math.max(props.min, value))
  return props.integer ? Math.trunc(clamped) : clamped
}

watch(
  () => props.modelValue,
  (value) => {
    if (!focused.value) draft.value = toDraft(value)
  },
  { immediate: true },
)

function onFocus(event: FocusEvent): void {
  focused.value = true
  if (event.currentTarget instanceof HTMLInputElement) event.currentTarget.select()
}

function onInput(event: Event): void {
  if (!(event.currentTarget instanceof HTMLInputElement)) return
  draft.value = event.currentTarget.value
  const parsed = parseValue(draft.value)
  // integer=true: entradas como "7,5"/"7.5" no parsean y no mutan el valor.
  if (parsed !== null) emit('update:modelValue', clamp(parsed))
}

function commitDraft(): void {
  const trimmed = draft.value.trim()
  if (trimmed === '') {
    emit('update:modelValue', null)
    draft.value = ''
    return
  }
  const parsed = parseValue(draft.value)
  if (parsed === null) {
    // Entrada inválida (ej. "7,5" en modo entero): no mutar silenciosamente; restaurar valor actual.
    draft.value = toDraft(props.modelValue)
    return
  }
  const next = clamp(parsed)
  emit('update:modelValue', next)
  draft.value = toDraft(next)
}

function onBlur(): void {
  focused.value = false
  commitDraft()
}

function stepBy(direction: 1 | -1): void {
  const current = parseValue(draft.value) ?? props.modelValue ?? 0
  const step = props.integer ? Math.max(1, Math.round(Math.abs(props.step))) : props.step
  const next = clamp(roundToStep(current + direction * step, step))
  draft.value = toDraft(next)
  emit('update:modelValue', next)
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <label v-if="label" :for="inputId" class="text-sm font-medium text-text">{{ label }}</label>
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="min-h-12 min-w-12 rounded-xl border border-border bg-surface-raised text-xl text-text"
        :aria-label="`Disminuir ${label || 'valor'}`"
        @click="stepBy(-1)"
      >
        −
      </button>
      <input
        :id="inputId"
        :value="draft"
        type="text"
        :inputmode="inputmode"
        enterkeyhint="done"
        autocomplete="off"
        class="min-h-12 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-center text-base text-text"
        :aria-label="label || 'Valor'"
        @focus="onFocus"
        @input="onInput"
        @blur="onBlur"
        @keydown.enter.prevent="commitDraft"
      />
      <button
        type="button"
        class="min-h-12 min-w-12 rounded-xl border border-border bg-surface-raised text-xl text-text"
        :aria-label="`Aumentar ${label || 'valor'}`"
        @click="stepBy(1)"
      >
        +
      </button>
    </div>
  </div>
</template>
