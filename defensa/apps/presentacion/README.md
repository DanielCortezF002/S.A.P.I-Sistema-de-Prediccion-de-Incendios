# apps/presentacion — presentación de defensa (DEF-01, concepto C)

**Dueño:** sapi-defensa-presentacion · rama `defensa/presentacion` · ruta `/presentacion/`.

| Carpeta | Contenido |
|---|---|
| `motor/` | TS puro, sin React: tipos, navegación `sección › diapositiva › beat`, teclado, cronómetro, retorno de demos, gestos, reductor de estado, vista cartográfica, mensajes del expositor |
| `contenido/` | `deck.ts` (16 secciones + anexos, notas privadas, demos) y `evidencias.ts` (catálogo EV-xx con SHA) |
| `componentes/` | Adaptador React: `Presentacion` (vista pública y ventana de expositor), `Escenario`, `Lamina`, `Menus`, `Expositor`, `piezas` |
| `presentacion.css` | Retícula 16:9 en unidades de contenedor, retrato, menús, demo, expositor |
| `qa/capturar.ts` | Capturas PNG reales de cada diapositiva (`qa/capturas/`) |
| `docs/DECISIONES.md` | Registro de decisiones (qué se reutilizó de ExpoSmart, qué se descartó) |
| `navigation.ts` | Lógica de la base que aún usa `tests/unit/tokens-nav.test.ts` (no se usa en el deck) |

## Uso en sala

- Abrir `http://127.0.0.1:4173/presentacion/` (servidor local: `tools/serve-offline.ps1`); duración opcional `?dur=<min>`.
- `F` pantalla completa · `S` vista de expositor (segunda ventana; si no se puede, panel en la misma ventana) · `?` ayuda.
- Teclas: →/Espacio/Enter/AvPág, ←/Retroceso/RePág, Inicio/Fin, `1`–`9`, `0` (=10), Mayús+`1`…`6` (=11…16), `G` índice, `D` demos, `A` anexos, `T`/Mayús+`T` cronómetro, `B`/`.` negro, `W` blanco, `R` reiniciar, `H` HUD.
- Táctil: deslizar, tocar mitades, mantener = índice.
- Enlace directo: `#s/<sección>/<diapositiva>/<beat>` (p. ej. `#s/7/2/1`; anexos `#s/A/1`).

## Pruebas

- `npm test`: `tests/unit/presentacion-{motor,crono,contenido}.test.ts`.
- `npm run build:offline && npm run test:e2e`: `tests/e2e/presentacion.spec.ts` (red bloqueada).
- Capturas: `npm run build:offline && node apps/presentacion/qa/capturar.ts`.

## Reglas

- Toda afirmación cita IDs del catálogo; lo pendiente se rotula «Pendiente de validación», nunca con valores de ejemplo.
- Modelo D: «Prototipo exploratorio; ranking relativo, no probabilidad calibrada.» LSTM: no entrenada. Piloto ML-03: no es un modelo de propagación entrenado. Simulaciones: SIMULADO visible.
- No toca `shared/schemas`, `shared/geo`, `shared/ui`, `data/`, `evidence/`, `tools/` (Release).
