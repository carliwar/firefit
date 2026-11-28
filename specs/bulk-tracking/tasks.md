# Tareas: Seguimiento de bulk

Referencias: [spec.md](spec.md), [plan.md](plan.md)

Estado: T1–T12 completadas. Los checks (29) viven en `tests/bulk-tracking/run.js` y todos pasan. Se corrigió un bug de orden de inicialización (T11).

## Implementado

- [x] T1. Pestaña Seguimiento, tabs y hash routing con tres paneles. RF18.
- [x] T2. Formularios de peso y cintura con validación y persistencia. RF1–RF3, CA2–CA4.
- [x] T3. Métricas: promedio 7d, ritmo semanal, delta de cintura, aviso de inactividad. RF4–RF8.
- [x] T4. Estados y mensajes, incluida la regla de semanas 1–2. RF9, CA5–CA8.
- [x] T5. Gráfico SVG de 8 semanas y tablas con borrado. RF3, RF16, CA17.
- [x] T6. Ajuste semiautomático: aplicar, deshacer, enfriamiento de 14 días, tope ±450 y reflejo en Nutrición. RF10–RF15, CA9–CA12.

## Verificación

- [x] T7. Checks de navegador de CA1–CA17 contra `/bulk/`. 29/29 OK.
- [x] T8. Robustez de `localStorage`: JSON corrupto, tipos erróneos, fechas inexistentes, historial manipulado, claves con HTML y almacenamiento bloqueado. CA13, CA14, RNF2–RNF4.
- [x] T9. Móvil a 375 px sin scroll horizontal, navegación por flechas entre pestañas, pestaña persistida tras recargar. CA16. Lector de pantalla no probado (solo roles y `aria-*` presentes en el DOM).
- [x] T10. Diff limitado a `bulk/index.html` y `specs/bulk-tracking/*`; Entrenamiento y Nutrición sin regresiones.
- [x] T11. Bug: abrir `/bulk/#seguimiento` (o con la pestaña guardada) lanzaba `TypeError … 'entreno'` porque `initTabs()` renderizaba el panel antes de definir `MODES` y `ADJUST_*`, y abortaba el resto del script (formularios muertos). Corregido moviendo `initTabs()` después de `initTracking()`. Sin el fix, 28 de 29 checks fallan.
- [x] T12. Checks versionados en `tests/` (no se publican: el deploy solo copia `firegym`, `flaco` y `bulk`). `npm run test:bulk` desde `tests/`.
## Mejoras opcionales (requieren actualizar el spec primero)

- [ ] M1. Exportar e importar datos en JSON. Ver [plan.md](plan.md) §7.
- [ ] M2. Fecha de inicio del ciclo independiente del tracker de entrenamiento.
- [ ] M3. Conservar el prefijo válido del historial de ajustes y avisar del truncado.
- [ ] M4. Proyección de peso a la semana 15.
