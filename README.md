# GymTracker

PWA offline-first para registrar entrenamientos de gimnasio desde el celular.

## Comandos

```bash
npm install
npm run dev
npm run check
npm run build
npm run preview
```

- `npm run dev`: servidor de desarrollo Vite.
- `npm run check`: `vue-tsc --noEmit` + `vitest run` + `vite build`.
- `npm run build`: genera `dist/` listo para producción.
- `npm run preview`: sirve el build localmente para probar la PWA.

## Instalar en Android

1. Abrí la URL de producción en Chrome Android.
2. Tocá el menú `⋮`.
3. Elegí **Instalar app** o **Agregar a pantalla principal**.
4. Abrí GymTracker desde el ícono instalado.

La app funciona sin conexión después de la primera carga. Cuando haya una versión nueva, GymTracker muestra un aviso y espera confirmación antes de actualizar; si hay una sesión en curso, intenta guardar los cambios pendientes antes de recargar.

## Backup y restauración

Desde **Ajustes**:

- **Exportar backup JSON**: guarda una copia completa de tus datos.
- **Importar backup JSON**: valida el archivo antes de aplicar cambios y reemplaza los datos locales por el backup.
- **Exportar CSV**: exporta sesiones completadas en formato compatible con Excel en español.

Recomendación: hacé un backup antes de cambiar de celular, navegador o URL.

## Deploy en Vercel

- El proyecto es un sitio estático generado por Vite (`npm run build`, salida `dist/`).
- `vercel.json` define headers para que el service worker y el manifest no queden cacheados de forma agresiva, y para que los assets con hash usen caché inmutable.
- `vite.config.ts` usa `base: './'` para que la app funcione en la raíz de Vercel.

## Advertencia importante sobre datos

GymTracker guarda los datos en **IndexedDB dentro del origen del navegador** (esquema + dominio + puerto).

- Usá siempre la **misma URL de producción** para tus datos reales.
- **No uses URLs de preview** para cargar datos reales: una preview es otro origen y va a tener una base separada.
- Si cambiás de dominio/origen, los datos no “aparecen solos”: exportá un backup JSON en el origen viejo e importalo en el origen nuevo.
- Antes de borrar datos del navegador o desinstalar, exportá un backup.
