# GymTracker — reglas del proyecto

PWA offline-first para trackear rutina de gimnasio. Uso principal: una mano, Samsung Galaxy S24 (Android, Chrome). Usuario argentino (UI en español rioplatense, es-AR).
Especificación funcional completa: docs/SPEC.md. Estado y traspaso entre sesiones: docs/PROGRESS.md (leelo al empezar y actualizalo al terminar).

## Stack
Vue 3 (`<script setup lang="ts">`), Vite, TypeScript estricto, Pinia, Vue Router (modo hash: `createWebHashHistory`), Tailwind CSS, Dexie.js, Chart.js + vue-chartjs, vite-plugin-pwa, @vite-pwa/assets-generator, zod (validación de import), Vitest + @vue/test-utils + happy-dom + fake-indexeddb. Opcionales en fases finales: Playwright (Fase 9), Capacitor (Fase 10).
- Instalá las últimas versiones estables y fijalas en package.json.
- Interpretación de "últimas estables": últimas estables compatibles con el template oficial de Vite + Vue y vue-tsc, sin forzar saltos mayores de compilador. En Fase 0 esto significa TypeScript 6.0.3 (no TS 7.x).
- Pinia 4.1.1 exige `@vue/devtools-api` 8.2.1 como peer no opcional; se agrega como dependencia explícita autorizada.
- Antes de configurar una librería, leé su documentación o README actual (node_modules o web). No asumas APIs de memoria: Tailwind, vite-plugin-pwa y vue-chartjs cambian entre versiones mayores.
- No agregues dependencias fuera de esta lista sin avisar y justificar.

## Arquitectura
```
src/
  domain/         tipos y lógica PURA (sin Vue, sin Dexie, sin Date.now directo): e1rm, volumen, PRs, tendencia, ratios, parseo, fechas, ids
  data/
    db.ts         esquema Dexie (el ÚNICO archivo que importa Dexie, junto con las implementaciones de repositorios)
    repositories/ interfaces (ports) + implementaciones Dexie (carpeta dexie/)
  services/       casos de uso: iniciar/finalizar sesión, backup, seed, queries de estadísticas
  services/platform/ PlatformAdapter (vibración, wake lock, notificación de descanso, compartir/guardar archivos) con implementación web y nativa
  stores/         Pinia: estado de UI y orquestación; llaman a services
  composables/    useRestTimer, useWakeLock, useSessionClock, useChartTheme, useSheetHistory
  components/ui/  BaseButton, NumberStepper, BottomSheet, ConfirmSheet, EmptyState, PageHeader, SegmentedControl
  views/ router/ pwa/ utils/
tests/ (o junto a cada archivo como *.spec.ts)
```
Reglas duras:
- Vistas, componentes y stores NUNCA importan Dexie ni `db`. Solo interfaces de repositorio inyectadas vía `data/index.ts`.
- La lógica de negocio vive en `domain/` y `services/`, no en componentes.
- Los componentes de vista son finos: leen de stores, disparan acciones.

## Decisiones ya tomadas (no reabrir)
- IDs: helper `generateId()` en `domain/ids.ts` que usa `crypto.randomUUID()` si existe y tiene fallback RFC4122 v4 (para que funcione también en HTTP por red local). Timestamps: ISO 8601 UTC (`new Date().toISOString()`).
- **Fechas de calendario** (día de sesión, día de peso corporal): string local `YYYY-MM-DD` en la zona del dispositivo. NUNCA derivarlas de `toISOString().slice(0,10)`. Usá `localDateISO(date = new Date())` en `domain/dates.ts` con tests.
- **Números decimales**: el teclado Android en español escribe coma ("82,5"). Todo input numérico pasa por `parseDecimal()`: rechaza separadores de miles, acepta un solo `.` o `,`, hasta 2 decimales y devuelve `number | null`. Mostrar números con `Intl.NumberFormat('es-AR')`; internamente siempre `number`.
- Unidad: kg. Peso se redondea al incremento configurado solo al usar `+/−`; el usuario puede tipear cualquier valor.
- Tipos de serie: `warmup` | `working` | `drop`. Numeración `setNumber` POR TIPO (calentamiento 1,2; efectivas 1,2,3; drop 1,2). Al agregar, eliminar o cambiar el tipo de una serie, se **renumeran** las series de los tipos afectados de 1 a N manteniendo el orden visual. La referencia "última vez" matchea por `(setType, setNumber)` contra la última sesión COMPLETADA que contenga ese ejercicio (por fecha desc, no "hace 7 días").
- Para tonelaje, PRs y e1RM solo cuentan series con `completed = true` y `setType` distinto de `warmup`. Las `drop` cuentan como efectivas.
- **PRs y estadísticas se DERIVAN de los setLogs, nunca se guardan.**
- Solo puede haber una sesión `in_progress` a la vez. Al abrir la app, si existe, se ofrece retomarla.
- Snapshots: al iniciar una sesión se copian a `workoutSessions` y `sessionExercises` el nombre del día, nombre del ejercicio, tipo de carga, incremento y descanso. Las sesiones pasadas jamás dependen de plantillas editables para mostrarse.
- **Datos de ejemplo (`isSample: boolean`)**: IndexedDB **no acepta booleanos como clave de índice**; NO crear índices sobre `isSample` ni sobre `completed` (filtrar en memoria). Si el usuario crea una sesión real usando un ejercicio de ejemplo, al borrar datos de ejemplo ese ejercicio **se adopta** (`isSample = false`) en lugar de borrarse, evitando referencias huérfanas. Si el usuario borra los ejemplos, no se vuelve a sembrar (`seedDismissed = true` en settings).
- Temporizador de descanso: se persiste `{startedAt, endsAt, durationSec, sessionExerciseId}` en settings. El tiempo restante SIEMPRE se calcula como `endsAt - Date.now()`; el intervalo solo dispara re-render (~250 ms) y se recalcula al volver a `visibilitychange`.
- Capacidades del dispositivo (vibrar, mantener pantalla encendida, notificación de fin de descanso, compartir/guardar archivos) SOLO a través de `PlatformAdapter` (`services/platform`). Ningún componente ni composable usa `navigator.vibrate`, `navigator.wakeLock`, Web Share ni plugins de Capacitor directamente.
- Hosting: sitio estático en Vercel, sin backend. IndexedDB pertenece al ORIGEN (dominio). Los datos se mueven entre orígenes solo con export/import JSON.
- Rutina del usuario: 4 días, Pecho / Espalda / Piernas / Superior.

## Modelo de datos (resumen; el detalle final lo define data/db.ts)
exercises, routines, routineDays, routineDayExercises, workoutSessions, sessionExercises, setLogs, bodyWeightLogs, settings (key-value). Índices pensados para: última sesión por ejercicio, sesiones por fecha, setLogs por sessionExerciseId y por `[sessionExerciseId+setType+setNumber]`, un bodyWeightLog por fecha (índice único). SIN índices booleanos. Todo cambio de esquema = bump de versión Dexie + migración.
Al arrancar: `navigator.storage.persist()`.

## Fórmulas (domain/, con tests)
- e1RM Epley ajustado por RIR: `carga × (1 + (reps + RIR) / 30)`. Si `reps === 1 && RIR === 0` → `carga`. `lowPrecision = reps + RIR > 15`.
- e1RM clásico: `carga × (1 + reps / 30)`, misma excepción (`reps === 1` → `carga`).
- Si `rir` es `null` en una estadística agregada de e1RM, usar RIR = 0 solo para modo ajustado; **en comparaciones entre dos series (`compareSets`)**: si ambas tienen RIR → comparar con e1RM ajustado; si alguna tiene `rir === null` → comparar con e1RM clásico; si faltan datos → estado neutro (`same`).
- `peso_corporal_mas_lastre`: `cargaEfectiva = pesoCorporalMásCercano + lastre`. El lastre puede ser negativo (máquinas asistidas). El peso corporal más cercano se busca por diferencia absoluta de días; empate → el anterior; **si supera 14 días, devolver `isStale: true`** para que la UI muestre fecha y advertencia. Si no hay registro de peso corporal y `lastre < 0`, **no aplicar Epley**: comparar por menor asistencia (lastre menos negativo) y más repeticiones, o devolver neutro si uno sube asistencia y el otro reps.
- Tonelaje: suma de `peso × reps` de series efectivas; `por_mancuerna` × 2 solo en tonelaje, con aclaración visual ("2 mancuernas").
- Fuerza relativa: `e1RM / pesoCorporalMásCercano`; mostrar `1.25× BW` y % de cambio entre primer y último punto del rango.
- Tendencia: regresión lineal sobre el mejor e1RM por sesión; mínimo 3 sesiones, si no "sin datos suficientes"; umbral ±1 % del valor medio a lo largo del rango para separar mejorando / estancado / bajando.
- Comparación contra referencia: tolerancia ±0,5 % → `better | same | worse`.
- Media móvil de peso corporal: ventana de 7 días de calendario (no 7 registros).

## UX
- Mobile-first, probado a 360×780 y 412×915. Tema oscuro AMOLED (fondo #000), alto contraste. `viewport-fit=cover`, respetar `env(safe-area-inset-*)`, `touch-action: manipulation`, `overscroll-behavior: none`. No bloquear el zoom.
- Bottom nav fija, 5 secciones: Entrenar, Rutinas, Estadísticas, Peso, Ajustes.
- Áreas táctiles ≥ 48×48 px (mínimo absoluto 44). Cero tablas con scroll horizontal. Sin modales complejos: usar pantallas o bottom sheets.
- **Botón/gesto atrás en Android:** `BottomSheet` y `ConfirmSheet` se integran con `history.pushState`/`popstate` para que el gesto atrás cierre el sheet abierto antes de abandonar la vista.
- Inputs numéricos: `inputmode="decimal"` (peso) / `"numeric"` (reps, RIR), `enterkeyhint`, seleccionar todo al enfocar.
- Estados vacíos amigables, estados de carga y errores visibles (nada falla en silencio).
- Accesibilidad básica: labels, `aria-label` en botones de ícono, foco visible, contraste AA.
- Gráficos: registrar solo los componentes de Chart.js usados (tree-shaking), `maintainAspectRatio: false` con contenedor de altura fija, tooltips táctiles (`interaction: { mode: 'nearest', intersect: false }`), sin animaciones largas, colores del tema oscuro.

## Calidad
Script `npm run check` = `vue-tsc --noEmit` + `vitest run` + `vite build`. Antes de dar CUALQUIER tarea por terminada:
1. Corré `npm run check` y arreglá hasta que dé verde (no desactives reglas ni tests para lograrlo).
2. Verificá cada criterio de aceptación del prompt, uno por uno, y reportalo como checklist con ✅/❌.
3. Actualizá docs/PROGRESS.md (qué se hizo, decisiones, deuda conocida).
Prohibido: pseudocódigo, `// TODO`, funciones vacías o que devuelven datos falsos, `any` injustificado, `@ts-ignore`, `as unknown as`, "se omite por brevedad", archivos truncados.
Trabajá una fase por vez; no adelantes funcionalidades de fases futuras.
Commits: no commitees vos; dejá los cambios listos y sugerí un mensaje de commit.
````