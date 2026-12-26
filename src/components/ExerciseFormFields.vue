<script setup lang="ts">
import { computed } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import { EQUIPMENT_LABELS, EQUIPMENT_OPTIONS, LOAD_TYPE_HELP, LOAD_TYPE_LABELS, LOAD_TYPES, MUSCLE_GROUP_LABELS, MUSCLE_GROUPS } from '@/domain/labels'
import { formatNumber, parseDecimal } from '@/domain/numbers'
import type { ExerciseInput } from '@/services/exercises'
import type { MuscleGroup } from '@/domain/types'

const props = defineProps<{
  modelValue: ExerciseInput
  errors: Partial<Record<'name' | 'incrementKg' | 'restSec' | 'secondaryMuscles' | 'general', string>>
  disabled?: boolean
  showArchivedNote?: boolean
}>()

const emit = defineEmits<{ 'update:modelValue': [value: ExerciseInput] }>()

const incrementChips = computed(() =>
  props.modelValue.loadType === 'ladrillos' ? [1, 2, 5] : [1.25, 2.5, 5],
)
const restChips = [60, 90, 120, 180]
const isLadrillos = computed(() => props.modelValue.loadType === 'ladrillos')

function update<K extends keyof ExerciseInput>(key: K, value: ExerciseInput[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

function onLoadTypeChange(value: string) {
  if (props.disabled) return
  const loadType = value as ExerciseInput['loadType']
  if (loadType === 'ladrillos') {
    const trimmed = props.modelValue.incrementKg.trim()
    // incrementKg almacena ladrillos enteros cuando loadType === 'ladrillos' (sin migrar DB).
    const normalized = /^\d+$/.test(trimmed) && Number(trimmed) >= 1 ? String(Number(trimmed)) : '1'
    emit('update:modelValue', { ...props.modelValue, loadType, incrementKg: normalized })
    return
  }
  const current = props.modelValue.incrementKg.trim()
  const wasLadrillos = props.modelValue.loadType === 'ladrillos'
  emit('update:modelValue', {
    ...props.modelValue,
    loadType,
    incrementKg: wasLadrillos && /^\d+$/.test(current) ? '2,5' : props.modelValue.incrementKg,
  })
}

function toggleSecondary(muscle: MuscleGroup) {
  if (props.disabled) return
  if (muscle === props.modelValue.primaryMuscle) return
  const current = props.modelValue.secondaryMuscles
  const next = current.includes(muscle) ? current.filter((m) => m !== muscle) : [...current, muscle]
  update('secondaryMuscles', next)
}

function onPrimaryChange(value: string) {
  if (props.disabled) return
  const primary = value as MuscleGroup
  emit('update:modelValue', {
    ...props.modelValue,
    primaryMuscle: primary,
    secondaryMuscles: props.modelValue.secondaryMuscles.filter((m) => m !== primary),
  })
}

const incrementPreview = computed(() => {
  const n = parseDecimal(props.modelValue.incrementKg)
  return n === null ? null : formatNumber(n)
})
</script>

<template>
  <div class="flex flex-col gap-5">
    <p v-if="showArchivedNote" class="rounded-xl border border-border bg-surface-raised px-4 py-3 text-sm text-text-muted">
      Este ejercicio está archivado. Se muestra solo para consulta.
    </p>
    <p v-if="errors.general" class="text-sm text-danger">{{ errors.general }}</p>

    <label class="flex flex-col gap-2">
      <span class="text-sm font-medium text-text">Nombre *</span>
      <input
        :value="modelValue.name"
        :disabled="disabled"
        type="text"
        autocomplete="off"
        class="min-h-12 rounded-xl border border-border bg-surface px-3 text-base text-text disabled:opacity-60"
        placeholder="Ej.: Press banca"
        @input="update('name', ($event.target as HTMLInputElement).value)"
      />
      <span v-if="errors.name" class="text-sm text-danger">{{ errors.name }}</span>
    </label>

    <label class="flex flex-col gap-2">
      <span class="text-sm font-medium text-text">Músculo principal</span>
      <select
        :value="modelValue.primaryMuscle"
        :disabled="disabled"
        class="min-h-12 rounded-xl border border-border bg-surface px-3 text-base text-text disabled:opacity-60"
        @change="onPrimaryChange(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="muscle in MUSCLE_GROUPS" :key="muscle" :value="muscle">{{ MUSCLE_GROUP_LABELS[muscle] }}</option>
      </select>
    </label>

    <fieldset class="flex flex-col gap-2">
      <legend class="text-sm font-medium text-text">Músculos secundarios</legend>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="muscle in MUSCLE_GROUPS"
          :key="muscle"
          type="button"
          :disabled="disabled || muscle === modelValue.primaryMuscle"
          class="min-h-12 rounded-xl border px-3 text-sm"
          :class="modelValue.secondaryMuscles.includes(muscle) ? 'border-accent bg-accent/15 text-text' : 'border-border bg-surface text-text-muted disabled:opacity-40'"
          :aria-pressed="modelValue.secondaryMuscles.includes(muscle)"
          @click="toggleSecondary(muscle)"
        >
          {{ MUSCLE_GROUP_LABELS[muscle] }}
        </button>
      </div>
    </fieldset>

    <label class="flex flex-col gap-2">
      <span class="text-sm font-medium text-text">Equipamiento</span>
      <select
        :value="modelValue.equipment"
        :disabled="disabled"
        class="min-h-12 rounded-xl border border-border bg-surface px-3 text-base text-text disabled:opacity-60"
        @change="update('equipment', ($event.target as HTMLSelectElement).value as ExerciseInput['equipment'])"
      >
        <option v-for="eq in EQUIPMENT_OPTIONS" :key="eq" :value="eq">{{ EQUIPMENT_LABELS[eq] }}</option>
      </select>
    </label>

    <fieldset class="flex flex-col gap-2">
      <legend class="text-sm font-medium text-text">Tipo de carga</legend>
      <div class="flex flex-col gap-2">
        <label
          v-for="lt in LOAD_TYPES"
          :key="lt"
          class="flex min-h-12 items-start gap-3 rounded-xl border border-border bg-surface px-3 py-3"
          :class="disabled ? 'opacity-60' : ''"
        >
          <input
            :checked="modelValue.loadType === lt"
            :disabled="disabled"
            type="radio"
            name="loadType"
            class="mt-1"
            @change="onLoadTypeChange(lt)"
          />
          <span class="min-w-0">
            <span class="block text-sm font-medium text-text">{{ LOAD_TYPE_LABELS[lt] }}</span>
            <span class="block text-xs text-text-muted">{{ LOAD_TYPE_HELP[lt] }}</span>
          </span>
        </label>
      </div>
    </fieldset>

    <div class="flex flex-col gap-2">
      <label class="flex flex-col gap-2">
        <span class="text-sm font-medium text-text">{{ isLadrillos ? 'Incremento (ladrillos)' : 'Incremento mínimo (kg)' }}</span>
        <input
          :value="modelValue.incrementKg"
          :disabled="disabled"
          type="text"
          :inputmode="isLadrillos ? 'numeric' : 'decimal'"
          autocomplete="off"
          class="min-h-12 rounded-xl border border-border bg-surface px-3 text-base text-text disabled:opacity-60"
          :placeholder="isLadrillos ? '1' : '2,5'"
          @input="update('incrementKg', ($event.target as HTMLInputElement).value)"
        />
      </label>
      <div class="flex flex-wrap gap-2">
        <BaseButton
          v-for="chip in incrementChips"
          :key="chip"
          variant="secondary"
          :disabled="disabled"
          @click="update('incrementKg', isLadrillos ? String(chip) : formatNumber(chip))"
        >
          {{ isLadrillos ? chip : formatNumber(chip) }}
        </BaseButton>
      </div>
      <p v-if="incrementPreview" class="text-xs text-text-muted">
        Valor: {{ incrementPreview }} {{ isLadrillos ? (Number(incrementPreview.replace(',', '.')) === 1 ? 'ladrillo' : 'ladrillos') : 'kg' }}
      </p>
      <span v-if="errors.incrementKg" class="text-sm text-danger">{{ errors.incrementKg }}</span>
    </div>

    <div class="flex flex-col gap-2">
      <label class="flex flex-col gap-2">
        <span class="text-sm font-medium text-text">Descanso por defecto (segundos)</span>
        <input
          :value="modelValue.restSec"
          :disabled="disabled"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          class="min-h-12 rounded-xl border border-border bg-surface px-3 text-base text-text disabled:opacity-60"
          placeholder="90"
          @input="update('restSec', ($event.target as HTMLInputElement).value)"
        />
      </label>
      <div class="flex flex-wrap gap-2">
        <BaseButton
          v-for="chip in restChips"
          :key="chip"
          variant="secondary"
          :disabled="disabled"
          @click="update('restSec', String(chip))"
        >
          {{ chip }}
        </BaseButton>
      </div>
      <span v-if="errors.restSec" class="text-sm text-danger">{{ errors.restSec }}</span>
    </div>

    <label class="flex flex-col gap-2">
      <span class="text-sm font-medium text-text">Notas fijas</span>
      <textarea
        :value="modelValue.notes"
        :disabled="disabled"
        rows="3"
        class="min-h-12 rounded-xl border border-border bg-surface px-3 py-3 text-base text-text disabled:opacity-60"
        placeholder="Ej.: asiento en 4, agarre neutro"
        @input="update('notes', ($event.target as HTMLTextAreaElement).value)"
      />
    </label>
  </div>
</template>
