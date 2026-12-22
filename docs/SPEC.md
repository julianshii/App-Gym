# GymTracker — Especificación Funcional y Técnica (SPEC)

Aplicación web progresiva (PWA) personal y offline-first para seguir rutinas de gimnasio, registrar cargas por serie, comparar contra la última sesión y analizar la evolución de fuerza relativa al peso corporal.

- **Uso principal:** con una sola mano desde un Samsung Galaxy S24 (Android, Chrome).
- **Idioma y región:** español rioplatense (`es-AR`).
- **Hosting:** sitio estático en Vercel, sin backend. Todos los datos viven localmente en IndexedDB (por origen).
- **Alcance:** una sola persona, sin cuentas, sin login, sin CDN externos y sin dependencias de red en tiempo de ejecución.

---

## 1. Stack técnico y arquitectura

- **Frontend:** Vue 3 (`<script setup lang="ts">`), Vite, TypeScript (`6.0.3`, `strict` y `noUncheckedIndexedAccess`), Pinia (`4.1.1` con peer `@vue/devtools-api`), Vue Router (`createWebHashHistory`), Tailwind CSS v4 (`@tailwindcss/vite`).
- **Persistencia local:** IndexedDB vía Dexie.js.
- **Gráficos:** Chart.js + `vue-chartjs` (tree-shaking: registrar solo los módulos usados).
- **Validación:** Zod (importación de backups JSON).
- **PWA:** `vite-plugin-pwa` + `@vite-pwa/assets-generator` (se configuran en la Fase 8).
- **Testing:** Vitest, `@vue/test-utils`, `happy-dom`, `fake-indexeddb` (y Playwright opcional en Fase 9).
- **Empaquetado nativo (opcional):** Capacitor solo en la Fase 10, sin acoplarse al código web.

### Capas
- `src/domain/`: tipos y lógica pura (sin Vue, sin Dexie, sin `Date.now()` ni `new Date()` implícitos).
- `src/data/`: `db.ts` (esquema Dexie) y repositorios (interfaces + implementaciones Dexie). Es la única capa que importa Dexie.
- `src/services/`: casos de uso (sesiones, backup, seed, estadísticas) y `services/platform/` (`PlatformAdapter` para vibración, wake lock, alertas de descanso y compartir/guardar archivos).
- `src/stores/`: Pinia para estado de UI y orquestación (llaman a `services`, nunca a Dexie).
- `src/composables/`, `src/components/ui/`, `src/views/`, `src/router/`, `src/pwa/`, `src/utils/`.

### Reglas transversales de datos y formato
- **IDs:** helper `generateId()` que usa `crypto.randomUUID()` si existe y fallback RFC 4122 v4 usando `crypto.getRandomValues()` (necesario al probar en red local por HTTP).
- **Timestamps:** ISO 8601 UTC (`createdAt`, `updatedAt`, `startedAt`, `endedAt`, `completedAt`, `exportedAt`).
- **Fechas de calendario:** string local `YYYY-MM-DD` generado con `localDateISO(date: Date): string` (sin default implícito; nunca usar `toISOString().slice(0, 10)`).
- **Decimales:** `parseDecimal(input: string): number | null` acepta un solo `.` o `,`, hasta 2 decimales y `-` opcional (`-?\d+(?:[.,]\d{1,2})?` sobre `trim()`); rechaza separadores de miles (`1.250,5`), separadores repetidos, vacío, texto inválido y más de 2 decimales. Normaliza `-0` a `0`. Los números se guardan siempre como `number` y se muestran con `Intl.NumberFormat('es-AR')`.
- **Unidad:** kilogramos (`kg`). Los botones `+/−` redondean al paso configurado para evitar errores de punto flotante; el usuario puede escribir cualquier valor válido manualmente.
- **Índices de IndexedDB:** nunca crear índices sobre booleanos (`isSample`, `archived`, `completed`). Esos campos se guardan como `boolean` en el modelo y se filtran en memoria.
- **Almacenamiento persistente:** solicitar `navigator.storage.persist()` al arrancar.

---

## 2. Módulos funcionales

### A. Catálogo de ejercicios y gestión de rutinas

#### Catálogo de ejercicios
CRUD de ejercicios con:
- Nombre (obligatorio, único ignorando mayúsculas/minúsculas entre ejercicios activos).
- Grupo muscular principal y grupos secundarios (selección múltiple).
- Equipamiento: `barra` | `mancuernas` | `polea` | `máquina` | `peso corporal`.
- Tipo de carga (`loadType`), con ayuda breve en pantalla:
  - `total`: carga externa total (barra, máquina, polea o disco en hiperextensiones/lumbares).
  - `por_mancuerna`: peso de una sola mancuerna.
  - `peso_corporal_mas_lastre`: peso corporal más lastre externo (admite lastre negativo para máquinas asistidas).
- Incremento mínimo de peso sugerido (chips rápidos `1,25` / `2,5` / `5` kg + valor personalizado).
- Descanso por defecto en segundos (atajos `60` / `90` / `120` / `180`).
- Notas fijas (ej. altura del asiento, tipo de agarre).
- Flags: `archived: boolean` (default `false`) e `isSample: boolean` (default `false`).

**Borrado y archivado de ejercicios (integridad referencial):**
- Si el ejercicio **no** tiene registros en `sessionExercises`: borrado físico (y eliminación de sus entradas en `routineDayExercises`).
- Si el ejercicio **sí** tiene historial: no se borra físicamente; se marca `archived = true` y se quita de `routineDayExercises` (avisándolo explícitamente en el `ConfirmSheet`). Los ejercicios archivados no aparecen en selectores de ejercicios nuevos, pero siguen existiendo para el historial y las validaciones de claves foráneas en backups.

#### Rutinas
- CRUD de rutinas compuestas por `N` días configurables (nombre, orden).
- Reordenar días y ejercicios con botones subir/bajar grandes (táctiles).
- Duplicar día y duplicar rutina.
- Por cada ejercicio dentro de un día:
  - Series de calentamiento objetivo.
  - Series efectivas objetivo.
  - Rango de repeticiones objetivo (ej. `8-10` o `8`, validado con `parseRepRange`).
  - RIR objetivo (ej. `1-2` o `0`, validado con `parseRirTarget`).
  - Descanso personalizado (opcional; si falta, hereda el del ejercicio).
  - Nota rápida.
- Selector de ejercicio con búsqueda y opción de crear un ejercicio nuevo sin salir del flujo.
- **Snapshots / histórico inmutable:** editar o eliminar rutinas, días o ejercicios jamás altera ni corrompe sesiones pasadas ni la sesión en curso. `workoutSessions.dayId` es `string | null` y no se valida como FK estricta si la plantilla original fue eliminada.

---

### B. Modo entrenamiento en vivo

- Solo puede haber **una** sesión con `status = 'in_progress'` a la vez. Al abrir la app, si existe una, se muestra el banner **"Retomar entrenamiento"**.
- Se inicia eligiendo un día de la rutina activa o como **"Sesión libre"**.
- Al iniciar, se crean snapshots en `workoutSessions` (nombre del día, fecha local `YYYY-MM-DD`, `startedAt`) y en `sessionExercises` (nombre, `loadType`, incremento, descanso, nota), más los `setLogs` pre-creados vacíos (`completed = false`) según las series objetivo.
- **Tipos de serie y numeración:**
  - `setType`: `warmup` | `working` | `drop`.
  - `setNumber` se numera consecutivamente desde `1` **por tipo** (calentamiento `1, 2...`; efectivas `1, 2, 3...`; drop `1, 2...`).
  - Al agregar, eliminar o cambiar el `setType` de una serie, se **renumeran** automáticamente las series de los tipos afectados desde `1` para mantener consistencia con la referencia histórica.
- **Etiquetas de carga en sesión:**
  - `por_mancuerna`: mostrar aviso `"por mancuerna"`.
  - `peso_corporal_mas_lastre`: mostrar `"lastre (kg)"` y permitir valores negativos.
- **Edición en vivo de la sesión:**
  - Agregar/eliminar series y cambiar su tipo.
  - Reordenar, agregar, reemplazar o quitar ejercicios solo para la sesión actual. Al agregar, reemplazar o reordenar ejercicios, preguntar con `ConfirmSheet` si se desea guardar el cambio también en la plantilla de la rutina.
- **Referencia de la última vez:**
  - Para cada serie, buscar en la última sesión **completada** que contenga ese `exerciseId` (excluyendo la sesión actual, ordenada por fecha descendente — **no** "hace 7 días exactos").
  - Matchear la serie completada con el mismo `(setType, setNumber)`.
  - Mostrar `peso × reps @ RIR` y fecha relativa (ej. `"hace 6 días"`, `"ayer"`) más la fecha exacta. Si no existe, mostrar `"—"` y estado amigable.
  - Autocompletado rápido por serie y botón `"copiar todas las anteriores"` por ejercicio (también manteniendo presionado), rellenando valores **sin** marcar la serie como completada.
- **Badge de sobrecarga progresiva en tiempo real:**
  - Compara cada serie completada contra su referencia previa (`better` / `same` / `worse` / `neutral`), usando ícono + color + texto accesible (no solo color).
  - Reglas de `compareSets`:
    - Si faltan datos indispensables (`reps <= 0`, `weight === null`): `neutral`.
    - Si es `peso_corporal_mas_lastre` y no hay peso corporal registrado o `cargaEfectiva <= 0`: **no** usar Epley. Comparar directamente por menor asistencia (valor de `weight` más alto, ej. `-15` mejor que `-20`) y `reps`: mejor si mejora uno sin empeorar el otro; `same` si coinciden; `neutral` si van en direcciones opuestas.
    - En el resto de los casos: si **ambas** series tienen `rir !== null`, comparar e1RM ajustado por RIR; si **alguna** tiene `rir === null`, comparar e1RM clásico (evita falsas regresiones por omitir el RIR). Tolerancia `±0,5%`.
- **Autoguardado:**
  - Cada cambio persiste en IndexedDB con debounce corto (`≤ 300 ms`), más guardado inmediato (`flushActiveSession()`) al completar una serie, cambiar de ejercicio, `visibilitychange`, `pagehide` y antes de recargar por una actualización de la PWA.
  - Indicador discreto `"Guardado"` y error visible con reintento si falla la escritura.
- **Temporizador de descanso:**
  - Arranca automáticamente al completar una serie con la duración configurada para el ejercicio.
  - Se persiste en `settings` como `{ startedAt, endsAt, durationSec, sessionExerciseId }`.
  - El tiempo restante se calcula **siempre** como `endsAt - Date.now()` y se recalcula al volver de `visibilitychange`.
  - Acciones: `+15 s`, `−15 s`, editar duración, reiniciar, cancelar.
  - Vibración y notificación local se invocan **exclusivamente** vía `PlatformAdapter`. En la web, cuando `capabilities.backgroundAlerts === false`, mostrar una aclaración discreta indicando que el cronómetro sigue exacto por timestamp pero el navegador no garantiza alertas con la pantalla bloqueada.
  - Si venció en segundo plano, mostrar `"Descanso terminado"` sin sonar de golpe.
- **Wake Lock y cronómetro general:**
  - Toggle visible en sesión que usa `PlatformAdapter.keepAwake()` (re-adquiere en `visibilitychange` y libera al finalizar o descartar; maneja rechazo sin crashear).
  - Cronómetro total de sesión calculado desde `startedAt`, con aviso sutil al superar los `60 min`.
- **Notas:** breves por sesión y por ejercicio, autoguardadas.
- **Finalizar y descartar:**
  - Al finalizar (con confirmación): marcar `status = 'completed'` y `endedAt`; conservar solo series útiles (`completed === true && reps > 0`) y descartar el resto, incluidas las `completed = false` con datos cargados. El `ConfirmSheet` de finalización avisa con el conteo de series con datos sin marcar como hechas para que el usuario pueda cancelar y marcarlas.
  - Mostrar resumen: duración, tonelaje total (aclarando `"2 mancuernas"` cuando aplica), series completadas, nuevos PRs detectados contra el histórico previo (derivados, no guardados), campo opcional para registrar/actualizar el peso corporal del día y botón opcional para compartir vía `PlatformAdapter.saveOrShareFile()`.
  - Descartar sesión: doble confirmación y borrado completo de la sesión y sus hijos.

---

### C. Registro de peso corporal

- Formulario rápido con `NumberStepper` (paso `0,1 kg`, rango válido `20–500 kg`), fecha local por defecto = hoy (editable) y nota opcional.
- **Un único registro por día calendario** (índice único en `date`). Si la fecha ya existe, el formulario precarga el valor y el botón dice `"Actualizar"`.
- Lista de registros recientes (más nuevos primero) con edición y borrado (`ConfirmSheet`).
- Gráfico de línea (`Chart.js`):
  - Serie diaria + toggle de media móvil de **7 días de calendario** (no 7 registros).
  - Selector de rango: `1M`, `3M`, `6M`, `1A`, `Todo`.
  - Tooltip táctil con fecha y peso, además de variación del rango, mínimo y máximo.
  - Estados claros para lista vacía y para un solo punto.
- **Búsqueda de peso corporal más cercano (`nearestBodyWeight`):** busca por diferencia absoluta en días calendario (empate → el anterior) y devuelve la distancia en días. Si la distancia supera los **14 días**, la UI muestra una advertencia indicando la fecha del peso utilizado.

---

### D. Estadísticas, fuerza relativa y PRs

- **Todo se deriva en tiempo real desde los `setLogs` completados y el histórico.** Nunca se almacenan PRs ni estadísticas.
- Solo cuentan series con `completed = true` y `setType !== 'warmup'` (las `drop` cuentan como efectivas).
- Selector de ejercicio (con búsqueda, solo ejercicios con historial) y filtro temporal (`1M`, `3M`, `6M`, `1A`, `Todo`), recordando la última selección.

#### Fórmulas
- **Carga efectiva (`effectiveLoad`):**
  - `total` y `por_mancuerna`: `weight` (el `×2` de `por_mancuerna` aplica **solo** en tonelaje).
  - `peso_corporal_mas_lastre`: `nearestBodyWeight + weight` (si no hay peso corporal registrado, no se puede calcular y la UI lo explica con atajo a la vista Peso). Si el resultado es `≤ 0`, no se aplica Epley.
- **e1RM (fórmula de Epley):**
  - Ajustado por RIR: `carga × (1 + (reps + RIR) / 30)` (si `reps === 1 && RIR === 0`, devuelve `carga`). Si `rir` es `null` en una serie aislada al graficar e1RM ajustado, tratar como `0` y señalizarlo o permitir alternar al modo clásico.
  - Clásico: `carga × (1 + reps / 30)` (si `reps === 1`, devuelve `carga`).
  - `lowPrecision = (reps + RIR) > 15` (marcar punto y explicar al tocar).
  - Toggle en pantalla: **"Ajustado por RIR"** / **"Clásico"**.
- **Fuerza relativa al peso corporal:** `e1RM / nearestBodyWeight`, mostrada como `1,25× BW` junto con el `%` de cambio entre inicio y fin del rango. Advertir si el peso usado supera los 14 días de antigüedad.
- **Tonelaje por sesión (gráfico de barras):** suma de `weight × reps` en series efectivas completadas (`×2` para `por_mancuerna`, con nota visible `"cuenta 2 mancuernas"`).
- **Récords personales (PRs):** mayor peso absoluto, mayor e1RM, mayor volumen en una serie y lista vertical (sin scroll horizontal) de mejores repeticiones por peso; cada PR con su fecha.
- **Tendencia general:** regresión lineal sobre el mejor `e1RM` de cada sesión usando **días calendario desde la primera sesión del rango** como eje `X` y `e1RM` como eje `Y`.
  - Mínimo 3 sesiones en días distintos (si no, `'insufficient'`).
  - `change = (yHatLast - yHatFirst) / yMean` (si `yMean <= 0`, `'insufficient'`).
  - Umbral `±0,01`: `>= 0,01` `'improving'`, `<= -0,01` `'declining'`, resto `'flat'`.
  - Explicación accesible desde un `BottomSheet` de ayuda.

---

### E. Historial, backup y ajustes

- **Historial:**
  - Calendario mensual (grilla de 7 columnas que entra en `360px`) con marcadores en días entrenados, navegación por meses y día actual resaltado.
  - Vista alternativa de lista cronológica con búsqueda por día/ejercicio.
  - Detalle de sesión completada con edición (fecha, notas, series) y borrado en cascada (doble confirmación). Al cambiar valores o fecha, todas las estadísticas se recalculan automáticamente.
- **Exportación e importación JSON:**
  - Estructura: `{ app: 'gymtracker', schemaVersion, exportedAt, tables }` (excluyendo estado transitorio del timer).
  - Descarga/compartido vía `PlatformAdapter.saveOrShareFile()`.
  - Importación validada con **Zod**: estructura, tipos, UUIDs, fechas válidas, `schemaVersion` compatible e integridad referencial sin huérfanos (incluyendo ejercicios archivados; `workoutSessions.dayId` admite `null`).
  - Si falla la validación, mostrar tabla y fila del error sin modificar la base.
  - Vista previa comparando conteos actuales vs backup, opción de exportar backup actual antes de importar, doble confirmación e importación en **una única transacción atómica** (todo o nada).
- **Exportación CSV:** una fila por serie (`fecha`, `sesión`, `ejercicio`, `tipo de serie`, `número`, `peso`, `reps`, `RIR`, `completada`, `tonelaje`). UTF-8 con BOM, escapado RFC 4180 y opción **"Compatible con Excel en español"** (separador `;` y coma decimal).
- **Ajustes y ciclo de vida PWA:**
  - Días desde el último backup (`settings`).
  - Estado de almacenamiento persistente (`navigator.storage.persisted()`) y botón para solicitarlo.
  - Versión de la app y estado de instalación.
  - Actualización del Service Worker (`registerType: 'prompt'`): aviso **"Nueva versión disponible"** con botón **"Actualizar"**. Al tocarlo, deshabilitar el botón, ejecutar `await flushActiveSession()` y **solo si resuelve sin errores** recargar el SW; si falla, abortar la recarga y mostrar el error.
  - Advertencia clara de que IndexedDB pertenece al origen (dominio): usar siempre la URL de producción definitiva y mover datos entre orígenes únicamente mediante export/import JSON.

---

### F. Datos de ejemplo (Seed — Fase 7, opcional)

- Rutina de 4 días: **Pecho**, **Espalda**, **Piernas**, **Superior** (ciclo lun/mar/jue/vie), reutilizando ejercicios compartidos en el catálogo:
  - **Pecho:** press inclinado con mancuernas (`por_mancuerna`), press plano con barra (`total`), pec deck (`total`), fondos en máquina (`peso_corporal_mas_lastre`, lastre negativo = asistencia), extensión de tríceps en polea (`total`).
  - **Espalda:** jalón al pecho (`total`), remo en polea baja (`total`), remo con mancuerna (`por_mancuerna`), lumbares (`total`, solo carga externa), curl de bíceps con mancuernas (`por_mancuerna`).
  - **Piernas:** hack squat (`total`), prensa (`total`), curl femoral (`total`), extensiones de cuádriceps (`total`), pantorrillas (`total`).
  - **Superior:** press de hombro con mancuernas (`por_mancuerna`), elevaciones laterales (`por_mancuerna`), remo con barra (agarre supino o neutro) (`total`), curl en polea (`total`), extensión de tríceps con cuerda (`total`).
- Generador determinista (PRNG con semilla): 4 semanas de sesiones completadas terminando ayer (local), progresión realista (subidas, estancamientos, leves caídas), RIR `0–3`, calentamientos y alguna serie drop, duración `< 60 min`, y registros diarios de peso corporal.
- Todo marcado `isSample = true`. Se siembra solo si la base está vacía y `settings.seedDismissed !== true`.
- Banner discreto mientras haya datos de ejemplo: `"Estás viendo datos de ejemplo"`.
- Botón **"Borrar datos de ejemplo y empezar en limpio"** en Ajustes (doble confirmación):
  - En una transacción: cualquier ejercicio de ejemplo referenciado por una sesión real (`isSample = false`) se **promueve a `isSample = false`** para preservar la integridad referencial; el resto con `isSample = true` se elimina y se guarda `settings.seedDismissed = true`.

---

## 3. Modelo de datos (Dexie / IndexedDB)

Tablas (todas con `id` UUID y `createdAt` / `updatedAt` ISO salvo `settings`):
- `exercises` (incluye `archived: boolean`, `isSample: boolean` — sin índices booleanos)
- `routines` (incluye `isSample: boolean`)
- `routineDays` (`routineId`, `name`, `order`, `isSample: boolean`)
- `routineDayExercises` (`routineDayId`, `exerciseId`, `order`, `warmupSets`, `workingSets`, `repRange`, `rirTarget`, `restSec | null`, `note`, `isSample: boolean`)
- `workoutSessions` (`date` local `YYYY-MM-DD`, `status: 'in_progress' | 'completed'`, `dayId: string | null`, `dayNameSnapshot`, `startedAt`, `endedAt | null`, `notes`, `bodyWeightKg | null`, `isSample: boolean`)
- `sessionExercises` (`sessionId`, `exerciseId`, `order`, `nameSnapshot`, `loadTypeSnapshot`, `incrementSnapshot`, `restSecSnapshot`, `note`, `isSample: boolean`)
- `setLogs` (`sessionExerciseId`, `setType`, `setNumber`, `weight | null`, `reps | null`, `rir | null`, `completed: boolean`, `completedAt | null`, `isSample: boolean`)
- `bodyWeightLogs` (`date` local `YYYY-MM-DD` **único**, `weightKg`, `note`, `isSample: boolean`)
- `settings` (key-value tipado: rutina activa, último ejercicio/rango de estadísticas, estado del temporizador, `seedDismissed`, fecha de último backup)

---

## 4. Requisitos de UX móvil (Samsung Galaxy S24)

- Tema oscuro AMOLED (`#000000`) con alto contraste y `color-scheme: dark`.
- `viewport-fit=cover`, respeto de `env(safe-area-inset-*)`, `touch-action: manipulation`, `overscroll-behavior: none`, `overflow-x: clip` (para no romper `position: sticky`), sin bloquear zoom.
- Navegación inferior fija (`bottom nav`) de 5 secciones: **Entrenar** (`/`), **Rutinas** (`/rutinas`), **Estadísticas** (`/estadisticas`), **Peso** (`/peso`), **Ajustes** (`/ajustes`).
- Áreas táctiles `≥ 48×48 px` (mínimo absoluto `44px`). Cero tablas con scroll horizontal; usar pantallas dedicadas o `BottomSheet` / `ConfirmSheet`.
- Inputs numéricos con `inputmode="decimal"` (peso) o `"numeric"` (reps, RIR), `enterkeyhint` y selección de texto al enfocar. En `NumberStepper`, mantener un draft `string` mientras se edita para no cortar entradas parciales (ej. `"82,"` o `"-"`).
- Gesto/botón atrás de Android: cerrar `BottomSheet` / `ConfirmSheet` abiertos antes de navegar atrás, preservando `window.history.state` de Vue Router (y soportando sheets apilados).
- Estados vacíos amigables, estados de carga y errores visibles en toda la app. Accesibilidad básica: `label`, `aria-label`, foco visible y contraste AA.

---

## 5. Orden de implementación priorizado

1. **Etapa 1 — App usable en el S24:** Fase 0 (cimientos y UI base) → Fase 1 (dominio y persistencia) → Fase 2 (ejercicios y rutinas) → Fase 3A (sesión y autoguardado) → Fase 3B (referencia y sobrecarga) → Fase 3C (temporizador, Wake Lock y resumen) → Fase 8 (PWA offline y deploy en Vercel, sin Capacitor).
2. **Etapa 2 — Seguridad de datos y análisis:** Fase 6 (historial y backup JSON/CSV) → Fase 4 (peso corporal) → Fase 5 (estadísticas, fuerza relativa y PRs).
3. **Etapa 3 — Opcionales:** Fase 7 (datos de ejemplo) → Fase 9 (QA E2E con Playwright) → Fase 10 (Capacitor + APK + notificaciones nativas de descanso con pantalla bloqueada).