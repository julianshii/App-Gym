<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseButton from '@/components/ui/BaseButton.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { repositories } from '@/data'
import { diffCalendarDays, localDateISO } from '@/domain/dates'
import { countTables, exportBackup, exportSessionsCsv, parseBackupJson, type BackupCounts, type BackupFile } from '@/services/backup'
import { platform } from '@/services/platform'
import { usePwa } from '@/composables/usePwa'
import { usePwaUpdate } from '@/composables/usePwaUpdate'
import { useBodyWeightStore } from '@/stores/bodyWeightStore'
import { useExercisesStore } from '@/stores/exercisesStore'
import { useRoutinesStore } from '@/stores/routinesStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useStatsStore } from '@/stores/statsStore'

const router = useRouter()
const sessionStore = useSessionStore()
const settingsStore = useSettingsStore()
const routinesStore = useRoutinesStore()
const exercisesStore = useExercisesStore()
const bodyWeightStore = useBodyWeightStore()
const statsStore = useStatsStore()
const pwa = usePwa()
const { updating: appUpdating, updateError, applyUpdateSafely, clearUpdateError } = usePwaUpdate()

const fileInput = ref<HTMLInputElement | null>(null)
const busy = ref<'export-json' | 'export-csv' | 'import' | 'persist' | 'check-update' | null>(null)
const feedback = ref<string | null>(null)
const feedbackKind = ref<'ok' | 'error'>('ok')
const lastBackupAt = ref<string | null>(null)
const storagePersisted = ref<boolean | null>(null)
const pendingImport = ref<BackupFile | null>(null)
const pendingCounts = ref<BackupCounts | null>(null)
const pendingHasActiveSession = ref(false)
const importIssues = ref<string[]>([])

const canPersist = computed(() => platform.capabilities.persistStorage)
const installStateLabel = computed(() => {
  if (pwa.snapshot.value.isStandalone) return 'Instalada en este dispositivo.'
  if (pwa.snapshot.value.canInstall) return 'Lista para instalar en este dispositivo.'
  return 'Se puede instalar desde el navegador.'
})

const lastBackupLabel = computed(() => {
  if (!lastBackupAt.value) return 'Nunca hiciste un backup.'
  const timestamp = Date.parse(lastBackupAt.value)
  if (Number.isNaN(timestamp)) return 'Último backup: fecha desconocida.'
  const days = diffCalendarDays(localDateISO(new Date(timestamp)), localDateISO(new Date()))
  if (days === null || days < 0) return 'Último backup: fecha desconocida.'
  if (days === 0) return 'Último backup: hoy.'
  if (days === 1) return 'Último backup: hace 1 día.'
  return `Último backup: hace ${days} días.`
})

const storageLabel = computed(() => {
  if (storagePersisted.value === null) return 'Comprobando almacenamiento persistente...'
  return storagePersisted.value
    ? 'Almacenamiento persistente activo.'
    : 'Almacenamiento persistente no activo todavía.'
})

const importMessage = computed(() => {
  const counts = pendingCounts.value
  if (!counts) return 'Vas a reemplazar los datos locales por el backup seleccionado.'
  const parts = [
    `${counts.routines} rutinas`,
    `${counts.exercises} ejercicios`,
    `${counts.workoutSessions} sesiones`,
    `${counts.bodyWeightLogs} pesos corporales`,
  ]
  const active = pendingHasActiveSession.value
    ? ' También hay una sesión en curso y se va a reemplazar.'
    : ''
  return `El backup trae ${parts.join(', ')}.${active}`
})

function setFeedback(kind: 'ok' | 'error', message: string) {
  feedbackKind.value = kind
  feedback.value = message
}

async function loadMeta() {
  lastBackupAt.value = await repositories.settings.get('lastBackupAt')
  storagePersisted.value = await platform.isStoragePersisted()
}

async function onExportJson() {
  busy.value = 'export-json'
  feedback.value = null
  importIssues.value = []
  try {
    const result = await exportBackup()
    if (result.result === 'cancelled') {
      setFeedback('error', 'Exportación cancelada. El último backup no cambió.')
      return
    }
    lastBackupAt.value = result.exportedAt
    setFeedback('ok', result.result === 'shared' ? 'Backup compartido.' : 'Backup descargado.')
  } catch (err) {
    setFeedback('error', err instanceof Error ? err.message : 'No se pudo exportar el backup.')
  } finally {
    busy.value = null
  }
}

async function onExportCsv() {
  busy.value = 'export-csv'
  feedback.value = null
  try {
    const { result } = await exportSessionsCsv()
    if (result === 'cancelled') {
      setFeedback('error', 'Exportación CSV cancelada.')
      return
    }
    setFeedback('ok', result === 'shared' ? 'CSV compartido.' : 'CSV descargado.')
  } catch (err) {
    setFeedback('error', err instanceof Error ? err.message : 'No se pudo exportar el CSV.')
  } finally {
    busy.value = null
  }
}

function openFilePicker() {
  importIssues.value = []
  feedback.value = null
  fileInput.value?.click()
}

async function onFilePicked(event: Event) {
  const input = event.currentTarget instanceof HTMLInputElement ? event.currentTarget : null
  const file = input?.files?.[0]
  try {
    if (!file) return
    const text = await file.text()
    const parsed = parseBackupJson(text)
    if (!parsed.ok) {
      pendingImport.value = null
      pendingCounts.value = null
      importIssues.value = parsed.issues.map((issue) => {
        const where = [issue.table, issue.row !== null ? `fila ${issue.row}` : null, issue.field].filter(Boolean).join(' · ')
        return where ? `${where}: ${issue.message}` : issue.message
      })
      setFeedback('error', 'El backup no es válido. No se cambió nada.')
      return
    }
    pendingImport.value = parsed.data
    pendingCounts.value = countTables(parsed.data.tables)
    const sessions = await repositories.workoutSessions.list()
    pendingHasActiveSession.value = sessions.some((session) => session.status === 'in_progress')
    importIssues.value = []
  } finally {
    if (input) input.value = ''
  }
}

async function confirmImport() {
  if (!pendingImport.value) return
  busy.value = 'import'
  feedback.value = null
  try {
    sessionStore.resetAfterImport()
    await repositories.maintenance.restoreTables(pendingImport.value.tables)
    await Promise.all([
      settingsStore.load(),
      routinesStore.load(),
      exercisesStore.load(),
      bodyWeightStore.load(),
      statsStore.init(),
      loadMeta(),
    ])
    await sessionStore.loadActive()
    setFeedback('ok', 'Backup importado. Los datos locales fueron reemplazados.')
  } catch (err) {
    setFeedback('error', err instanceof Error ? err.message : 'No se pudo importar el backup.')
    await sessionStore.loadActive().catch(() => undefined)
  } finally {
    busy.value = null
    pendingImport.value = null
    pendingCounts.value = null
    pendingHasActiveSession.value = false
  }
}

async function requestPersist() {
  busy.value = 'persist'
  feedback.value = null
  try {
    const granted = await platform.requestPersistentStorage()
    storagePersisted.value = granted
    setFeedback(granted ? 'ok' : 'error', granted
      ? 'Almacenamiento persistente activado.'
      : 'No se pudo activar el almacenamiento persistente en este navegador.')
  } finally {
    busy.value = null
  }
}

async function installApp() {
  const outcome = await pwa.install()
  if (outcome === 'accepted') setFeedback('ok', 'Instalación iniciada.')
  if (outcome === 'dismissed') setFeedback('error', 'Instalación cancelada.')
}

async function checkForUpdate() {
  busy.value = 'check-update'
  feedback.value = null
  clearUpdateError()
  try {
    const checked = await pwa.checkForUpdate()
    if (!checked) {
      setFeedback('error', 'No se pudo comprobar actualizaciones en este momento.')
      return
    }
    if (!pwa.snapshot.value.needRefresh) {
      setFeedback('ok', 'No hay una actualización nueva disponible.')
    }
  } finally {
    busy.value = null
  }
}

async function applyUpdateFromSettings() {
  feedback.value = null
  await applyUpdateSafely()
}

onMounted(() => {
  loadMeta().catch(() => undefined)
})
</script>

<template>
  <div class="flex flex-col gap-5 pb-4">
    <PageHeader title="Ajustes" subtitle="Preferencias y datos de la app">
      <template #actions>
        <BaseButton variant="secondary" size="sm" @click="router.push('/historial')">Historial</BaseButton>
      </template>
    </PageHeader>

    <p
      v-if="feedback"
      :class="feedbackKind === 'error'
        ? 'rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger'
        : 'rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-text'"
    >
      {{ feedback }}
    </p>

    <section class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div>
        <h2 class="text-base font-semibold text-text">Backup</h2>
        <p class="mt-1 text-sm text-text-muted">Exportá o importá todos tus datos en JSON.</p>
      </div>

      <p class="text-sm text-text-muted">{{ lastBackupLabel }}</p>
      <p class="text-xs text-text-muted">El “último backup” se actualiza solo si la exportación se completa.</p>

      <div class="flex flex-col gap-3">
        <BaseButton :loading="busy === 'export-json'" :disabled="busy !== null" @click="onExportJson">
          Exportar backup JSON
        </BaseButton>
        <BaseButton variant="secondary" :disabled="busy !== null" @click="openFilePicker">
          Importar backup JSON
        </BaseButton>
        <input
          ref="fileInput"
          type="file"
          accept=".json,application/json"
          class="hidden"
          @change="onFilePicked"
        />
      </div>

      <div v-if="importIssues.length > 0" class="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3">
        <p class="text-sm font-medium text-danger">Problemas encontrados</p>
        <ul class="mt-2 list-disc space-y-1 pl-5 text-sm text-danger">
          <li v-for="issue in importIssues" :key="issue">{{ issue }}</li>
        </ul>
      </div>
    </section>

    <section class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div>
        <h2 class="text-base font-semibold text-text">CSV</h2>
        <p class="mt-1 text-sm text-text-muted">
          Exporta sesiones completadas para Excel en español (separador ;, coma decimal, UTF-8 con BOM).
        </p>
      </div>
      <BaseButton variant="secondary" :loading="busy === 'export-csv'" :disabled="busy !== null" @click="onExportCsv">
        Exportar CSV de sesiones
      </BaseButton>
    </section>

    <section class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div>
        <h2 class="text-base font-semibold text-text">Almacenamiento</h2>
        <p class="mt-1 text-sm text-text-muted">{{ storageLabel }}</p>
      </div>
      <BaseButton
        v-if="canPersist && storagePersisted === false"
        variant="secondary"
        :loading="busy === 'persist'"
        :disabled="busy !== null"
        @click="requestPersist"
      >
        Pedir almacenamiento persistente
      </BaseButton>
      <p v-else-if="!canPersist" class="text-sm text-text-muted">
        Este navegador no expone la opción de almacenamiento persistente.
      </p>
    </section>

    <section class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div>
        <h2 class="text-base font-semibold text-text">App</h2>
        <p class="mt-1 text-sm text-text-muted">Versión {{ pwa.snapshot.value.appVersion }}</p>
        <p class="mt-1 text-sm text-text-muted">{{ installStateLabel }}</p>
      </div>

      <BaseButton
        v-if="pwa.snapshot.value.canInstall"
        variant="secondary"
        :disabled="busy !== null || appUpdating"
        @click="installApp"
      >
        Instalar app
      </BaseButton>
      <p v-else-if="!pwa.snapshot.value.isStandalone" class="text-sm text-text-muted">
        Si no aparece el botón, abrí el menú del navegador y elegí “Instalar app” o “Agregar a pantalla principal”.
      </p>

      <div class="flex flex-col gap-2">
        <BaseButton
          variant="secondary"
          :loading="busy === 'check-update'"
          :disabled="busy !== null || appUpdating"
          @click="checkForUpdate"
        >
          Buscar actualización
        </BaseButton>

        <div
          v-if="pwa.snapshot.value.needRefresh"
          class="rounded-xl border border-border bg-surface-raised p-3"
        >
          <p class="text-sm text-text">Hay una actualización lista para instalar.</p>
          <p class="mt-1 text-sm text-text-muted">
            Si tenés una sesión en curso, se guarda antes de recargar.
          </p>
          <p
            v-if="updateError"
            class="mt-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
          >
            {{ updateError }}
          </p>
          <div class="mt-3">
            <BaseButton :loading="appUpdating" :disabled="appUpdating" @click="applyUpdateFromSettings">
              Actualizar ahora
            </BaseButton>
          </div>
        </div>

        <p v-if="pwa.snapshot.value.offlineReady" class="text-sm text-text-muted">
          La app ya está lista para funcionar sin conexión.
        </p>
      </div>
    </section>

    <ConfirmSheet
      :open="pendingImport !== null"
      title="Importar backup"
      :message="importMessage"
      confirm-label="Reemplazar datos"
      cancel-label="Cancelar"
      danger
      require-checkbox="Entiendo que se van a reemplazar los datos locales por este backup"
      @update:open="(value) => { if (!value) { pendingImport = null; pendingCounts = null; pendingHasActiveSession = false } }"
      @confirm="confirmImport"
    />
  </div>
</template>
