# shared/tokens — sistema de diseño (concepto C "Cartografía operacional")

**Dueño:** sapi-defensa-presentacion. El dashboard pide cambios por Dirección.
Fuente única: `tokens.ts`; `tokens.css` replica los valores (un test lo comprueba).
Elección del concepto visual: el propietario confirmó el concepto C para DEF-02 (DEF-02-GEO-CONTRATO.md); la base no fija nada más.

| Token | Valor | Uso |
|---|---|---|
| `pizarra` | `#1B2430` | fondo |
| `curvas` | `#3A4A5C` | curvas de nivel, bordes, líneas (no apto para texto ni como fondo de texto ámbar/cian) |
| `texto` | `#EEF2F5` | texto principal |
| `ambar` | `#F2B544` | prioridad |
| `cian` | `#7FD1E0` | datos |

## Contrastes medidos (WCAG 2.x)

Calculados con `contrastRatio()` de `tokens.ts` (luminancia relativa sRGB) y fijados en
`tests/unit/tokens-nav.test.ts`. Criterio para texto: ≥ 7:1 (DEF-01 §4.6).

| Primer plano | Fondo | Razón | ≥ 7:1 (texto) |
|---|---|---|---|
| texto `#EEF2F5` | pizarra `#1B2430` | **13,90 : 1** | sí |
| ámbar `#F2B544` | pizarra `#1B2430` | **8,55 : 1** | sí |
| cian `#7FD1E0` | pizarra `#1B2430` | **9,02 : 1** | sí |
| curvas `#3A4A5C` | pizarra `#1B2430` | 1,72 : 1 | no (solo líneas decorativas) |
| texto `#EEF2F5` | curvas `#3A4A5C` | 8,06 : 1 | sí |
| ámbar `#F2B544` | curvas `#3A4A5C` | 4,96 : 1 | **no** |
| cian `#7FD1E0` | curvas `#3A4A5C` | 5,23 : 1 | **no** |

Consecuencias:
- Texto ámbar o cian solo sobre `pizarra`, nunca sobre un relleno `curvas`.
- Las líneas `curvas` sobre `pizarra` (1,72:1) no transmiten información por sí solas; los
  bordes que sí la transmiten (celda seleccionada, foco) usan ámbar o cian.
- Pendiente: medir en el proyector real (el cálculo es sobre sRGB nominal).

Fuentes: solo del sistema (`system-ui`, Segoe UI, Cascadia/Consolas). IBM Plex/Inter
figuran en la pila por si están instaladas; no se descargan (sin CDN).
