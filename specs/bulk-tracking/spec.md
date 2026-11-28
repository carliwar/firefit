# Spec: Seguimiento de bulk (peso, cintura y ajuste calórico)

Estado: as-built (documenta lo implementado en `bulk/index.html`, commits `ddab5ca` y `555bb0d`). Los cambios futuros parten de este documento.

## 1. Objetivo

Pestaña **📈 Seguimiento** en `/bulk` para vigilar que el ciclo de volumen de 15 semanas suba de peso al ritmo correcto sin disparar la cintura. La pestaña calcula el ritmo semanal, sugiere ajustes de calorías y, con confirmación del usuario, los aplica al plan de Nutrición.

URL publicada: `https://carliwar.github.io/firefit/bulk/` (hash `#seguimiento`).

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Ubicación | Tercera pestaña de `bulk/index.html`, después de Entrenamiento y Nutrición |
| Datos | Solo `localStorage` del navegador. Sin backend ni cuentas |
| Registros | Peso diario (en ayunas) y cintura cada ~2 semanas. Un valor por fecha; guardar en la misma fecha sobrescribe |
| Ritmo objetivo | 0.25–0.4 kg/sem (mostrado). Banda de acción: < 0.2 o > 0.5 kg/sem |
| Ajuste | Semiautomático: la app sugiere, el usuario aplica o deshace. Nunca cambia calorías sin un clic |
| Paso y tope | ±150 kcal por ajuste, acumulado máximo ±450 kcal |
| Enfriamiento | 14 días entre ajustes |
| Semanas 1–2 | Sin ajustes: el peso sube por agua y glucógeno |
| Conversión | 1 g de carbohidrato = 4 kcal. 130 kcal ≈ 100 g de arroz cocido (redondeo a 5 g) |
| Gráfico | SVG propio, sin librerías. Últimas 8 semanas |
| Semana del ciclo | Se toma del tracker de entrenamiento (`plan15w:tracker`) |

## 3. Requisitos funcionales

### Registro
- RF1. Formulario de peso (kg) y de cintura (cm), cada uno con fecha (por defecto hoy, `max` = hoy) y valor.
- RF2. Validación: fecha real `YYYY-MM-DD` (2000–2100) y no futura; valor con 1–3 enteros y hasta 2 decimales (coma o punto); peso 30–250, cintura 40–200. Errores en `role="alert"`.
- RF3. Tablas de registros (más reciente primero) con botón de eliminar por fila y `aria-label` con la fecha.

### Métricas
- RF4. Tarjetas: último peso, promedio de 7 días, ritmo semanal (kg/sem con signo), cintura actual con delta.
- RF5. Promedio de 7 días: ventana de 7 días terminada en el último pesaje; requiere **≥ 4 pesajes**, si no es `null`.
- RF6. Ritmo semanal = promedio 7d actual − promedio 7d de hace 7 días. Ritmo previo = promedio de hace 7 días − el de hace 14 días.
- RF7. Delta de cintura: contra el registro más reciente con ≥ 10 días de antigüedad. Sin referencia, muestra "aún sin referencia de hace 10 días o más".
- RF8. Si pasan > 3 días desde el último peso, se añade el aviso "Llevas N días sin pesarte".

### Estado y mensaje (`role="status"`, `aria-live="polite"`)

| Condición | Estado | Tono |
|---|---|---|
| Sin pesos | `nodata` | info |
| Semana ≤ 2 | `adapt` | adapt |
| Ritmo no calculable | `nodata` | info |
| 0.2 ≤ ritmo ≤ 0.5 | `ok` | ok |
| Ritmo < 0.2, una semana | `watch-low` | watch |
| Ritmo < 0.2, dos semanas seguidas | `low` | adjust |
| Ritmo > 0.5, una semana | `watch-high` | watch |
| Ritmo > 0.5, dos semanas seguidas | `high` | adjust |

- RF9. El ritmo previo se ignora si hubo un ajuste en los últimos 20 días, para no confundir el efecto del cambio.

### Ajuste calórico
- RF10. Solo en semana > 2 y estado `low` (sube +150) o `high` (baja −150).
- RF11. Estados del ajuste: `none`, `available`, `cooldown` (< 14 días desde el último), `cap` (el siguiente paso superaría ±450).
- RF12. Botón "Aplicar ajuste" visible solo en `available`. Botón "Deshacer último ajuste" visible si hay historial.
- RF13. En `cooldown` el mensaje indica fecha del último ajuste y fecha hasta la cual esperar.
- RF14. El ajuste activo se refleja en Nutrición: kcal totales y carbohidratos (`kcal/4` g) con proteína y grasa sin cambio, más una nota con el equivalente en arroz. Las tablas de comidas siguen mostrando el plan base.
- RF15. Al aplicar o deshacer se re-renderiza Seguimiento y Nutrición sin recargar.

### Visualización y navegación
- RF16. Gráfico SVG con puntos de peso diario y línea de promedio 7d, `role="img"` con `aria-label`. Sin datos: "Aún no hay datos para graficar."
- RF17. Cabecera con "Semana N de 15" y el ritmo objetivo.
- RF18. Tabs con hash routing (`#seguimiento`), persistencia de la pestaña activa y botón flotante coherentes con tres paneles.

## 4. Modelo de datos (`localStorage`)

| Clave | Forma | Notas |
|---|---|---|
| `plan15w:weights` | `{ weights: { "YYYY-MM-DD": kg }, waists: { "YYYY-MM-DD": cm } }` | Se sanea al leer: se descartan fechas o valores inválidos |
| `plan15w:adjust` | `{ kcal: n, history: [{ date, delta }] }` | `delta` ∈ {+150, −150}, fechas no decrecientes, \|suma\| ≤ 450. `kcal` se recalcula desde `history` |
| `plan15w:tracker` | Existente (entrenamiento) | Solo lectura desde Seguimiento: `totalWeeksCompleted`, `cycleComplete` |

Semana del ciclo: `cycleComplete ? 15 : totalWeeksCompleted + 1`.

## 5. Requisitos no funcionales

- RNF1. Español, sin dependencias externas, CSS y JS inline.
- RNF2. Sin XSS: el contenido dinámico se inserta con `textContent` y nodos DOM, nunca `innerHTML`.
- RNF3. Resistente a datos corruptos o manipulados en `localStorage` (JSON inválido, tipos erróneos, historial incoherente).
- RNF4. Tolera `localStorage` no disponible: muestra "No se pudo guardar…" y no rompe la página.
- RNF5. Accesible: etiquetas en inputs, `inputmode="decimal"`, regiones `aria-live`, foco por teclado.
- RNF6. "Hoy" en hora local; aritmética de días en UTC (sin saltos por DST).
- RNF7. Impresión: los paneles se muestran todos (`.tab-panel { display:block !important }`).

## 6. Criterios de aceptación (Given / When / Then)

- CA1. Given sin datos, When abro `#seguimiento`, Then veo "Registra tu primer peso…", tarjetas en "—" y gráfico vacío.
- CA2. Given un peso con fecha futura o fuera de 30–250, When guardo, Then se rechaza con mensaje y no se persiste.
- CA3. Given "77,5" o "77.5", When guardo, Then se guarda 77.5. Given "7a" o "1234", Then error.
- CA4. Given una fecha ya registrada, When guardo otro valor, Then reemplaza el anterior.
- CA5. Given 3 pesajes en una ventana de 7 días, Then el promedio 7d es "—". Given 4, Then se calcula.
- CA6. Given semana ≤ 2, When el ritmo es cualquiera, Then el estado es `adapt` y no hay botón de ajuste.
- CA7. Given semana > 2 y dos semanas con ritmo < 0.2, Then estado `low` y botón "+150 kcal". Given solo una, Then `watch-low` sin botón.
- CA8. Given ritmo > 0.5 dos semanas seguidas, Then estado `high` y botón "−150 kcal".
- CA9. Given aplico +150, When abro Nutrición, Then los kcal suben 150, los carbos suben 38 g, P y G no cambian, y aparece la nota de ajuste.
- CA10. Given un ajuste hace < 14 días, Then estado `cooldown`, sin botón y con la fecha de fin de espera.
- CA11. Given ajuste acumulado de ±450, Then estado `cap` y sin botón en esa dirección.
- CA12. Given un ajuste aplicado, When pulso Deshacer, Then vuelve al estado anterior en ambas pestañas.
- CA13. Given `plan15w:adjust` manipulado (delta 999, suma > 450 o fechas desordenadas), When cargo, Then se trunca en la primera entrada inválida y la app no falla.
- CA14. Given JSON corrupto en `plan15w:weights`, When cargo, Then se trata como vacío.
- CA15. Given una cintura de hace ≥ 10 días, Then se muestra el delta con signo en cm.
- CA16. Given un viewport de 375 px, Then no hay scroll horizontal y las tablas de registros hacen scroll interno.
- CA17. Given eliminar un registro, Then desaparece de la tabla y las métricas se recalculan.

## 7. Fuera de alcance

Backend, sincronización entre dispositivos, exportar/importar datos, recordatorios o notificaciones, fotos, porcentaje de grasa, ajuste automático sin confirmación, extraer el JS a archivos compartidos, publicar los tests en GitHub Pages.

## 8. Riesgos y supuestos

- R1. Los datos viven solo en un navegador. Borrar datos del sitio los pierde. Está avisado en la pestaña.
- R2. La semana del ciclo depende del tracker de entrenamiento. Si el usuario salta semanas o no marca días, la regla de "semanas 1–2" y la etiqueta "Semana N" se desvían del calendario real.
- R3. El ritmo se evalúa por ventanas de pesajes, no por calendario. Con pocos pesajes el estado queda en `nodata`.
- R4. `adjustSanitize` descarta todo el historial posterior a la primera entrada inválida, lo que puede revertir ajustes legítimos si un dato se corrompe.
- R5. Supuesto: peso base 77.5 kg y mantenimiento ~2750–2800 kcal (plan de Nutrición). Los umbrales no se personalizan.
- R6. Reglas nutricionales como orientación personal, no consejo médico.
- R7. Orden de inicialización: `initTabs()` debe llamarse al final del script, después de definir `MODES`, `ADJUST_*` y `initTracking()`, porque abrir `#seguimiento` renderiza el panel durante el arranque.
