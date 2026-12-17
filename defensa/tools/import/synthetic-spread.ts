/**
 * Fixture SINTÉTICO de SAPI Spread para probar el formato de entrega
 * (grid.json + capa base64). clase = simulado. No representa datos reales;
 * los datos de Spread de ML-03 quedan pendientes de ML-05.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeValues } from "../../shared/geo/raster.ts";
import type { Fuente, Snapshot, SpreadGridContract, SpreadLayer } from "../../shared/schemas/types.ts";
import { sha256 } from "../lib/util.ts";
import { buildGridFile } from "./spread.ts";

export const SYNTHETIC_ROTULO = "SIMULADO · fixture de formato; no representa datos de SAPI Spread";

export function syntheticSpread(): Snapshot[] {
  const self = fileURLToPath(import.meta.url);
  // sha256 del propio generador (normalizado a LF): identifica qué código produjo el fixture
  const genSha = sha256(readFileSync(self, "utf8").replace(/\r\n/g, "\n"));
  const fuente: Fuente = { repo: "sapi-defensa-2026", ruta: "tools/import/synthetic-spread.ts", sha_origen: "no-versionado" };
  const contract: SpreadGridContract = {
    contract: "sapi-spread-grid",
    version: "1.0.0",
    dataset: "ml03_grid375_fixture_sintetico",
    estado: "EXPERIMENTAL · SIMULADO · fixture de formato",
    crs: "EPSG:32719",
    res_m: 375,
    nx: 4,
    ny: 3,
    transform_affine_abcdef: [375, 0, 247125, 0, -375, 6357750],
    cell_id: "G{row:03d}_{col:03d}",
  };
  const grid = buildGridFile(contract);
  const values = Array.from({ length: contract.nx * contract.ny }, (_, i) => (i % 5 === 4 ? null : (i * 7) % 20));
  const q = { dtype: "uint8" as const, nodata: 255, scale: 0.05, offset: 0 };
  const layer: SpreadLayer = {
    id: "valor_sintetico",
    clase: "simulado",
    fuente,
    sha256: genSha,
    ...q,
    unidad: "fraccion",
    capa: "pre_incendio",
    nx: contract.nx,
    ny: contract.ny,
    encoding: "base64-le",
    data: encodeValues(values.map((v) => (v === null ? null : v * 0.05)), q),
  };
  return [
    {
      id: "spread-fixture-grid",
      titulo: "SAPI Spread · grilla sintética 4×3 (formato)",
      clase: "simulado",
      fuente,
      sha256: genSha,
      contrato: "sapi-spread-grid@1.0.0",
      rotulo: SYNTHETIC_ROTULO,
      valor: grid,
    },
    {
      id: "spread-fixture-layer",
      titulo: "SAPI Spread · capa sintética (formato base64 Uint8)",
      clase: "simulado",
      fuente,
      sha256: genSha,
      contrato: "sapi-spread-layer@1.0.0",
      rotulo: SYNTHETIC_ROTULO,
      valor: layer,
    },
  ];
}
