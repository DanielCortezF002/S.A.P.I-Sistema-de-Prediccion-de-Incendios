# DEF-01 · Registro de decisiones de diseño (Fase 1)

Responsable: sapi-defensa-presentacion · rama `defensa/presentacion` · base `a3a21a6`.
Diseño aprobado que se implementa (no se rediseñó): `DEF-01-NARRATIVA.md` + `DEF-01-NARRATIVA-ADENDA-1.md`
(prevalece donde difieren), `DEF-01-CATALOGO-EVIDENCIAS.md`, `DEF-01-CONCEPTO.md` §4–§6 y `DEF-02-GEO-CONTRATO.md` §3–§6.

## 1. Qué se reutilizó de ExpoSmart y por qué

ExpoSmart (`C:\SAPI-EXPOSMART-2026`, HEAD `81855594e6646636328dc48d9ed5a70405b11d3c`) se leyó en modo solo lectura.
No se copió código JavaScript: se portaron **reglas probadas** a TypeScript puro.

| Pieza | Origen (SHA del último cambio) | Cómo se reutiliza | Por qué |
|---|---|---|---|
| Teclas del clicker (→/Espacio/Enter/AvPág, ←/Retroceso/RePág, Inicio/Fin, `B`/`.`, `F`, `R`, `H`) | `js/motor/presenter.js` @ `cdf94107fc0a0329ff0975ea9218d7023dc25f70` | `motor/teclado.ts` (función pura evento → comando) | Probadas en ExpoSmart con clicker real |
| F5 ignorado, Ctrl+F5 nativo; un solo listener | mismo archivo, `onKey` | `teclaAComando` devuelve `ignorar`; un `keydown` en `window` | Un clicker que manda F5 no debe recargar |
| No interceptar teclas con foco en controles, salvo AvPág/RePág | mismo archivo, `CONTROL_SEL` | Dos niveles: **texto** (solo AvPág/RePág/Esc) y **botón** (solo se ceden Espacio/Enter) | Mejora: en ExpoSmart una flecha con foco en un botón no avanzaba; aquí sí |
| Modelo `escena › beat` | mismo archivo | Generalizado a `sección › diapositiva › beat` con datos en `contenido/deck.ts` | DEF-01-CONCEPTO §1.2: el número fijo de escenas era una brecha |
| «Nada avanza solo» | mismo archivo (cabecera) | El cronómetro solo sugiere recortes; ningún temporizador navega | Regla de sala |
| Formas por clase (no solo color) | `DECISIONES-DISENO.md §5` vía `shared/ui/DataTag` | `FormaClase` usa las mismas cuatro formas que `DataTag` | Accesibilidad y proyector |
| Escala `--u` (1 % del marco 16:9; texto ≥ 28 px a 1920) | `css/tokens.css` @ `d362a87b8f7251f5488388e23fe1886779280196` | `--u: 1cqw` sobre el marco (unidades de contenedor) y escala tipográfica en `u` | Si cabe a una resolución 16:9 cabe a todas; probado a 1920/1366/1280 |
| Criterio de contraste ≥ 7:1 | `docs/design/CONTRASTES.md` | Prueba Playwright que mide **todo el texto renderizado** de las 41 diapositivas | Se mide lo que se ve, no solo los tokens |
| Fotos de terreno | `assets/field/bomberos-{la-cruz,vina-del-mar,quillota}-01.jpg` @ `81855594` (Quillota con patentes difuminadas) | Copia byte a byte en `public/presentacion/terreno/` (sha256 abajo) | ADENDA-1 §4: son las únicas fotos localizadas, identificación confirmada por el autor |

sha256 de las fotos (idénticos al origen): La Cruz `fc92ce86…1fcb`, Quillota `25a84cae…2d27`, Viña del Mar `4c9fa9be…133b`.

## 2. Qué se descartó (y por qué)

| Descartado | Motivo |
|---|---|
| Scripts globales `window.SapiX` de ExpoSmart | La base fija Next 16 + TS estricto; el motor quedó en módulos puros testeables |
| `file://` como modo offline | No funciona con el export de Next (probado por Release); offline = servidor local |
| Laboratorio ilustrativo (autómata de ExpoSmart, D3) en esta fase | Prioridad «fiable en sala»; D3 es opcional (O). Queda declarado en el menú con rótulo **SIMULADO** y respaldo «pendiente» |
| Relieve Copernicus DEM / línea de costa como fondo | No hay capa aprobada en `data/snapshots/`; dibujar relieve inventado sería un dato sin fuente. El escenario usa una **retícula lon/lat de 0,1°** y la grilla real del snapshot |
| Ubicación de la estación DMC 330007 en el mapa | Sus coordenadas no están en el catálogo; se nombra como dato regional, sin punto |
| Conteos FIRMS por celda de feb-2024 | Defecto `cell_center` (EV-27, D7) y C3 pendiente |
| Métricas PR-AUC/ROC-AUC/hit@K y cifras de rendimiento de INV-01 en diapositivas | Regla dura; solo el Lab con aviso PRELIMINAR; INV-01 solo atribuido (anexo A4, sin cifras) |
| Nombre del comandante en la diapositiva 14 | Va en las notas privadas; la diapositiva dice «comandante, Bomberos de La Cruz» |
| Control remoto desde el teléfono (T2/T3) | Fase 2 (DEF-01 §6) |
| `useSearchParams` de Next | Exige Suspense en export estático; se lee `window.location` tras montar |

## 3. Decisiones de implementación

1. **Motor sin React.** `motor/` (tipos, motor, teclado, cronómetro, retorno, gestos, estado, vista, sincronía) no importa React ni el DOM. `estado.ts` es un reductor `comando → {estado, efectos}`; el componente solo ejecuta efectos (pantalla completa, ventana, almacenamiento).
2. **Hash** `#s/<sección>/<diapositiva>/<beat>` (1-based; diapositiva y beat opcionales; anexos `#s/A/n`). Recarga y enlace directo restauran la posición exacta.
3. **Demos dentro de la presentación.** Cada demo con ruta existente se abre en un iframe del mismo origen con la barra «← Volver a …» (variante *demo* de la retícula). La presentación sigue montada debajo: el retorno a `{sección, diapositiva, beat, zoom}` es exacto y sin reanimar. Además se cumple el contrato de la narrativa §5: `?volver=#s/…&zoom=Z…` en la URL de la demo y `sessionStorage` (`sapi-defensa:retorno`, con try/catch). Si alguna ruta de la plataforma vuelve a `/presentacion/?volver=…`, la presentación restaura ese punto.
   Volver: botón, `Esc`, `Retroceso` y también →/AvPág/←/RePág (el clicker no deja al expositor atrapado). Con el foco dentro del iframe, `Esc` también vuelve (se escucha el documento del iframe, mismo origen).
4. **Rutas de demo** (base `a3a21a6`): Risk `/dashboard/#celda/VP-038`, Lab `/laboratorio/`, Evidencias `/evidencias/` existen. **Spread (`/spread`) y Arquitectura (`/arquitectura`) no existen**: quedan declaradas en el deck con estado «pendiente» y su respaldo (Arquitectura muestra el plano estático de la sección 6). D3 ilustrativo: pendiente, rótulo SIMULADO.
5. **Enlaces de fuente** (`DataTag` → `/evidencias/#id`) se interceptan y se abren como demo de Evidencias, para no abandonar la presentación.
6. **Beat «play»** (sección 11): avanzar al beat de acción abre la demo con el clicker; volver deja el beat de acción y el siguiente → avanza.
7. **Zoom semántico.** Un único SVG persistente; se anima solo el cambio de nivel/capa/foco (750 ms, `ease-out`). Con `prefers-reduced-motion` no hay paneo y el contenido entra con fundido de 120 ms. Marcadores en el **centroide** del snapshot `sapi-risk-cells` (nunca `cell_center`). Risk y Spread nunca comparten capa; Spread solo como contorno (la malla real no entra en snapshots hasta ML-05).
8. **Cronómetro.** Sin `?dur=` no hay minutos (solo pesos). `?dur=<min>` o campo en la vista de expositor (se guarda en `localStorage`). Presupuesto = duración × peso; ritmo = Σ(tᵢ − pᵢ) de secciones previas + exceso de la actual; avisos al 80/100 %; recortes según NARRATIVA §3.2 (D3 a anexo, luego C pendientes 4, 6, 9, 12, 13, 14) cuando el desfase supera 10 %. Nunca avanza solo.
9. **Vista de expositor.** `S` abre `/presentacion/?vista=expositor` en otra ventana; la pública es la única dueña del estado y lo emite por `BroadcastChannel`; el expositor envía comandos (también por teclado). **Funcionó** en Chromium (Playwright: dos páginas del mismo contexto, navegación, duración y aviso «la vista pública no está en pantalla completa»). Si no hay `BroadcastChannel` o el navegador bloquea la ventana emergente, `S` muestra el **panel en la misma ventana** (también probado). Pendiente: verificarlo en el navegador del equipo de la defensa.
10. **Táctil.** Puntero `touch/pen` sobre la presentación (`touch-action: pan-y`): deslizar ≥ 50 px con dominio horizontal, tocar mitad izquierda/derecha, mantener ≥ 600 ms quieto = índice. Se ignora si empieza en controles, en la demo (iframe, `data-gesto="libre"`) o con dos dedos: el paneo del mapa del dashboard nunca navega la presentación. Al abrir el índice manteniendo, el clic sintético de soltar se suprime (fallo real encontrado en pruebas: elegía una entrada del índice). Los deslizamientos no tienen límite de tiempo (bajo carga el navegador entrega eventos tarde y no hay paneo en la lámina con que confundirlos).
11. **Pantalla completa** sobre `document.documentElement` (incluye la demo); tecla `F` y botón visible en el pie.
12. **Retrato (390 × 844).** El marco deja de ser 16:9: barra, escenario 16:9, ficha y pie apilados con desplazamiento vertical; sin desplazamiento horizontal (probado).
13. **Contenido.** `contenido/deck.ts` (16 secciones + anexos) y `contenido/evidencias.ts` (catálogo tipado con SHA). Una prueba unitaria exige que toda afirmación, tabla, plano e imagen cite un ID del catálogo, y escanea frases prohibidas (LSTM entrenada/validada, probabilidad calibrada, validación institucional, resultados SUS, métricas, rúbricas, valores de ejemplo). Lo que no existe se muestra como **Pendiente de validación**.
14. **Nombre del sistema** en un solo campo (`NOMBRE_SISTEMA`). Docentes sin cargo. Objetivos con la Tabla 8 del Informe Hito 2 v2.0 (EV-40); sus «estados documentados» se encienden en la sección 16.
15. **Fuentes tipográficas:** pila del sistema de `shared/tokens` (no hay archivos de fuente en el repo; sin CDN).
16. Se reemplazó el placeholder de la base (`Deck.tsx`, `slides.ts`). `navigation.ts` se conserva porque `tests/unit/tokens-nav.test.ts` (Release) lo usa. Se actualizaron las dos pruebas de la presentación en `tests/e2e/platform.spec.ts` al nuevo contrato (`#s/<sección>/…`).
