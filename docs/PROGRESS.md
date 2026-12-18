# Progreso

## Fase 0 — Cimientos (completada)

### Qué se hizo

- Se fijaron en `package.json` las versiones aprobadas: Vue 3.5.48, Vite 8.4.4, TypeScript 6.0.3, vue-tsc 3.4.3, Pinia 4.1.1, Vue Router 5.7.5, Dexie 4.4.7, Chart.js 4.6.3, vue-chartjs 5.3.7, Tailwind CSS 4.3.5 con `@tailwindcss/vite` 4.3.5, vite-plugin-pwa 2.0.0, @vite-pwa/assets-generator 2.0.0, zod 4.6.7, Vitest 5.1.2, @vue/test-utils 2.6.0, happy-dom 21.0.4 y fake-indexeddb 6.2.9.
- Se agregó `@vue/devtools-api` 8.2.1 como peer obligatorio de Pinia 4.1.1, con aprobación previa.
- Tailwind v4 se integró como plugin de Vite: `@import "tailwindcss"`, `@theme inline`, tokens AMOLED y utilidades safe-area. No se creó `tailwind.config.js` ni configuración PostCSS.
- Vue Router usa `createWebHashHistory`. La ruta `/ui-demo` solo se registra cuando `import.meta.env.DEV`.
- Vitest corre con `happy-dom` y `tests/setup.ts` importa `fake-indexeddb/auto`.
- TypeScript quedó estricto (`strict`, `noUncheckedIndexedAccess`) con alias `@/*` apuntando a `src/*`. `tsconfig.json` es un proyecto real que incluye `src/` y `tests/`, no una solution config con `files: []`.
- Scripts: `dev`, `build`, `preview`, `test` y `check` (= `vue-tsc --noEmit && vitest run && vite build`).
- Se creó la estructura de carpetas de AGENTS.md. No se implementaron esquema Dexie, repositorios, servicios ni stores.
- Se implementaron `domain/numbers.ts` (`parseDecimal`, `formatNumber`, `roundToStep`), `domain/dates.ts` (`localDateISO`) y `domain/ids.ts` (`generateId` v4 con `crypto.randomUUID`, fallback con `getRandomValues` y último fallback `Math.random`), con 33 tests en total.
- Se implementaron los componentes UI base tipados: `BaseButton`, `NumberStepper`, `BottomSheet`, `ConfirmSheet`, `EmptyState`, `PageHeader` y `SegmentedControl`, con targets ≥48px.
- `useSheetHistory` preserva `history.state`, mantiene un stack de sheets, cierra con `popstate` antes de navegar, limpia al desmontar y ordena cierres de sheets apilados.
- `App.vue` tiene bottom nav fija de 5 secciones con SVG inline propios, `pb-safe` y `grid-cols-5`. Las 5 vistas y `/ui-demo` usan `EmptyState` real.
- `index.html` usa `lang="es-AR"`, `viewport-fit=cover`, `theme-color #000000` y título `GymTracker`.

### Decisiones

- TypeScript se mantiene en 6.0.3: se interpreta "últimas estables" como compatibles con el template oficial Vite + Vue y vue-tsc, sin forzar TS 7.x.
- Pinia 4.1.1 se conserva y `@vue/devtools-api` 8.2.1 se documenta como peer obligatorio.
- Tailwind v4 no usa archivo de configuración JS; los tokens viven en CSS.
- No se configura service worker, manifest ni assets PWA: queda para Fase 8.
- `overflow-x: clip` reemplaza a `hidden` para no romper `position: sticky` en fases futuras.
- `localDateISO(date: Date)` no tiene valor por defecto para mantener `domain/` puro.
- `parseDecimal` normaliza `-0` a `0`; `NumberStepper` mantiene un draft string y redondea incrementos según el step.

### Verificación

- `npm run check`: verde (vue-tsc, 33 tests y build).
- `npm run build`: verde por separado.
- Prueba temporal con errores de tipo en `src/` y `tests/`: `vue-tsc --noEmit` falló en ambos, confirmando que no hay chequeo falso. Los archivos temporales se eliminaron.
- `npm run dev`: levantó sin warnings (solo el banner de Vite).
- No hay imports de Dexie ni `db` en `components/`, `views/` ni `stores/`.
- No hay configuración de service worker ni `VitePWA()` en `vite.config.ts`.

### Deuda conocida

- No hay esquema Dexie, repositorios, servicios ni stores; son fases posteriores.
- La funcionalidad de negocio (sesiones, rutinas, estadísticas, peso) no está implementada; las vistas muestran estados vacíos reales.
- `docs/SPEC.md` continúa vacío; no se inventó contenido.
- `npm install` reportó avisos de deprecación de `glob` transitivo y 7 vulnerabilidades moderadas en dependencias de desarrollo; no se aplicó `npm audit fix --force` porque haría cambios rompientes.
- La verificación responsive se hizo por revisión de CSS/clases y build; conviene confirmar en el dispositivo Samsung Galaxy S24 durante QA manual.
