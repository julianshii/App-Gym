<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { useRoutinesStore } from '@/stores/routinesStore'
import {
  createEmptyRoutineDayDraft,
  createEmptyRoutineDraft,
  duplicateDayDraft,
  getRoutineDraft,
  normalizeOrders,
  saveRoutineDraft,
  validateRoutineDraft,
  type RoutineDayDraft,
  type RoutineDraft,
} from '@/services/routines'

const route = useRoute()
const router = useRouter()
const store = useRoutinesStore()

const loading = ref(true)
const saving = ref(false)
const draft = ref<RoutineDraft>(createEmptyRoutineDraft())
const initial = ref('')
const errors = ref<Record<string, string>>({})
const discardOpen = ref(false)
const pendingNav = ref<null | (() => void)>(null)
const allowLeave = ref(false)
const deleteDayId = ref<string | null>(null)
const savedBanner = ref<string | null>(null)

const id = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const isNew = computed(() => !id.value)
const title = computed(() => (isNew.value ? 'Nueva rutina' : 'Editar rutina'))
const dirty = computed(() => JSON.stringify(draft.value) !== initial.value)

function snapshot(value: RoutineDraft): string {
  return JSON.stringify(value)
}

async function load() {
  loading.value = true
  errors.value = {}
  if (route.query.diaGuardado === '1') {
    savedBanner.value = 'Día guardado.'
    void router.replace({ path: route.path, query: {} })
  }
  try {
    const existing = store.activeDraft
    if (!id.value) {
      if (existing && existing.id === null) {
        draft.value = JSON.parse(JSON.stringify(existing)) as RoutineDraft
        initial.value = snapshot(draft.value)
        store.markDraftDirty(false)
      } else {
        draft.value = createEmptyRoutineDraft()
        initial.value = snapshot(draft.value)
        store.setDraft(draft.value)
        store.markDraftDirty(false)
      }
      return
    }
    if (existing && existing.id === id.value) {
      draft.value = JSON.parse(JSON.stringify(existing)) as RoutineDraft
      const fresh = await getRoutineDraft(id.value)
      initial.value = fresh ? snapshot(fresh) : snapshot(draft.value)
      if (!fresh) errors.value.general = 'No se encontró la rutina.'
      return
    }
    const loaded = await store.loadDraft(id.value)
    if (!loaded) {
      errors.value.general = 'No se encontró la rutina.'
      return
    }
    draft.value = JSON.parse(JSON.stringify(loaded)) as RoutineDraft
    initial.value = snapshot(draft.value)
    store.setDraft(draft.value)
  } finally {
    loading.value = false
  }
}

onMounted(() => { void load() })
watch(() => route.params.id, () => { void load() })

function markDirty() {
  store.setDraft(draft.value)
  store.markDraftDirty(true)
}

function addDay() {
  draft.value.days = normalizeOrders([...draft.value.days, createEmptyRoutineDayDraft(draft.value.days.length + 1)])
  markDirty()
}

function moveDay(index: number, delta: -1 | 1) {
  const next = [...draft.value.days]
  const target = index + delta
  if (target < 0 || target >= next.length) return
  const temp = next[index]
  next[index] = next[target]!
  next[target] = temp!
  draft.value.days = normalizeOrders(next)
  markDirty()
}

function askDeleteDay(dayId: string) {
  deleteDayId.value = dayId
}

function confirmDeleteDay() {
  if (!deleteDayId.value) return
  draft.value.days = normalizeOrders(draft.value.days.filter((d) => d.id !== deleteDayId.value))
  deleteDayId.value = null
  markDirty()
}

function duplicateDay(day: RoutineDayDraft) {
  const index = draft.value.days.findIndex((d) => d.id === day.id)
  const copy = duplicateDayDraft(day, index + 2)
  const next = [...draft.value.days]
  next.splice(index + 1, 0, copy)
  draft.value.days = normalizeOrders(next)
  markDirty()
}

function openDay(dayId: string) {
  store.setDraft(draft.value)
  store.markDraftDirty(dirty.value)
  const base = id.value ?? 'nueva'
  void router.push(`/rutinas/${base}/dias/${dayId}`)
}

async function save() {
  if (saving.value) return
  saving.value = true
  errors.value = {}
  savedBanner.value = null
  const result = validateRoutineDraft(draft.value)
  if (!result.valid) {
    if (result.errors.name) errors.value.name = result.errors.name
    if (result.errors.general) errors.value.general = result.errors.general
    for (const [dayId, dayError] of Object.entries(result.errors.days)) {
      if (dayError.name) errors.value[`day:${dayId}`] = dayError.name
      if (Object.keys(dayError.exercises).length > 0) errors.value[`dayex:${dayId}`] = 'Revisá los ejercicios de este día.'
    }
    saving.value = false
    return
  }
  try {
    await saveRoutineDraft(draft.value)
    allowLeave.value = true
    store.markDraftDirty(false)
    await store.load()
    await router.replace({ path: '/rutinas', query: { guardada: '1' } })
  } catch (error) {
    errors.value.general = error instanceof Error ? error.message : 'No se pudo guardar la rutina.'
  } finally {
    saving.value = false
  }
}

function requestBack() {
  if (!dirty.value || allowLeave.value) {
    void router.push('/rutinas')
    return
  }
  pendingNav.value = () => router.push('/rutinas')
  discardOpen.value = true
}

function confirmDiscard() {
  allowLeave.value = true
  discardOpen.value = false
  const nav = pendingNav.value
  pendingNav.value = null
  nav?.()
}

onBeforeRouteLeave((to, _from, next) => {
  if (allowLeave.value || !dirty.value) {
    next()
    return
  }
  if (typeof to.name === 'string' && (to.name === 'routine-day-edit' || to.name === 'routine-day-new')) {
    store.setDraft(draft.value)
    store.markDraftDirty(dirty.value)
    next()
    return
  }
  pendingNav.value = () => next()
  discardOpen.value = true
})

function daySummary(day: RoutineDayDraft): string {
  const count = day.exercises.length
  if (count === 0) return 'Sin ejercicios'
  return count === 1 ? '1 ejercicio' : `${count} ejercicios`
}

const pendingDeleteDay = computed(() => draft.value.days.find((d) => d.id === deleteDayId.value) ?? null)
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader :title="title" subtitle="Configurá días y ejercicios">
      <template #actions>
        <BaseButton variant="secondary" aria-label="Volver" @click="requestBack">Volver</BaseButton>
      </template>
    </PageHeader>

    <p v-if="loading" class="text-sm text-text-muted">Cargando...</p>
    <form v-else class="flex flex-col gap-5" @submit.prevent="save">
      <p v-if="savedBanner" class="rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">{{ savedBanner }}</p>
      <p v-if="errors.general" class="text-sm text-danger">{{ errors.general }}</p>
      <label class="flex flex-col gap-2">
        <span class="text-sm font-medium text-text">Nombre de la rutina *</span>
        <input
          v-model="draft.name"
          type="text"
          class="min-h-12 rounded-xl border border-border bg-surface px-3 text-base text-text"
          placeholder="Ej.: Torso / Pierna"
          @input="markDirty"
        />
        <span v-if="errors.name" class="text-sm text-danger">{{ errors.name }}</span>
      </label>

      <div class="flex items-center justify-between gap-3">
        <h2 class="text-base font-semibold text-text">Días</h2>
        <BaseButton variant="secondary" @click="addDay">Agregar día</BaseButton>
      </div>

      <EmptyState
        v-if="draft.days.length === 0"
        title="Esta rutina no tiene días"
        description="Agregá al menos un día para organizar los ejercicios."
      />

      <ul v-else class="flex flex-col gap-3">
        <li v-for="(day, index) in draft.days" :key="day.id" class="rounded-2xl border border-border bg-surface p-4">
          <label class="flex flex-col gap-2">
            <span class="text-sm font-medium text-text">Nombre del día</span>
            <input
              v-model="day.name"
              type="text"
              class="min-h-12 rounded-xl border border-border bg-surface-raised px-3 text-base text-text"
              placeholder="Ej.: Push / Pull / Piernas"
              @input="markDirty"
            />
            <span v-if="errors[`day:${day.id}`]" class="text-sm text-danger">{{ errors[`day:${day.id}`] }}</span>
          </label>

          <p class="mt-2 text-sm text-text-muted">{{ daySummary(day) }}</p>
          <p v-if="errors[`dayex:${day.id}`]" class="mt-1 text-sm text-danger">{{ errors[`dayex:${day.id}`] }}</p>

          <div class="mt-4 grid grid-cols-2 gap-2">
            <BaseButton variant="secondary" block :disabled="index === 0" aria-label="Subir día" @click="moveDay(index, -1)">Subir</BaseButton>
            <BaseButton variant="secondary" block :disabled="index === draft.days.length - 1" aria-label="Bajar día" @click="moveDay(index, 1)">Bajar</BaseButton>
            <BaseButton variant="secondary" block @click="duplicateDay(day)">Duplicar</BaseButton>
            <BaseButton variant="secondary" block @click="openDay(day.id)">Ejercicios</BaseButton>
            <BaseButton variant="danger" block @click="askDeleteDay(day.id)">Borrar día</BaseButton>
          </div>
        </li>
      </ul>

      <p v-if="isNew" class="text-xs text-text-muted">Podés editar los ejercicios del día ahora; al guardar el día se va a crear la rutina.</p>

      <div class="sticky bottom-20 mt-2 flex gap-3 bg-bg/95 py-2 backdrop-blur">
        <BaseButton variant="secondary" block :disabled="saving" @click="requestBack">Cancelar</BaseButton>
        <BaseButton type="submit" block :disabled="saving">{{ saving ? 'Guardando...' : 'Guardar rutina' }}</BaseButton>
      </div>
    </form>

    <ConfirmSheet
      :open="deleteDayId !== null"
      title="Borrar día"
      :message="pendingDeleteDay ? `¿Borrás el día &quot;${pendingDeleteDay.name}&quot;? Se van a quitar sus ejercicios de la rutina.` : ''"
      confirm-label="Borrar día"
      :danger="true"
      @update:open="(v: boolean) => { if (!v) deleteDayId = null }"
      @confirm="confirmDeleteDay"
      @cancel="deleteDayId = null"
    />

    <ConfirmSheet
      v-model:open="discardOpen"
      title="Descartar cambios"
      message="Tenés cambios sin guardar en la rutina. Si salís ahora, se pierden."
      confirm-label="Descartar"
      cancel-label="Seguir editando"
      :danger="true"
      @confirm="confirmDiscard"
      @cancel="pendingNav = null"
    />
  </div>
</template>
