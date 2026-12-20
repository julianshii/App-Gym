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

## Fase 1 — Dominio puro y capa de datos (completada)

### Qué se hizo

- `src/domain/types.ts` define todos los tipos del modelo (`Exercise`, `LoadType`, `Routine`, `RoutineDay`, `RoutineDayExercise`, `WorkoutSession`, `SessionExercise`, `SetLog`, `SetType`, `BodyWeightLog`, `Settings`) con fechas de calendario `YYYY-MM-DD` (`CalendarDate`) y timestamps ISO (`IsoTimestamp`).
- Funciones puras en `src/domain/`: `load.ts` (`effectiveLoad`, `e1rm`, `relativeStrength`), `bodyWeight.ts` (`nearestBodyWeight`), `volume.ts` (`setVolume`, `sessionVolume`, `renumberSets`), `compare.ts` (`compareSets`), `prs.ts` (`findPRs`, `detectNewPRs`), `stats.ts` (`trend`, `movingAverageByDays`, `filterByRange`, `parseRange` de rango temporal, `parseRepRange`, `parseRirTarget`). `dates.ts` sumó `isCalendarDate`, `diffCalendarDays`, `compareCalendarDates`, `addCalendarDays` y `addCalendarMonths`.
- `src/data/db.ts` implementa el esquema Dexie v1; `src/data/repositories/ports.ts` define los ports; `src/data/repositories/dexie/` las implementaciones; `src/data/index.ts` expone `createRepositories()`/`repositories` para inyección.
- Operaciones multi-tabla en transacción: borrado en cascada de sesión/rutina/día, `deleteOrArchive` de ejercicios, `upsertByDate` de peso corporal y `deleteSampleData` con adopción.
- Tests: 179 en total, incluyendo integración con fake-indexeddb.

### Esquema Dexie v1 e índices

```ts
exercises:             'id, &nameKey',
routines:              'id, name',
routineDays:           'id, routineId, [routineId+order]',
routineDayExercises:   'id, routineDayId, exerciseId, [routineDayId+order]',
workoutSessions:       'id, date, status, [status+date]',
sessionExercises:      'id, sessionId, exerciseId, [sessionId+order]',
setLogs:               'id, sessionExerciseId, [sessionExerciseId+setType+setNumber]',
bodyWeightLogs:        'id, &date',
settings:              'key',
```

- `id`: primary key UUID en las 8 tablas de entidades; `settings` usa `key` como PK.
- `&nameKey`: nombre normalizado (trim + minúsculas) único entre ejercicios **activos**; al archivar se graba `nameKey = null` y Dexie no lo indexa, por lo que libera el nombre sin borrar historial. Se calcula dentro del repositorio Dexie (`exerciseNameKey`), no en el modelo de dominio.
- `name` en `routines`: listado/búsqueda; no único porque SPEC no lo exige.
- `routineId` y `[routineId+order]`: días de una rutina en orden y cascada.
- `routineDayId`, `exerciseId`, `[routineDayId+order]`: ejercicios ordenados por día, búsqueda inversa para borrar/archivar ejercicios y limpiar plantillas.
- `date`, `status`, `[status+date]` en `workoutSessions`: sesiones por fecha local, detección de `in_progress` e historial cronológico. `status` es string (no booleano).
- `sessionId`, `exerciseId`, `[sessionId+order]` en `sessionExercises`: ejercicios ordenados de la sesión, join para "última sesión completada por ejercicio" y detección de uso real de un ejercicio.
- `sessionExerciseId` y `[sessionExerciseId+setType+setNumber]` en `setLogs`: referencia "última vez" por `(setType, setNumber)`, volumen por ejercicio de sesión y renumeración. El compuesto **no es único** para permitir renumerar sin colisiones transitorias dentro de una transacción.
- `&date` en `bodyWeightLogs`: un registro por día calendario local.
- **Sin índices booleanos**: `isSample`, `archived` y `completed` se filtran en memoria (`listActive`, `deleteSampleData`, etc.).
- Toda operación multi-tabla usa `db.transaction('rw', tablaArray, work)`; cualquier cambio de esquema requiere bump de versión y migración.

### Decisiones

- Ante cualquier conflicto entre el prompt de la fase y `docs/SPEC.md`, prevalece SPEC (actualizada por el usuario): `compareSets` devuelve `better | same | worse | neutral`, con RIR ajustado si ambas series tienen RIR, clásico si alguna lo tiene en `null`, y comparación directa de asistencia/reps cuando no hay peso corporal o la carga efectiva es `<= 0` (direcciones opuestas → `neutral`).
- `e1rm` devuelve `{ value, lowPrecision } | null` (null con `load <= 0`, `reps <= 0`, RIR negativo o valores no finitos; `rir === null` se trata como 0 en modo `rir`). `relativeStrength` devuelve `number | null` con el mismo criterio.
- `setVolume` devuelve `number | null` (nunca 0 ni negativo): null para calentamientos, no completadas, datos faltantes y peso corporal con lastre sin `bodyWeightKg` o con carga efectiva `<= 0`. Usa `weight * reps * 2` en `por_mancuerna` y `effectiveLoad * reps` en `peso_corporal_mas_lastre`. `sessionVolume` devuelve `{ total, omittedSets }` y omite del conteo a calentamientos/incompletas.
- `findPRs(sets, mode = 'rir')`: `maxRepsAtWeight` agrupa por el `weight` **registrado** (no por carga efectiva). En asistencia/lastre negativo, un `weight` menos negativo es mayor (ej. `-15 > -20`). PRs de e1RM y tonelaje se omiten cuando la carga efectiva es `<= 0` o falta peso corporal en `peso_corporal_mas_lastre` (intencional por SPEC); los PRs de peso y reps máximas por peso sí se registran.
- `nameKey` se sincroniza automáticamente en `save`/`update` del repositorio Dexie; nunca se consulta `.where('nameKey').equals(null)`.
- `bodyWeightLogs.upsertByDate` preserva `id` y `createdAt` del registro existente para esa fecha.
- `addCalendarMonths` clampea al último día válido (`2026-03-31 - 1 mes = 2026-02-28`). Toda aritmética de fechas usa UTC para evitar desplazamientos por zona horaria.
- `getLastCompletedByExercise(exerciseId, excludeSessionId?)` deduplica `sessionIds` antes de `bulkGet` y ordena por fecha descendente.
- `SettingsRepository.getAll()` devuelve un `Settings` completo con defaults (`activeRoutineId: null`, `lastStatsRange: '1M'`, `restTimer: null`, `seedDismissed: false`, etc.), ignorando claves desconocidas; `set(key, null)` limpia el timer y `remove(key)` borra la fila.
- Los ports de `routines`, `routineDays` y `workoutSessions` **no exponen** `delete` crudo: declaran `deleteCascade`. `ExerciseRepository` tampoco expone `delete` crudo: solo `deleteOrArchive()`. En las implementaciones Dexie, los borrados crudos heredados se sobrescriben/delegan según corresponda.
- `deleteSampleData`: en una transacción, promueve a `isSample = false` ejercicios referenciados por sesiones reales o por plantillas/RDE reales conservados (y los padres rutina/día cuando corresponde). Borra en cascada sesiones sample y sus hijos; si un `sessionExercise`/`setLog`/`routineDayExercise` sample queda bajo un padre real conservado, lo promueve a `isSample=false` (nunca promueve `workoutSessions` sample). Guarda `seedDismissed = true`.
- `Settings` agrupa los valores de configuración; `SettingRow` (fila key-value) vive en `data/`, no en `domain/`.

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 166 tests, `vite build`).
- `grep -i dexie` sobre `src/`: solo aparece dentro de `src/data/`.
- `src/domain/*.ts` (no specs) importa únicamente módulos relativos de `domain/`; sin Vue, Dexie ni `Date.now()` directo.
- `src/data/db.ts` no contiene índices sobre campos booleanos.
- Tests de integración fake-indexeddb: CRUD, `nameKey` (archivar dos ejercicios, crear activo con nombre archivado, colisión ignorando mayúsculas), upsert por fecha, última sesión completada con dedupe/exclude, cascadas, `deleteOrArchive`, adopción selectiva de ejemplos y renumeración en transacción sin colisión de clave.

### Deuda conocida

- No se implementaron servicios ni stores de Fase 1: la UI sigue con estados vacíos reales.
- La restricción "una sola sesión `in_progress`" se aplicará en `services/` (Fase 3) mediante `getInProgress()` dentro de una transacción; no hay índice único parcial.
- PRs y estadísticas se derivan, nunca se guardan; su presentación en pantalla queda para Fase 5.
- El checkbox de aceptación de `docs/PROGRESS.md` se actualiza al cierre de cada fase; no se agregaron dependencias nuevas.

## Fase 2 — Catálogo de ejercicios y rutinas (completada)

### Qué se hizo

- Se agregaron `services/exercises.ts` y `services/routines.ts` para alinear validación, borrado/archivado, cascadas, duplicado y persistencia de borradores; `stores/exercisesStore.ts` y `stores/routinesStore.ts` orquestan la UI sin importar Dexie.
- `data/errors.ts` define `DuplicateExerciseNameError` sin dependencias de Dexie; el repositorio Dexie mapea `ConstraintError`/`BulkError` a ese error tipado y el servicio lo convierte en validación inline en español.
- `deleteOrArchive()` normaliza `order` 1..N de los días afectados al quitar un ejercicio de `routineDayExercises`; también se normalizan órdenes al guardar borradores de rutina y al reordenar en UI.
- `domain/labels.ts` centraliza etiquetas es-AR y ayudas breves de músculos, equipamiento y tipo de carga.
- UI nueva:
  - Catálogo con búsqueda, filtro por músculo principal, toggle “Mostrar archivados”, alta/edición en pantalla propia, archivados en solo lectura y borrado con `ConfirmSheet` que explica qué pasa con el historial.
  - `ExerciseFormFields` reutilizable con nombre único validado, secundarios sin duplicados ni músculo principal, equipamiento, tipo de carga con ayuda, chips `1,25` / `2,5` / `5` y descanso `60/90/120/180`.
  - Rutinas con CRUD de rutina/día, N días, reorden con botones ≥48px, duplicado de día/rutina, confirmación al descartar cambios y edición de ejercicios por día con `parseRepRange`, `parseRirTarget`, descanso opcional con ayuda “Hereda: X s” y nota rápida.
  - `ExercisePickerSheet` permite buscar/crear ejercicios dentro de un `BottomSheet` sobre el día, sin abandonar la vista ni perder el borrador.
  - Bottom nav marca “Rutinas” como activa en rutas `/rutinas/*` y `/ejercicios/*`.
- `deleteRoutine()` usa `deleteCascade` y limpia `settings.activeRoutineId` cuando coincide con la rutina borrada.
- Duplicado de rutina/día fuerza `isSample: false` en todas las copias.

### Decisiones

- Ante conflicto entre texto de fase y SPEC/aclaraciones, prevalecieron las aclaraciones: `parseRepRange` (no `parseRange`), `deleteOrArchive()` (no `delete` crudo), `deleteCascade` para rutinas/días y cero Dexie fuera de `src/data/`.
- `repRangeText` y `rirTargetText` son inputs `type="text"` (sin `inputmode="numeric"`) para permitir el guion en Android; `warmupSets`/`workingSets` siguen siendo numéricos porque no necesitan guion.
- Los incrementos se muestran con `formatNumber` es-AR y se validan con `parseDecimal`.
- `primaryMuscle` se excluye siempre de `secondaryMuscles` al guardar/validar.
- El borrador de rutina/día se mantiene en `routinesStore` al navegar entre `RoutineFormView` y `RoutineDayEditorView`; crear un ejercicio desde el selector ocurre en un sheet sobre el día para no abandonar el borrador.
- Ejercicios archivados se ocultan por defecto en catálogo/selectores; el toggle de catálogo los muestra solo para consulta, sin editar ni reactivar `nameKey`.

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 190 tests, `vite build`).
- Tests nuevos: `tests/data/phase2.catalog-routines.spec.ts` cubre la prueba obligatoria (rutina + sesión con snapshot, editar nombre/incremento/loadType, borrar día, snapshots byte a byte intactos) y archivado con `deleteOrArchive()`, reorden de `order`, sesión intacta y nombre liberado; `tests/services/exercises.spec.ts` cubre validaciones y unicidad; `tests/services/routines.spec.ts` cubre validación, reorden/normalización, duplicado y limpieza de `activeRoutineId`.
- `grep` de imports: no hay imports de Dexie ni `db` fuera de `src/data/`.
- No se usó `parseRange` en capas de UI/servicios para reps/RIR.
- Build sin warnings de dynamic import; lazy routes solo para vistas de formulario/editor.

### Deuda conocida

- La sesión en vivo, temporizador, estadísticas, peso, historial y backup siguen en estados vacíos o sin implementar (fases posteriores).
- QA táctil real en Galaxy S24 pendiente; la verificación responsive de esta fase es por estructura/clases y build.
- Algunos formularios usan inputs nativos en lugar de componentes reutilizables nuevos de Fase 0 (por ejemplo `select`/`checkbox`), con targets ≥48px; se puede refactorizar en QA sin cambiar comportamiento.
