# Fixture sintético (formato ML-03)

**FIXTURE DE PRUEBA, valores inventados.** Reproduce el *formato* de
`C:\SAPI-COORDINACION\OUTBOX\ML-03-SNAPSHOT-GEO-DEF02\` (CSV por `cell_id`,
GeoJSON RFC 7946, `SHA256SUMS` en LF, `MANIFEST.json` con `capas`) para
probar `tools/import/spread.ts`. No contiene datos de ML-03 salvo
`sapi_spread_grid_contract.json`, copiado sin cambios (es el contrato de la
grilla, no un resultado; sha256 `d3286b3e…d2644`).

No usar fuera de `tests/`.
