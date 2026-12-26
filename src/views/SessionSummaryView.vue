<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import NumberStepper from '@/components/ui/NumberStepper.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { formatDuration } from '@/composables/useSessionClock'
import { formatCalendarDate } from '@/domain/dates'
import { formatNumber } from '@/domain/numbers'
import { platform } from '@/services/platform'
import {
  buildSessionSummary,
  formatPrValue,
  formatSummaryShareText,
  getPrKindLabel,
  upsertTodayBodyWeight,
  type SessionSummaryData,
} from '@/services/sessionSummary'

const route = useRoute()
const router = useRouter()
const summary = ref<SessionSummaryData | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)
const bodyWeightInput = ref<number | null>(null)
const bodyWeightSaving = ref(false)
const bodyWeightMessage = ref<string | null>(null)
const bodyWeightError = ref<string | null>(null)
const shareError = ref<string | null>(null)

const sessionId = computed(() => String(route.params.id ?? ''))
const canShare = computed(() => platform.capabilities.share)
const bodyWeightButtonLabel = computed(() =>
  summary.value?.todayBodyWeight ? 'Actualizar peso' : 'Guardar peso',
)

async function load() {
  loading.value = true
  error.value = null
  try {
    const data = await buildSessionSummary(sessionId.value)
    summary.value = data
    bodyWeightInput.value = data?.todayBodyWeight?.weightKg ?? null
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'No se pudo cargar el resumen.'
  } finally {
    loading.value = false
  }
}

async function saveBodyWeight() {
  if (!summary.value || bodyWeightInput.value === null) return
  bodyWeightSaving.value = true
  bodyWeightError.value = null
  bodyWeightMessage.value = null
  try {
    await upsertTodayBodyWeight(summary.value.session.date, bodyWeightInput.value)
    summary.value = await buildSessionSummary(summary.value.session.id)
    bodyWeightMessage.value = 'Peso corporal guardado.'
  } catch (err) {
    bodyWeightError.value = err instanceof Error ? err.message : 'No se pudo guardar el peso.'
  } finally {
    bodyWeightSaving.value = false
  }
}

async function shareSummary() {
  if (!summary.value) return
  shareError.value = null
  try {
    const text = formatSummaryShareText(summary.value)
    const file = new File([text], `gymtracker-${summary.value.session.date}.txt`, {
      type: 'text/plain;charset=utf-8',
    })
    await platform.saveOrShareFile(file)
  } catch (err) {
    shareError.value = err instanceof Error ? err.message : 'No se pudo compartir el resumen.'
  }
}

onMounted(() => {
  load().catch(() => undefined)
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      :title="summary ? summary.session.dayNameSnapshot : 'Resumen'"
      :subtitle="summary ? formatCalendarDate(summary.session.date) : 'Sesión finalizada'"
    />

    <p v-if="error" class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
      {{ error }}
    </p>

    <div v-if="loading" class="rounded-2xl border border-border bg-surface p-4 text-sm text-text-muted">
      Cargando resumen...
    </div>

    <EmptyState
      v-else-if="!summary"
      title="No encontramos la sesión"
      description="Volvé a Entrenar para iniciar o retomar una rutina."
    >
      <BaseButton @click="router.replace('/')">Volver a Entrenar</BaseButton>
    </EmptyState>

    <template v-else>
      <div class="grid grid-cols-2 gap-3">
        <div class="rounded-2xl border border-border bg-surface p-4">
          <p class="text-xs text-text-muted">Duración</p>
          <p class="mt-1 font-mono text-xl font-bold tabular-nums text-text">
            {{ formatDuration(summary.durationSec * 1000) }}
          </p>
        </div>
        <div class="rounded-2xl border border-border bg-surface p-4">
          <p class="text-xs text-text-muted">Series hechas</p>
          <p class="mt-1 text-xl font-bold text-text">{{ summary.completedSets }}</p>
        </div>
        <div class="col-span-2 rounded-2xl border border-border bg-surface p-4">
          <p class="text-xs text-text-muted">Tonelaje total</p>
          <p class="mt-1 text-2xl font-bold text-text">
            {{ summary.hasKgVolumeSets || !summary.hasLadrillosSets ? `${formatNumber(Math.round(summary.totalVolume))} kg` : 'No aplica (ladrillos)' }}
          </p>
          <p v-if="summary.hasKgVolumeSets && summary.hasLadrillosSets" class="mt-1 text-xs text-text-muted">
            Solo series en kg; excluye series en ladrillos.
          </p>
          <p v-if="summary.hasDumbbellSets" class="mt-1 text-xs text-text-muted">
            Incluye ejercicios por mancuerna (cuenta 2 mancuernas).
          </p>
          <p v-if="summary.omittedVolumeSets > 0" class="mt-1 text-xs text-warning">
            Se omitieron {{ summary.omittedVolumeSets }} series sin peso corporal o carga efectiva positiva.
          </p>
        </div>
      </div>

      <section class="rounded-2xl border border-border bg-surface p-4">
        <h2 class="text-sm font-semibold text-text">Nuevos PRs</h2>
        <p v-if="summary.newPRs.length === 0" class="mt-2 text-sm text-text-muted">
          Sin nuevos récords en esta sesión. ¡Seguí sumando!
        </p>
        <ul v-else class="mt-3 flex flex-col gap-2">
          <li
            v-for="(pr, index) in summary.newPRs"
            :key="`${pr.exerciseId}-${pr.kind}-${pr.weight ?? 'null'}-${index}`"
            class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2"
          >
            <div class="min-w-0 flex-1">
              <p class="break-words text-sm font-semibold text-text">{{ pr.exerciseName }}</p>
              <p class="text-xs text-text-muted">{{ getPrKindLabel(pr.kind) }}</p>
            </div>
            <span class="text-sm font-semibold text-success">{{ formatPrValue(pr, pr.loadType) }}</span>
          </li>
        </ul>
      </section>

      <section class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <h2 class="text-sm font-semibold text-text">
          Peso corporal ({{ formatCalendarDate(summary.session.date) }})
        </h2>
        <NumberStepper
          v-model="bodyWeightInput"
          label="Peso corporal (kg)"
          :step="0.1"
          :min="20"
          :max="500"
          inputmode="decimal"
        />
        <p v-if="bodyWeightError" class="text-xs text-danger">{{ bodyWeightError }}</p>
        <p v-if="bodyWeightMessage" class="text-xs text-success">{{ bodyWeightMessage }}</p>
        <BaseButton
          variant="secondary"
          block
          :disabled="bodyWeightInput === null || bodyWeightSaving"
          @click="saveBodyWeight"
        >
          {{ bodyWeightSaving ? 'Guardando...' : bodyWeightButtonLabel }}
        </BaseButton>
      </section>

      <p v-if="shareError" class="text-xs text-danger">{{ shareError }}</p>
      <div class="flex flex-col gap-3 pb-4">
        <BaseButton v-if="canShare" variant="secondary" block @click="shareSummary">
          Compartir resumen
        </BaseButton>
        <BaseButton block @click="router.replace('/')">Volver a Entrenar</BaseButton>
      </div>
    </template>
  </div>
</template>
