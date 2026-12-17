# apps/dashboard — módulo del dashboard, laboratorio y evidencias (DEF-02)

**Dueño:** sapi-defensa-dashboard · rama `defensa/dashboard`.

Puede tocar:
- todo `apps/dashboard/**` (GridMap, paneles, proyección del mapa);
- `app/dashboard/**`, `app/laboratorio/**`, `app/evidencias/**`.

No toca (pide cambios a Release por Dirección): `shared/schemas/**`, `shared/geo/**`,
`shared/ui/DataTag.tsx`, `data/**`, `evidence/**`, `tools/**`. Los tokens (`shared/tokens/**`)
son de presentación: pedir cambios.

Reglas:
- Geometría solo vía `@shared/geo/geo-core` (contrato `sapi-risk-cells` v1.0.0): marcador en el centroide,
  encuadre = unión de celdas, asignación con borde inclusivo y menor índice.
- SAPI Spread es una grilla separada: selector explícito, nunca la misma leyenda ni capa de color que Risk,
  rótulo "EXPERIMENTAL · RETROSPECTIVO · no es salida del Modelo D"; sin correspondencia Spread→VP.
- Columnas `*_VALIDACION`, `s2_nbr_post_20240212`, `s2_dnbr` solo en la capa "Validación posterior".
- Todo dato se muestra con `DataTag` (clase + fuente).
- Enlace profundo: `/dashboard/#celda/VP-038`.

## Fase 1 (DEF-02-IMPL-F1)

- `DashboardShell`: selector de grilla (Spread deshabilitado, "pendiente de validación (ML-05)"), `GridMap`,
  `CellMatrix` 10×5, `LocatePoint` (C5), panel de celda, `StationPanel` regional, `RankingTable`.
- `lab/LabView`: Modelo D, métricas por fold, fila LSTM vacía, XGBoost, megaevento.
- `contracts.ts`: contratos propuestos de los snapshots que faltan; `pending.ts`: pedidos a Release
  (origen, sha256 del blob, campos); `sources.ts`: conexión de snapshots (hoy `null` → "pendiente de snapshot").
- Todo bloque visual es un `Visual` (`[data-visual]`) con al menos un `DataTag`.

Pruebas propias (aún no incluidas en `npm test` / `npm run test:e2e`; pedido a Release):

```
npx vitest run --config apps/dashboard/vitest.config.ts
npm run build:offline && npx playwright test --config apps/dashboard/playwright.config.ts   # CAPTURAS_DIR opcional
```
