/** Contrato sapi-risk-cells a partir de los bytes de src/geo/grid.py. */
import { buildRiskCells, type GridConstants, type RiskCell } from "../../shared/geo/geo-core.ts";
import type { RiskCellsContract } from "../../shared/schemas/types.ts";

const NAMES = ["BASE_LON", "BASE_LAT", "COLS", "ROWS", "STEP_LON", "STEP_LAT"] as const;

/**
 * Lee las constantes de nivel superior (`NOMBRE = literal`) sin ejecutar
 * Python, como hace verify_grid_contract.py con `ast`.
 */
export function parseGridConstants(source: string): GridConstants {
  const out: Partial<Record<(typeof NAMES)[number], number>> = {};
  for (const name of NAMES) {
    const re = new RegExp(`^${name}\\s*(?::\\s*\\w+\\s*)?=\\s*(-?[0-9]+(?:\\.[0-9]+)?)\\s*(?:#.*)?$`, "m");
    const m = re.exec(source);
    if (!m || m[1] === undefined) throw new Error(`constante ${name} no encontrada en grid.py`);
    out[name] = Number(m[1]);
  }
  return out as GridConstants;
}

export function riskContract(
  constants: GridConstants,
  repoHead: string,
  gridSha256: string,
): RiskCellsContract {
  return {
    contract: "sapi-risk-cells",
    version: "1.0.0",
    status:
      "v1.0.0 de la base DEF-03, generado por tools/import desde src/geo/grid.py con git show (solo lectura). Geometría idéntica al borrador DEF-02 1.0.0-draft.",
    source: {
      repo_head: repoHead,
      file: "src/geo/grid.py",
      sha256: gridSha256,
      sha256_nota:
        "sha256 del blob git (fin de línea LF). El borrador DEF-02 registró 25463617…cb0a, que es el mismo archivo con CRLF (checkout con core.autocrlf=true).",
      constants,
    },
    crs: "EPSG:4326 (lon/lat en grados). Las celdas son rectángulos en grados, no cuadrados en EPSG:32719.",
    indexing: "VP-{i:03d}; i = row*COLS + col + 1; row 0 = sur, col 0 = oeste",
    assignment_rule:
      "Un punto pertenece a la celda cuyo rectángulo lo contiene con bordes inclusivos; si cae en un borde compartido gana el menor índice (equivale a src.geo.grid.assign_cell).",
    marker_rule: "Marcadores y etiquetas en el centroide del rectángulo; nunca en src.geo.grid.cell_center().",
    cells: buildRiskCells(constants),
  };
}

/** Compara la geometría con el borrador DEF-02; devuelve diferencias (vacío = igual). */
export function diffCells(a: readonly RiskCell[], b: readonly RiskCell[]): string[] {
  const diffs: string[] = [];
  if (a.length !== b.length) diffs.push(`cantidad ${a.length} ≠ ${b.length}`);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i] as RiskCell;
    const y = b[i] as RiskCell;
    const same =
      x.cell_id === y.cell_id &&
      x.row === y.row &&
      x.col === y.col &&
      x.bbox.every((v, k) => Math.abs(v - (y.bbox[k] as number)) < 1e-9) &&
      x.centroid.every((v, k) => Math.abs(v - (y.centroid[k] as number)) < 1e-9);
    if (!same) diffs.push(`${x.cell_id}: ${JSON.stringify(x)} ≠ ${JSON.stringify(y)}`);
  }
  return diffs;
}
