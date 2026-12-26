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

## Fase 3A — Sesión de entrenamiento (completada)

### Qué se hizo

- Se agregaron `services/settings.ts`, `services/sessions.ts` y `services/sessionWriter.ts`.
- `startSession()` crea sesión `in_progress` con `localDateISO(new Date())`, snapshots del día/ejercicio (`nameSnapshot`, `loadTypeSnapshot`, `incrementSnapshot`, `restSecSnapshot`, nota) y series vacías precreadas por plantilla (`warmup`/`working`); si hay una sesión activa falla con `ActiveSessionExistsError` dentro de transacción.
- `saveSessionDraft()` reemplaza ejercicios/series de la sesión en una transacción (`workoutSessions`, `sessionExercises`, `setLogs`), preserva IDs/`createdAt`, renumera órdenes y conserva `restTimer`; borra los sets por `sessionExerciseId` deduplicados antes de reinsertar, de modo que quitar una serie del draft realmente la elimina de DB.
- Mutaciones estructurales de sesión: agregar/quitar/cambiar tipo de serie, agregar/reemplazar/quitar/reordenar ejercicio. El store serializa escrituras con `sessionWriter` (`AUTOSAVE_DEBOUNCE_MS = 250`, cola `chain`, pending draft, generación y `cancel(sessionId?)`) y hace `flush()` del draft actual ANTES de ejecutar `work()`, bloquea patches durante la mutación y recién habilita `schedule()` al recargar desde DB. `onError` del writer lleva al store a `saveState = 'error'` con `saveError` y banner visible “No se pudo guardar / Reintentar”, sin rejects silenciosos ni envenenamiento de `chain` tras `finish()`/`discard()` (`NoActiveSessionError` descarta `pending`).
- `finishSession()` solo completa si hay al menos una serie útil (`completed === true && reps > 0`): borra series inválidas/no completadas, borra ejercicios sin series útiles, renumera `order`/`setNumber`, marca `completed` + `endedAt` y limpia `settings.restTimer` en transacción. Si no hay series útiles devuelve `{ kind: 'empty' }` y la UI ofrece “Seguir entrenando” o “Descartar sesión”.
- `discardSession()` cancela debounce pendiente, borra la sesión en cascada y limpia `settings.restTimer`.
- Sync opcional con plantilla: solo si la sesión viene de un día existente; una sola hoja `TemplateSyncSheet` con “Solo esta sesión” (default), “También en la rutina” o “Cancelar”. “Cancelar” no aplica cambios. `applySessionAction()` ejecuta la mutación de sesión + sync opcional en UNA transacción (si falla el sync, la sesión tampoco cambia). `applyTemplateSync()` valida `assertInProgress` y que el ejercicio de `add`/`replace` exista y no esté archivado; `add` inserta al final de la plantilla (`max(order) + 1`), `replace`/`remove` afectan una sola fila objetivo (por orden/ocurrencia) y `reorder` conserva objetivos/notas.
- UI: `TrainView` muestra “Retomar sesión” si hay una en curso; si no, rutina activa con días para iniciar, selector para cambiar/guardar rutina activa y acción de sesión libre. `SessionView` permite editar peso/reps/RIR/notas, completar series, agregar/quitar/reordenar/reemplazar ejercicios y agregar/eliminar series por tipo.
- `SetRow` usa layout apilado apto para 360px: targets `min-h-12`, `inputmode="decimal"` para peso (con chips `Asistido (−)` / `Lastre (+)` en `peso_corporal_mas_lastre`, manteniendo pegado de negativos como `"-12,5"`), `inputmode="numeric"` para reps, RIR rápido `0–5` + “—”, chip de tipo y checkbox grande “Hecha”. `SessionExerciseCard` usa `grid-cols-2` con `min-w-0`/wrap para evitar clipping horizontal a 360px.
- `NumberStepper` acepta `inputmode` configurable y permite negativos (`min = -Infinity`) para `peso_corporal_mas_lastre`; `parseDecimal` ya acepta coma decimal.
- `SessionView` registra `visibilitychange` (solo cuando hidden) y `pagehide` de forma síncrona en `onMounted` con flag `disposed`, y `onBeforeRouteLeave` para flush; listeners se limpian en `onUnmounted`. El `ConfirmSheet` de finalización avisa cuántas series con datos sin marcar como hechas se descartarán.
- Se eliminó `describeAction()` y `loadTypeLabel()` duplicado; las etiquetas de carga vienen de `LOAD_TYPE_LABELS` (`domain/labels.ts`). Llamadas fire-and-forget en `TrainView`/`SessionView` usan `.catch(() => undefined)` para evitar unhandled rejections.
- `App.vue` mantiene activa la pestaña Entrenar en `/` y `/sesion`; `RoutinesView` permite activar rutina y muestra badge “Activa”.

### Decisiones

- El autosave guarda el draft completo (reemplazo transaccional) para mantener una sola fuente de verdad simple; las mutaciones estructurales se serializan con `runExclusive()` y recargan el detalle desde DB.
- `finishSession` conserva únicamente series `isUsefulSet` (`completed === true && reps > 0`): las `completed = false` con datos cargados se descartan y el diálogo de finalización lo advierte con el conteo (alineado con `docs/SPEC.md`).
- `flushActiveSession()` se exporta desde `stores/sessionStore.ts` como no-op seguro para uso futuro (Fase 8) antes de recargar por actualización del SW.
- La rutina activa se infiere al cargar Ajustes/Entrenar: si falta o apunta a rutina inexistente se limpia; si no hay activa y existen rutinas, se selecciona la primera y se persiste.
- Para sesiones libres o ejercicios agregados manualmente se crea 1 serie `working` vacía; para ejercicios provenientes de plantilla se usan `warmupSets`/`workingSets` del día.
- El sync a plantilla usa defaults de rutina solo al crear/reemplazar filas (`warmupSets 0`, `workingSets 3`, `8-10`, `RIR 1-2`, descanso heredado/`null`, nota vacía); no pisa objetivos de filas existentes.
- No se implementó temporizador de descanso UI ni referencia “última vez” en esta fase (queda para Fase 3B).

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 222 tests, `vite build`).
- Greps: sin imports de Dexie/`db` fuera de `src/data/`; sin `crypto.randomUUID()` directo fuera de `domain/ids.ts`; sin `toISOString().slice(...)` para fechas de calendario.
- Tests cubren: inicio desde rutina con snapshots/series, bloqueo de segunda sesión activa, carrera de inicio, preservación de IDs/autosave/rest timer, borrado real de sets quitados del draft, renumeración por tipo, finish útil con limpieza/renumeración de `order` y `setNumber` + `restTimer` limpio, finish vacío sin completar, discard, writer (pending tras fallo + `retrySave()` con `chain` viva, `NoActiveSessionError` sin envenenar, debounce tardío tras mutate/finish/discard), `applyTemplateSync` (add al final, replace de una sola fila, reorder conservando objetivos, remove, rechazo si no `in_progress` o ejercicio archivado), `applySessionAction` atómico, stores (dirty flush, bloqueo de patches durante mutación, error visible de autoguardado + reintento, `flushActiveSession()`, atomicidad, `completedAt` ISO/null, finish abortado ante error, selección de rutina activa), `SetRow` (RIR 0 por selector, `"-12,5"` → `-12.5`, chips de signo, `inputmode`, toggle “Hecha”, targets ≥48px) y `TrainView`.

### Deuda conocida

- Falta Fase 3B: referencia “última vez”, temporizador de descanso completo, badges/PR en sesión y UX de sesión más rica.
- `saveSessionDraft()` hace reemplazo completo de sets/ejercicios (simple y seguro, pero más escrituras que un patch fino).
- La vista de sesión no muestra historial de sesiones previas ni edición de sesiones completadas.
- QA táctil real en Galaxy S24 pendiente (360×780 / 412×915) para validar confort de carga con una mano.

## Fase 3B — Referencia "última vez", autocompletado y badges de sobrecarga (completada)

### Qué se hizo

- `src/domain/dates.ts` (+ `dates.spec.ts`): `formatCalendarDate` (meses cortos es-AR `ene..dic` reusando `parseParts`, sin `new Date(dateStr)`) y `formatRelativeCalendarDate(refDate, currentDate)` (`diff < 0` o inválida → fallback a `formatCalendarDate`).
- `src/domain/labels.ts`: `COMPARISON_LABELS` (`better: 'Mejoró' ↑`, `same: 'Igual' =`, `worse: 'Bajó' ↓`, `neutral: 'Sin comparar' –`) con clases de alto contraste existentes en `style.css`.
- `src/services/sessionReference.ts`:
  - `resolveSessionBodyWeightKg(date, repos)` para resolver el peso corporal más cercano una sola vez por sesión.
  - `getLastTimeReference(exerciseId, activeSessionId, repos)` reusando `getLastCompletedByExercise` e `isUsefulSet`, tomando la primera ocurrencia por `order` ascendente (desempate por `id`) e incluyendo `loadTypeSnapshot` (sin `bodyWeightKg` duplicado ni fallback interno a `listDescending()`).
  - `matchSetReference` por coincidencia estricta `(setType, setNumber)`.
  - `compareWithReference` delegando a `compareSets(current, previous, { loadType, bodyWeightKg })`, devolviendo `'neutral'` si falta referencia, si `!isUsefulSet(current)` o si `reference.loadTypeSnapshot !== loadType`.
  - `formatSetReferenceText` mostrando `" kg"` de forma consistente en todos los valores numéricos (ej. `"80 kg × 10 @ RIR 2"`, `"22,5 kg × 8 @ RIR 1"`, `"-15 kg × 8 @ RIR —"`), `"PC"` cuando `weight === null` en `peso_corporal_mas_lastre`, `"—"` si `weight === null` en otro tipo y `"—"` cuando `rir === null` (nunca `"null"`).
- `src/stores/sessionStore.ts`:
  - Estado `references`, `loadingReferences`, `bodyWeightKg` y seguimiento no reactivo por instancia (`WeakMap` con `generation` e `inflight`), con `resetReferences()` en `loadActive()`, `start()`, `finish()` completado y `discard()`.
  - `bodyWeightKg` resuelto una sola vez en `loadActive()` y `start()`.
  - `loadReference(exerciseId)` con dedupe `inflight` y guard de `sessionId` + `generation` para descartar resultados obsoletos si cambia la sesión activa durante el `await`.
  - Getter reactivo `setViews` con `reference`, `referenceText`, `comparison`, `relativeDate`, `exactDate`, `loadTypeChanged` y `canAutocomplete` (`false` si falta referencia, si `loadTypeSnapshot` difiere, si `set.completed === true`, o si `weight/reps/rir` ya coinciden incluyendo `null === null`).
  - `autocompleteSet` y `autocompleteExercise` (un solo batch + un único `scheduleSave()`, respetando `mutating`, sin crear ni borrar series, dejando `completed: false` / `completedAt: null` y sin pisar series completadas).
- UI:
  - `SetRow.vue`: sub-fila de referencia con `flex-wrap` + `min-w-0`, `"Otro tipo de carga"` cuando cambia el `loadTypeSnapshot`, badge accesible (ícono + texto + `aria-label`) y botón `"Copiar"` (`min-h-12`, disabled si `!canAutocomplete`).
  - `SessionExerciseCard.vue`: encabezado `"Última vez: ..."` / `"Sin referencia"`, aviso `"Otro tipo de carga"` si difiere `loadTypeSnapshot`, botón `"Copiar todas las anteriores"` (`min-h-12`, disabled sin coincidencias editables).
  - `SessionView.vue`: `watch` sobre clave primitiva (`${sessionId}|${exerciseIdsKey}`) con `exerciseId` únicos ordenados unidos por `,`.
- Tests nuevos y ampliados: `src/domain/dates.spec.ts`, `tests/services/sessionReference.spec.ts`, `tests/stores/sessionStore.spec.ts`, `tests/components/SetRow.spec.ts` y `tests/components/SessionExerciseCard.spec.ts`.

### Decisiones

- Se eliminó `bodyWeightKg` de `LastTimeReference` para evitar dos fuentes de verdad: el store lo resuelve una sola vez vía `resolveSessionBodyWeightKg` y lo pasa explícito a `compareWithReference`.
- `formatSetReferenceText` incluye `" kg"` en todos los pesos numéricos (no solo en `peso_corporal_mas_lastre`) para evitar ambigüedad visual.
- El tracking `inflight`/`generation` vive en un `WeakMap` sobre `toRaw(this)` para aislar instancias de Pinia en tests sin envolver `Promise`s en proxies reactivos.
- Ante `loadTypeSnapshot` distinto entre la referencia y el ejercicio actual, `comparison` queda en `'neutral'`, `canAutocomplete` en `false` y la UI muestra `"Otro tipo de carga"`.
- Alcance estricto respetado: cero código de Fase 3C (`services/platform/`, `settings.restTimer`, timer por timestamps, Wake Lock, alertas, resumen, `navigator.*`, `setInterval`).

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 20 archivos / 241 tests, `vite build` en 837 ms).
- Greps de reglas duras: sin Dexie/`db` fuera de `src/data/`; sin `crypto.randomUUID()` fuera de `domain/ids.ts`; sin `toISOString().slice`; sin `navigator.*`; sin `setInterval`.

### Deuda conocida

- Falta Fase 3C: `services/platform/`, temporizador de descanso por timestamps (`settings.restTimer`), Wake Lock, alertas y pantalla de resumen.
- QA táctil real en Galaxy S24 (360×780 / 412×915) pendiente para validar en dispositivo que el wrap de `SetRow` y `SessionExerciseCard` resulte cómodo con una mano.

## Fase 3C — Temporizador, Wake Lock, cronómetro y resumen (completada)

### Qué se hizo

- `src/services/platform/` (`types.ts`, `web.ts`, `index.ts`):
  - `PlatformAdapter` con `capabilities: { vibration, wakeLock, backgroundAlerts, share }`, `vibrate`, `keepAwake`, `scheduleRestNotification`, `cancelRestNotification` y `saveOrShareFile`.
  - `WebPlatform` aísla todas las APIs de navegador (`navigator.vibrate`, `navigator.wakeLock`, `navigator.share`/`canShare`, `Notification`) con `backgroundAlerts: false` en web, fallback a descarga `<a download>` cuando `share` no está disponible, manejo de `AbortError` y degradación limpia sin crashear.
- `src/composables/useRestTimer.ts`:
  - Persistido en `settings.restTimer` (`{ startedAt, endsAt, durationSec, sessionExerciseId }`), sin acoplarse a `sessionWriter`, `mutating` ni `saveState`.
  - Siempre deriva `remainingMs = Math.max(0, Date.parse(endsAt) - now())`; el `setInterval` (~250 ms) solo repinta mientras el documento está visible y se limpia en `hidden` / `onUnmounted`.
  - Acciones: `start`, `adjust` (`+15 s` / `−15 s`), `setDuration`, `restart`, `cancel`, `restore` y `dismissFinished`.
  - Si vence en primer plano vibra vía `PlatformAdapter` y muestra `"Descanso terminado"`; si vence en segundo plano o tras recarga (`restore` / `visibilitychange`), limpia `settings.restTimer`, cancela notificación y avisa sin vibrar de golpe ni entrar en loop.
- `src/composables/useWakeLock.ts`:
  - Usa exclusivamente `PlatformAdapter.keepAwake()`, re-adquiere al volver a `visible` si `enabled`, libera al desactivar o desmontar, maneja rechazos mostrando error visible y protege contra race conditions (libera sentinels tardíos si se desactivó durante el `await`).
- `src/composables/useSessionClock.ts`:
  - Cronómetro total desde `startedAt` (`mm:ss` / `hh:mm:ss`), indicador sutil `"Más de 60 min"` al superar 60 minutos, recalcula en `visibilitychange` y pausa el tick en `hidden`.
- `src/services/sessionSummary.ts`:
  - `buildSessionSummary` reusa `sessionVolume`, `setVolume`, `detectNewPRs` (`findPRs`) y `nearestBodyWeight` de `src/domain/`, sin duplicar fórmulas.
  - Calcula duración, series completadas, tonelaje total (con aclaración `"cuenta 2 mancuernas"` cuando aplica y conteo de series omitidas), nuevos PRs contra sesiones completadas previas (respetando omisión intencional de e1RM/tonelaje en asistidos sin peso corporal o carga efectiva `<= 0`).
  - `upsertTodayBodyWeight` valida rango `20–500 kg` y hace `upsertByDate`.
  - `formatSummaryShareText` arma el texto plano es-AR para compartir vía `PlatformAdapter.saveOrShareFile`.
- UI:
  - `RestTimerBar.vue`: barra compacta con acciones `+15 s` / `−15 s` / `Editar` / `Reiniciar` / `Cancelar`, aviso honesto de `backgroundAlerts === false` en web y estado `"Descanso terminado"`.
  - `SessionView.vue`: cronómetro general + aviso `> 60 min`, toggle Wake Lock, `RestTimerBar`, arranque automático del descanso al completar una serie, `restTimer.restore()` al montar, limpieza de Wake Lock/timer al finalizar o descartar y redirección a `/sesion/resumen/:id`.
  - `SessionExerciseCard.vue`: notas de ejercicio guardadas en `@input` (autoguardado inmediato al escribir, igual que notas de sesión).
  - `SessionSummaryView.vue` (ruta `/sesion/resumen/:id`, pestaña Entrenar activa en `/sesion*`): resumen post-sesión, lista vertical de nuevos PRs, campo opcional `"Peso corporal de hoy"` y botón opcional `"Compartir resumen"` (cuando `platform.capabilities.share` es `true`).
- Tests nuevos: `tests/services/platform.spec.ts`, `tests/composables/useRestTimer.spec.ts`, `tests/composables/useWakeLock.spec.ts`, `tests/composables/useSessionClock.spec.ts` y `tests/services/sessionSummary.spec.ts`.

### Decisiones

- `UseRestTimerOptions.repos` se estrechó a `Pick<Repositories, 'settings'>` para inyectar un mock tipado en tests con fake timers sin bloquear `fake-indexeddb` ni usar `as unknown as`.
- Al finalizar o descartar sesión se reutiliza la limpieza de `settings.restTimer = null` de Fase 3A y, además, la vista llama `wakeLock.disable()` y `restTimer.cancel()` **solo tras** éxito de `finish()`/`discard()` para cancelar notificaciones locales y no perder el timer ante un fallo.
- `backgroundAlerts` se expone siempre como `false` en `WebPlatform` (las notificaciones locales via `setTimeout` solo funcionan mientras la pestaña vive).

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 25 archivos / 267 tests, `vite build` en 829 ms).
- Greps de reglas duras: sin Dexie/`db` fuera de `src/data/`; sin `navigator.*` fuera de `src/services/platform/`; sin `crypto.randomUUID()` fuera de `domain/ids.ts`; sin `toISOString().slice`; sin `as unknown as`.

### Ajustes de revisión senior (post-3C)

- `sessionSummary.ts`:
  - `buildSessionSummary` devuelve `null` si `session.status !== 'completed'`.
  - Excluye sesiones posteriores (`prev.date < session.date`, o misma fecha con `endedAt ?? startedAt` anterior).
  - Agrupa y compara PRs por `(exerciseId, loadTypeSnapshot)` sin romper `src/domain/prs.ts`, evitando falsos PRs u ocultamiento al cambiar el tipo de carga.
- `useRestTimer.ts` + `SessionView.vue`:
  - `opId` monotónico + cola `persistChain` serializada; `stopPendingWrites()` corta y espera escrituras en vuelo antes de `session.finish()` / `session.discard()`, y `cancel()`/`dispose()` invalidan ops pendientes antes de `persistTimer` y `scheduleRestNotification`.
  - `restore(isValidExerciseId?)` limpia en silencio timers huérfanos cuyo `sessionExerciseId` no pertenece a la sesión activa.
- `RestTimerBar.vue`: `sticky top-2 z-30` compacto y editor de duración en `BottomSheet` (soporte botón atrás en Android).
- `SessionSummaryView.vue`: etiqueta `Peso corporal (${formatCalendarDate(summary.session.date)})` para sesiones que cruzan medianoche.
- `services/platform/web.ts` + `useWakeLock.ts`: detección duck-typed de `AbortError`, fallback a `navigator.share({ title, text })` cuando `canShare({ files })` es `false` para texto plano, y callback opcional `onRelease` sobre el `WakeLockSentinel` (con `removeEventListener` al liberar).
- `SessionExerciseCard.vue`: eliminado el `<p>` duplicado encima del `<input>` de nota.
- Tests ampliados en `useRestTimer.spec.ts` (+3), `sessionSummary.spec.ts` (+3), `platform.spec.ts` (+1) y `useWakeLock.spec.ts` (+1).

### Deuda conocida

- Alertas de descanso garantizadas con pantalla bloqueada quedan para Fase 10 (Capacitor + notificaciones nativas).
- QA real en Samsung Galaxy S24 pendiente para verificar Wake Lock, vibración, recarga con descanso en curso y ergonomía a una mano.

## Fase 4 — Peso corporal (completada)

### Qué se hizo

- `src/domain/dates.ts` (+ `dates.spec.ts`): se agregó `formatShortCalendarDate` (ej. `"10 ene"`, `"1 dic"`) reutilizando `parseParts` y `SHORT_MONTHS_ES_AR` para ticks compactos en el eje X a 360px.
- `src/services/bodyWeight.ts`:
  - `validateBodyWeightInput` (`20–500 kg`, fecha válida, bloqueo de fecha futura con `today` explícito, nota opcional hasta 140 caracteres).
  - `upsertBodyWeight` (transaccional, preserva `id`/`createdAt`, preserva `existing.note` solo cuando `note === undefined` y guarda `''` cuando llega explícita, marca `isSample: false`), `deleteBodyWeight`, `listBodyWeightLogs`, `getBodyWeightByDate`.
  - `buildBodyWeightChartData(logs, range, today)`: ordena ascendente, calcula `movingAverageByDays(allPoints, 7)` sobre el histórico completo **antes** de filtrar por rango con `filterByRange` (no pierde registros previos al corte), y deriva `stats` (`count`, `min`, `max`, `delta`, `deltaPct`; con 1 punto deja `delta`/`deltaPct` en `null`).
- `src/services/sessionSummary.ts`: `upsertTodayBodyWeight` ahora delega en `upsertBodyWeight`, eliminando validación duplicada y corrigiendo el bug que pisaba notas existentes con `''`.
- `src/composables/useChartTheme.ts`: lee los tokens reales `--app-*` de `src/style.css` vía `getComputedStyle(document.documentElement)` con fallbacks seguros para SSR/`happy-dom`.
- `src/components/charts/TimeSeriesChart.vue`: wrapper genérico reutilizable para Fase 5 sobre `Line` de `vue-chartjs`:
  - Tree-shaking estricto (`LinearScale`, `PointElement`, `LineElement`, `Tooltip`, `Legend`; sin `CategoryScale`).
  - Escala X `LinearScale` en días calendario desde `originDate` compartido, con padding simétrico `±1` día cuando hay 1 solo punto (`stepSize: 1`) y sin etiquetas duplicadas.
  - `interaction: { mode: 'nearest', axis: 'x', intersect: false }`, `animation: false`, `maintainAspectRatio: false`, `computed` reactivos para `chartData`/`chartOptions` y evento `select-point`.
- `src/stores/bodyWeightStore.ts`: estado en memoria para `range` (default `'1M'`) y `showMovingAvg` (default `true`), sin tocar `Settings`.
- `src/components/ui/SegmentedControl.vue`: ajuste menor (`whitespace-nowrap px-1`) para legibilidad de las 5 opciones a 360px.
- UI de peso corporal:
  - `src/components/weight/BodyWeightForm.vue`: `NumberStepper` paso `0,1` sin `:min`/`:max` (evita clampeo silencioso en `15`/`600`), precarga último peso si no hay registro en la fecha elegida (vacío si no hay registros), cambia a `"Actualizar"` y precarga peso+nota en fechas existentes, limpia `note` al pasar a una fecha sin registro, `<input type="date" :max="today">` y `scrollIntoView` expuesto.
  - `src/components/weight/BodyWeightList.vue`: lista vertical sin scroll horizontal con fecha, peso (`formatNumber`), nota y botones `Editar` / `Borrar` (`min-h-12`).
  - `src/views/WeightView.vue`: subtítulo con `formatRelativeCalendarDate`, `SegmentedControl` a ancho completo (`328 px`), toggle `"Media 7 d"`, stats en `grid-cols-3` con `%` en segunda línea `text-xs` y `—` con 1 punto, estados vacío/rango vacío/1 punto y `ConfirmSheet` para borrado.
- Tests nuevos y ampliados: `tests/services/bodyWeight.spec.ts`, `tests/components/BodyWeightForm.spec.ts`, `tests/services/sessionSummary.spec.ts` (preservación de nota) y `src/domain/dates.spec.ts` (`formatShortCalendarDate`).

### Decisiones

- Se implementó Fase 4 antes de Fases 6 y 8 por pedido explícito del usuario; no tiene dependencias técnicas con ellas.
- Se usó `LinearScale` en días calendario en `TimeSeriesChart` para representar huecos reales sin agregar adapters de fechas.
- No se modificó el esquema Dexie ni `Settings`; `range` y `showMovingAvg` viven en memoria en `bodyWeightStore`.
- `NumberStepper` no recibe `min`/`max` en el formulario de peso para que los valores fuera de `20–500 kg` no se clampeen silenciosamente y muestren error inline.

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 27 archivos / 287 tests, `vite build` en 957 ms).
- Greps de reglas duras: sin Dexie/`db` fuera de `src/data/`; sin `navigator.*` fuera de `src/services/platform/`; sin `crypto.randomUUID()` en código productivo fuera de `src/domain/ids.ts`; sin `toISOString().slice`; sin `CategoryScale`; sin `as unknown as`.

### Deuda conocida

- El `grid-cols-3`, el `SegmentedControl` y la legibilidad del gráfico/tooltip táctil requieren QA visual real en Samsung Galaxy S24 (360×780 / 412×915).
- Fases pendientes del roadmap: Fase 5 (Estadísticas/fuerza relativa/PRs), Fase 6 (Historial y backup JSON/CSV), Fase 7 (Seed opcional), Fase 8 (PWA offline/Vercel) y Fase 9/10 opcionales.

## Fase 5 — Estadísticas, fuerza relativa y PRs (completada)

### Qué se hizo

- `src/services/statsService.ts`:
  - `listExercisesWithHistory(repos)` lista solo ejercicios con sesiones `completed` y al menos una serie efectiva completada, ordenados por fecha más reciente, con `loadTypes` ordenados por recencia y respetando archivados/nombres snapshot.
  - `loadExerciseStats(options)` deriva todo desde `setLogs` sin guardar PRs: separa por `loadTypeSnapshot` (default el más reciente), usa `nearestBodyWeight`, `effectiveLoad`, `e1rm`, `relativeStrength`, `findPRs`, `sessionVolume`, `filterByRange` y `trend`.
  - PRs calculados sobre el histórico completo de `(exerciseId, loadTypeSnapshot)` (no filtrados por rango); `maxRepsAtWeight` ordenado descendente por peso registrado (`-15` arriba de `-20`), con peso y reps preservados aunque falte BW o la carga efectiva sea `<= 0`.
  - Expone `lowPrecisionCount`, `missingRirSetsCount`, `omittedMissingBwSets`, `omittedNonPositiveSets`, `totalVolumeOmittedSets`, `staleBodyWeightInfo`, `hasSampleData`, `hasBodyWeightLogs`, `hasDumbbellNote`, `relativeStrengthDeltaPct` y metadatos por punto para e1RM, fuerza relativa y tonelaje.
- `src/stores/statsStore.ts`: estado de UI y orquestación con `requestSeqMap = new WeakMap<object, number>()` + `nextRequestId`/`isLatestRequest` para descartar resultados de carreras async; persiste `lastStatsExerciseId` y `lastStatsRange` vía `settings.set` (sin pisar `restTimer`), con recuperación de valores inválidos.
- Gráficos reutilizables:
  - `src/components/charts/timeSeriesUtils.ts` centraliza `prepareTimeSeries`, `buildLinearXScale`, `buildLinearYScale` y `buildBaseTooltipOptions` tipados (`ScaleOptions<'linear'>`, `TooltipItem<'line' | 'bar'>`, `TimeSeriesTooltipOptions`); eje X `precision: 0`, `stepSize: 1` y padding `±1` día con 1 solo punto.
  - `src/components/charts/TimeSeriesChart.vue`: `excludeFromTooltip` filtra el dataset superpuesto en tooltip y `onClick`; tree-shaking estricto sin `CategoryScale`.
  - `src/components/charts/TimeSeriesBarChart.vue`: usa `BarController`, `BarElement`, `LinearScale`, `Tooltip`, `Legend`; `ChartData<'bar', BarDataPoint[]>` con `BarDataPoint = { x: number; y: number }`, padding `±1` día y ticks enteros para una sola barra.
- UI de estadísticas:
  - `src/views/StatsView.vue`: selector de ejercicio con historial, rangos `1M/3M/6M/1A/Todo`, selector de tipo de carga cuando hay más de uno, toggle e1RM `Ajustado por RIR`/`Clásico`, tendencia con `TrendHelpSheet`, fuerza relativa (`× BW` + `%` en rango), curva e1RM con superposición triangular de `lowPrecision`, barras de tonelaje, detalles de punto seleccionado, avisos de BW faltante/stale (`>14 días`), carga efectiva `<=0`, RIR faltante, series omitidas y datos de ejemplo, y atajo a `/peso`.
  - `src/components/stats/PrCard.vue`: PRs de peso / mayor peso o menor asistencia, e1RM (con modo visible), volumen en serie y lista vertical de `maxRepsAtWeight` (8 filas + `"Ver todos (N)"`), con etiqueta compacta del tipo de carga y avisos de omisiones.
  - `src/components/stats/StatsExercisePickerSheet.vue` (búsqueda sobre ejercicios con historial) y `src/components/stats/TrendHelpSheet.vue` (regresión lineal sobre mejor e1RM por día, mínimo 3 días, umbral `±1%`).
  - `src/domain/labels.ts`: `LOAD_TYPE_SHORT_LABELS` (`Total`, `Mancuerna`, `PC + lastre`) para pantallas de 360px, sin reemplazar `LOAD_TYPE_LABELS`.
- Tests: ampliados `tests/services/statsService.spec.ts` (fórmulas exactas rir/clásico, PRs históricos fuera de rango, separación por `loadTypeSnapshot`, BW/negative lastre, `relativeStrengthDeltaPct`, `usedZeroRirFallback`, `trend insufficient`, sample flags y omisiones) y creados `tests/stores/statsStore.spec.ts` y `tests/components/PrCard.spec.ts`.

### Decisiones

- Los PRs se derivan del histórico completo del `loadTypeSnapshot` activo; el rango solo acota las curvas, force relativa, tendencia y tonelaje.
- `hasSampleData` considera sesión, `sessionExercise`, `setLog` y `bodyWeightLog` realmente usados en el cálculo.
- `staleBodyWeightInfo` se reporta para `peso_corporal_mas_lastre` o cuando se usó BW en el cálculo; se elige la pesada más antigua (`diffDays` mayor) dentro del rango.
- El dataset superpuesto de `lowPrecision` usa `excludeFromTooltip: true` y `onClick` lo ignora, de modo que el tooltip/tap siempre cae en el punto real de e1RM.
- `SettingsRepository.set` es por clave individual; el store escribe solo `lastStatsExerciseId`/`lastStatsRange`, preservando `restTimer`.
- Las etiquetas compactas de carga viven en `domain/labels.ts` para no duplicarlas en `StatsView` y `PrCard`.

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 30 archivos / 327 tests, `vite build`).
- Greps de reglas duras: sin imports de Dexie/`db` fuera de `src/data/`; sin `navigator.*` fuera de `src/services/platform/`; sin `crypto.randomUUID()` en código productivo fuera de `src/domain/ids.ts`; sin `toISOString().slice`; sin `CategoryScale`; sin `as unknown as`, `@ts-ignore` ni `any`.
- No se agregaron dependencias nuevas ni se hicieron commits; cambios listos en el workspace.

### Deuda conocida

- QA visual/táctil real en Samsung Galaxy S24 (360×780 / 412×915) para validar tooltips, leyenda compacta y targets de los filtros de estadísticas.
- El chunk principal de Vite supera el aviso de 500 kB por import estático de vistas; no se particionó para no adelantar optimizaciones de Fase 8.
- Fases pendientes del roadmap: Fase 6 (Historial y backup JSON/CSV), Fase 7 (Seed opcional), Fase 8 (PWA offline/Vercel) y Fase 9/10 opcionales.

## Fase 6 — Historial y backup (completada)

### Qué se hizo

- `src/services/platform/*`: `saveOrShareFile` retorna `FileShareResult` (`shared` | `downloaded` | `cancelled`); se agregó `isStoragePersisted()`/`requestPersistentStorage()` con degradación segura si `navigator.storage` no existe o falla. `main.ts` solicita persistencia al arrancar con `void platform.requestPersistentStorage()` (sin romper inicio).
- `src/components/ui/ConfirmSheet.vue`: prop opcional `requireCheckbox` (un solo sheet destructivo), bloqueo de confirmación hasta tildar y reset al cerrar.
- `src/domain/labels.ts`: `SET_TYPE_LABELS` compartido.
- `src/data/backup.ts` + ports/repos Dexie: `BackupTables`/`TypedSettingRow`/`BACKUP_TABLE_NAMES` (9 tablas; `settings` sin `restTimer`, `exercises` sin `nameKey`). `snapshotTables()` excluye `restTimer` y quita `nameKey`; `restoreTables()` ejecuta `clear()` + `bulkPut` en una sola transacción `rw` sobre las 9 tablas y recalcula `exerciseNameKey`.
- `src/services/backup.ts`: validación Zod (`z.uuid()`, `z.iso.date()`, `z.iso.datetime()`, enums, `z.discriminatedUnion('key')` con `lastBackupAt`), `APP_ID`/`BACKUP_SCHEMA_VERSION=1`, mensaje claro para versión no soportada, validación previa en seco, IDs únicos, `nameKey` activo derivado único, `bodyWeightLogs.date`/`settings.key` únicos, máximo una sesión `in_progress`, FKs estrictas (`routineDays.routineId`, `routineDayExercises.{routineDayId,exerciseId}`, `sessionExercises.{sessionId,exerciseId}`, `setLogs.sessionExerciseId`, `settings.activeRoutineId/lastStatsExerciseId` activos válidos). `workoutSessions.dayId` se valida solo como UUID nullable (sin FK estricta, ver hallazgo). `sanitizeBackupPreferences()` nulifica `activeRoutineId`/`lastStatsExerciseId` huérfanos al parsear/importar. Export JSON solo actualiza `lastBackupAt` si el resultado no es `cancelled`; import reemplaza todo atómicamente.
- CSV sesiones (`buildSessionsCsv`/`exportSessionsCsv`): UTF-8 con BOM, separador `;`, CRLF, coma decimal sin separador de miles, escape RFC 4180, `SET_TYPE_LABELS`, `setVolume` recalculado, `nearestBodyWeight`, `Sí/No` para completada.
- `src/services/history.ts`: listado de sesiones `completed` (fecha desc), carga/edición/borrado solo de completadas. `updateCompletedSession` preserva snapshots/timestamps de sesión, valida fecha no futura y `endedAt >= startedAt`, renumera con `renumberSets`, normaliza `order`, borra en cascada ejercicios/series quitados dentro de transacción `['workoutSessions','sessionExercises','setLogs']` y recalcula stats por derivación.
- UI: rutas `/historial` y `/historial/:id`; `HistoryView.vue` (búsqueda por ejercicio/día/fecha, duración/resumen, estado vacío); `HistorySessionDetailView.vue` (edición con `NumberStepper` sin clampeo silencioso, fecha `max=today`, borrado con `ConfirmSheet` + checkbox, enlace a resumen); `SettingsView.vue` (acceso a historial, export/import JSON con validación en seco + conteos + aviso de sesión en curso, reseteo de `input.value`, recarga de stores y `sessionStore.resetAfterImport()/loadActive()` tras importar, CSV con nota Excel es-AR, estado persistencia + solicitud); `StatsView.vue` suma enlace a historial. Sin tocar las 5 pestañas de la bottom nav.
- `sessionStore.resetAfterImport()` cancela el writer pendiente y limpia estado en memoria para no sobrescribir la DB restaurada.

### Decisiones

- `settings.activeRoutineId` y `settings.lastStatsExerciseId` huérfanos se sanean a `null` al validar/importar (no rechazan el backup); el resto de FKs quedan estrictas.
- `workoutSessions.dayId` no tiene FK estricta en backup porque `DexieRoutineRepository.deleteCascade()` borra `routineDayExercises`/`routineDays`/`routines` y no toca `workoutSessions` (snapshot histórico válido).
- `ConfirmSheet` mantiene un único modal con checkbox explícito; la “doble confirmación” no usa segundo modal.
- La edición de historial no permite agregar ejercicios nuevos (solo editar/quitar existentes y sus series), preservando snapshots.
- `NumberStepper` en historial se usa sin `min` para no clampear silenciosamente valores inválidos; la validación queda en `history.ts`.

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 33 archivos / 339 tests, `vite build`).
- Greps: Dexie/`db` solo en `src/data/`; `navigator.*` solo en `src/services/platform/`; `crypto.randomUUID` solo en `src/domain/ids.ts` (+ spec); sin `toISOString().slice`, sin `CategoryScale`, sin `as unknown as`/`@ts-ignore`.
- Tests nuevos/cubiertos: round-trip JSON, `cancelled` no actualiza `lastBackupAt`, inválidos/versión no soportada/huérfanos con tabla+fila, rollback mid-transaction, `dayId` huérfano válido, saneo de `settings.activeRoutineId`/`lastStatsExerciseId`, CSV BOM/`;`/CRLF/coma decimal/RFC 4180, historial (listado, edición + renumeración + stats recalculados, fecha futura/`endedAt < startedAt` sin mutar, borrado en cascada sin tocar catálogo), `ConfirmSheet` con checkbox y reset, plataforma storage soportado/denegado/ausente/error.

### Deuda conocida

- No se agregó vista/store nuevo para “sesiones por ejercicio” separado del historial; el historial cumple búsqueda por ejercicio y navegación al detalle.
- El chunk principal de Vite sigue >500 kB (warning preexistente).
- QA visual/táctil real en Samsung Galaxy S24 (360×780 / 412×915) para inputs/date/file picker y sheet de importación.
- Fases pendientes: Fase 7 (Seed opcional), Fase 8 (PWA offline/Vercel, versión en Ajustes, `registerType: 'prompt'` + `flushActiveSession()`), Fase 9/10 opcionales.

## Fase 8 — PWA, offline real y deploy en Vercel (completada)

### Qué se hizo

- `vite.config.ts`: `base: './'`, `__APP_VERSION__` desde `package.json` (`0.1.0`), `VitePWA` con `registerType: 'prompt'`, `injectRegister: false`, `devOptions.enabled: false`, manifest (`id/start_url/scope: './'`, `name/short_name: GymTracker`, `lang: es-AR`, `display: standalone`, `orientation: portrait`, `theme/background #000000`) y workbox (`globPatterns` estáticos, `navigateFallback: index.html`, `cleanupOutdatedCaches: true`, `clientsClaim: true`).
- Íconos PWA reales en `public/`: `favicon.svg` propio (fondo `#000000`, diseño mancuerna/GT en `#7AA2FF`/`#F5F5F7`), `pwa-64x64.png`, `pwa-192x192.png`, `pwa-512x512.png`, `maskable-icon-512x512.png` (full-bleed + safe zone), `apple-touch-icon-180x180.png`, `favicon.ico`; se eliminó `public/icons.svg` placeholder.
- `index.html`: refs relativas (`./favicon.svg`, `./apple-touch-icon-180x180.png`) compatibles con `base: './'`; manifest/registro los inyecta/resuelve VitePWA.
- `src/vite-env.d.ts`: tipos `vite/client` + `vite-plugin-pwa/client` y `__APP_VERSION__`.
- `src/services/platform/pwa.ts`: `PwaPlatform` encapsula registro SW (`virtual:pwa-register` lazy), `beforeinstallprompt`/`appinstalled`, `display-mode` standalone, `navigator.onLine`, versión y `registration.update()`; expone snapshot/subscribe/install/check/apply/dismiss. Cero APIs de navegador fuera de `src/services/platform/`.
- `src/services/platform/{types,web,index}.ts`: adapter expone `pwa` (`PwaPlatformPort`/`PwaSnapshot`).
- `src/composables/usePwa.ts`: suscripción Vue al snapshot PWA. `src/composables/usePwaUpdate.ts`: flujo compartido de actualización segura (deshabilita acción, `flushActiveSession()` antes de `applyUpdate()`, error inline si falla y sin reload).
- `src/components/ui/PwaUpdateBanner.vue`: banner global compacto en flujo normal (encima de `RouterView`, no fixed sobre bottom nav), muestra `needRefresh`/`offlineReady`, botones ≥48px.
- `src/App.vue` monta banner; `src/main.ts` llama `platform.pwa.start()` al arranque.
- `src/views/SettingsView.vue`: sección App con versión, estado instalación/standalone, instalar app (o guía manual), buscar actualización y “Actualizar ahora” con el mismo flujo seguro.
- `vercel.json`: headers no-cache para `/sw.js`, `/workbox-(.*).js`, `/manifest.webmanifest`; immutable para `/assets/(.*)`.
- `README.md`: guía en español (comandos, instalación Android, backup/restore, deploy Vercel, advertencia de origen/IndexedDB).
- Tests: `tests/services/platform-pwa.spec.ts` y `tests/components/PwaUpdateBanner.spec.ts`; mocks PWA actualizados en tests de composables de plataforma.

### Decisiones

- `manifest.id = './'` alineado con `start_url/scope` relativos y `base: './'` (Vercel raíz, tolerante a subruta).
- `injectRegister: false` + `registerSW` manual en plataforma para controlar prompt/update y cumplir encapsulamiento.
- La actualización segura comparte `usePwaUpdate`: nunca llama `applyUpdate()` si `flushActiveSession()` falla.
- `virtual:pwa-register` se importa de forma lazy dentro de `PwaPlatform.start()` para no romper tests existentes en happy-dom.
- `skipWaiting` no se fuerza a `true`; el SW nuevo espera confirmación (`registerType: 'prompt'`).

### Verificación

- `npm run check`: verde (`vue-tsc --noEmit`, 35 archivos / 346 tests, `vite build`).
- `dist/` contiene `sw.js`, `workbox-*.js`, `manifest.webmanifest` y todos los PNG/íconos referenciados por `index.html` y el manifest.
- Greps: Dexie/`db` solo en `src/data/`; `navigator.*`/`serviceWorker`/`onLine`/`beforeinstallprompt`/`display-mode`/`appinstalled` solo en `src/services/platform/`; `crypto.randomUUID` solo en `src/domain/ids.ts` (+ spec); sin `toISOString().slice`, sin `CategoryScale`, sin `as unknown as`/`@ts-ignore`.
- Pendiente QA manual en dispositivo real/preview HTTPS: instalación Android, offline real con red cortada, y update con sesión en curso (flush antes de reload).

### Deuda conocida

- No se probó instalación/offline/update en Chrome Android real dentro de este entorno; requiere QA en S24 (HTTPS o `adb reverse`).
- `appVersion` sale de `package.json` (`0.1.0`); hay que incrementarla al publicar cambios de app.
- Fases pendientes: Fase 7 (Seed opcional) si se decide, Fase 9/10 opcionales.
