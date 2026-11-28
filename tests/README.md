# Tests de navegador

Checks con Playwright contra las páginas estáticas. Viven fuera de `bulk/`, `flaco/` y `firegym/` y el workflow de deploy no los copia a `dist`, así que no se publican.

## Ejecutar

```bash
cd tests
npm install
npx playwright install chromium   # solo la primera vez
npm run test:bulk
```

El script levanta un servidor estático local sobre la raíz del repo (puerto libre), abre `/bulk/` y sale con código 1 si algún check falla.

## Suites

| Script | Cubre |
|---|---|
| `bulk-tracking/run.js` | Pestaña Seguimiento de `/bulk`: CA1–CA17 de [specs/bulk-tracking/spec.md](../specs/bulk-tracking/spec.md) |

## Convenciones

- Cada check siembra `localStorage` con fechas relativas a hoy, así no depende del día en que corre.
- Un check falla si hay errores de consola, salvo los que los provocan a propósito (JSON corrupto, almacenamiento bloqueado).
- Al cambiar un criterio de aceptación del spec, actualiza el check correspondiente.
