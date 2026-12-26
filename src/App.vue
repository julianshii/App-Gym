<script setup lang="ts">
import { RouterLink, RouterView, useRoute } from 'vue-router'
import PwaUpdateBanner from '@/components/ui/PwaUpdateBanner.vue'

const route = useRoute()

function isActive(to: string): boolean {
  if (to === '/') return route.path === '/' || route.path.startsWith('/sesion')
  return route.path.startsWith(to)
}

const items = [
  {
    to: '/',
    label: 'Entrenar',
    path: 'M4 9v6m-2-3h4m12-3v6m2-3h-4M8 6v12m8-12v12M8 12h8',
  },
  {
    to: '/rutinas',
    label: 'Rutinas',
    path: 'M7 4h10v16H7zM10 4V2h4v2M10 9h4M10 13h4M10 17h2',
  },
  {
    to: '/estadisticas',
    label: 'Stats',
    path: 'M4 20V10m5 10V5m5 15v-7m5 7V8',
  },
  {
    to: '/peso',
    label: 'Peso',
    path: 'M12 4a8 8 0 0 1 8 8v4a8 8 0 0 1-16 0v-4a8 8 0 0 1 8-8zm0 4v3l2 2',
  },
  {
    to: '/ajustes',
    label: 'Ajustes',
    path: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8-3l-2-1 1-2-2-2-2 1-1-2h-2l-1 2-2-1-2 2 1 2-2 1v2l2 1-1 2 2 2 2-1 1 2h2l1-2 2 1 2-2-1-2 2-1z',
  },
] as const
</script>

<template>
  <div class="min-h-svh bg-bg text-text">
    <main class="mx-auto w-full max-w-md px-safe pb-28 pt-safe">
      <PwaUpdateBanner />
      <RouterView />
    </main>

    <nav
      class="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur"
      aria-label="Navegación principal"
    >
      <div class="mx-auto grid w-full max-w-md grid-cols-5 pb-safe">
        <RouterLink
          v-for="item in items"
          :key="item.to"
          :to="item.to"
          class="flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-[10px] font-medium"
          :class="isActive(item.to) ? 'text-accent' : 'text-text-muted'"
          :aria-label="item.label"
          :aria-current="isActive(item.to) ? 'page' : undefined"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-6 w-6 shrink-0"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path :d="item.path" />
          </svg>
          <span class="w-full truncate text-center">{{ item.label }}</span>
        </RouterLink>
      </div>
    </nav>
  </div>
</template>
