# Plan técnico: Seguimiento de bulk

Ver [spec.md](spec.md) para requisitos y criterios de aceptación.

## 1. Archivos

| Archivo | Rol |
|---|---|
| `bulk/index.html` | Única implementación (HTML, CSS y JS inline). Panel `#tab-seguimiento` |
| `.github/workflows/deploy.yml` | Ya publica `bulk/` con `cp -R bulk dist/bulk`. Sin cambios |
| `specs/bulk-tracking/*` | Spec, plan y tareas (no se publican) |

Sin cambios en la raíz, `firegym/` ni `flaco/`.

## 2. Arquitectura

Dentro de la IIFE de `bulk/index.html`, en este orden de inicialización:

```
Ajuste calórico            adjust*  (modelo puro + localStorage)
initNutritionToggle()      lee adjustLoad(), expone refreshNutrition
Seguimiento                track*   (validación, vista, render, formularios)
  └─ initTracking()        fecha por defecto, formularios, botones de ajuste, primer render
initTabs()                 3 paneles, hash routing, activeTab; al abrir seguimiento → renderTracking()
```

`initTabs()` va al final: depende de `MODES` y `ADJUST_*` al renderizar el panel inicial.

Separación deliberada entre lógica pura y DOM:

| Capa | Funciones | Efectos |
|---|---|---|
| Modelo puro | `trackValidate`, `trackSanitize`, `trackBuildView`, `adjustSanitize`, `adjustApply`, `adjustUndo`, `adjustEffective` | Ninguno. Reciben `today` y `weekNumber` por parámetro (testeables) |
| Persistencia | `trackLoad/Save`, `adjustLoad/Save` | `localStorage` con `try/catch` |
| Vista | `renderTracking`, `renderAdjust`, `trackFillRows`, `trackRenderChart` | DOM con `textContent` y `createElement` |
| Cableado | `trackWireForm`, `trackWireAdjust` | Eventos `submit` y `click` |

## 3. Flujo de datos

```
submit formulario
  → trackValidate(kind, date, raw, today)
  → trackLoad() → set por fecha → trackSave()
  → renderTracking()
        trackWeek()                      ← plan15w:tracker
        trackBuildView(data, today, week, adjustLoad())
        renderAdjust · tarjetas · tablas · gráfico

clic Aplicar / Deshacer
  → recalcula vista, exige state === 'available' (aplicar)
  → adjustSave(adjustApply | adjustUndo)
  → renderTracking() + refreshNutrition()
```

`trackBuildView` recalcula todo desde los registros en cada render; no hay estado derivado persistido. `adjust.kcal` también se recalcula desde `history` al cargar.

## 4. Algoritmo de ritmo y ajuste

1. `end` = día del último pesaje. `avgAt(e)` = media de pesajes en `[e-6, e]`, `null` si hay < 4.
2. `rate = avg(end) − avg(end-7)`; `rateBefore = avg(end-7) − avg(end-14)`; `rateBefore = null` si el último ajuste es posterior a `end-20`.
3. Clasificación según tabla de estados del spec (§3). Umbrales: `0.2` y `0.5`.
4. Solo si `week > 2`: `cooldown` si `hoy − últimoAjuste < 14`; si no, `low/high` generan `delta = ±150`; si `|kcal + delta| > 450` pasa a `cap`.
5. Efecto en Nutrición: `kcal += delta`, `carbs += round(|delta|/4)` con signo. Equivalente en arroz: `round(|delta|/130*100/5)*5` g.

Constantes: `ADJUST_STEP=150`, `ADJUST_CAP=450`, `ADJUST_COOLDOWN_DAYS=14`.

## 5. Seguridad y robustez

- Todo texto dinámico por `textContent`. Atributos del SVG por `setAttribute` con números formateados.
- Toda lectura de `localStorage` pasa por un sanitizador. Nada de lo leído se interpreta como HTML.
- Fechas validadas con ida y vuelta por `Date.UTC` (rechaza `2026-02-30`).
- Fallos de escritura devuelven `false` y se muestran en el formulario.

## 6. Verificación

No hay infraestructura de tests en las páginas. Los CA1–CA17 se ejecutan como checks de navegador (Playwright) versionados en `tests/bulk-tracking/run.js`. Viven fuera de `bulk/` y el workflow de deploy no los copia, así que no se publican. Ver [tests/README.md](../../tests/README.md).

```
cd tests && npm install && npx playwright install chromium && npm run test:bulk
```

- El script sirve la raíz del repo en un puerto libre, igual que `dist` publica `bulk/` en `/bulk/`.
- Las funciones viven dentro de una IIFE y no son accesibles desde fuera. Los checks siembran `localStorage` (`plan15w:weights`, `plan15w:adjust`, `plan15w:tracker`), recargan y verifican el DOM de `#tab-seguimiento` y `#tab-nutricion`.
- Cada check siembra `localStorage` con fechas relativas a hoy, así no depende del día en que corre.

## 7. Mejoras propuestas (no implementadas)

| Id | Mejora | Motivo | Riesgo |
|---|---|---|---|
| M1 | Exportar/importar JSON | Mitiga R1 | Bajo. Requiere validar con `trackSanitize` |
| M2 | Desacoplar la semana del tracker de entrenamiento (fecha de inicio del ciclo) | Mitiga R2 | Medio. Migración de estado |
| M3 | `adjustSanitize` conserva el prefijo válido y avisa del truncado | Mitiga R4 | Bajo |
| M4 | Mostrar el ritmo y la proyección de peso a semana 15 | Mejor lectura | Bajo |

Cada una requiere actualizar el spec antes de implementarse.
