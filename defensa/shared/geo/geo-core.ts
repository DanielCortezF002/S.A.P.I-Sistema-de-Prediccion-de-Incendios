/**
 * geo-core — núcleo geoespacial puro (sin DOM, sin framework).
 *
 * Implementa el contrato `sapi-risk-cells` v1.0.0 (DEF-02 §3) y la geometría
 * de celdas del contrato `sapi-spread-grid` (DEF-02 §4). Lo usan la app
 * (dashboard), las pruebas (C1, C2, C5, C6, C8) y tools/import.
 *
 * Reglas del contrato:
 * - CRS EPSG:4326; las celdas son rectángulos en grados.
 * - assign(lat, lon): contención con bordes inclusivos; en un borde
 *   compartido gana el menor índice (equivale a src.geo.grid.assign_cell).
 * - Marcadores en el centroide del rectángulo, nunca en cell_center().
 */

/** [west, south, east, north] en grados. */
export type BBox = readonly [number, number, number, number];
/** [lon, lat] en grados. */
export type LonLat = readonly [number, number];

export interface RiskCell {
  cell_id: string;
  row: number;
  col: number;
  bbox: BBox;
  centroid: LonLat;
}

export interface GridConstants {
  BASE_LON: number;
  BASE_LAT: number;
  COLS: number;
  ROWS: number;
  STEP_LON: number;
  STEP_LAT: number;
}

/** Redondeo a 5 decimales, idéntico a `round(x, 5)` de grid.all_cells(). */
export function round5(x: number): number {
  return Math.round(x * 1e5) / 1e5;
}

function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

export function cellId(index: number): string {
  return `VP-${String(index).padStart(3, "0")}`;
}

/**
 * Construye las celdas desde las constantes de src/geo/grid.py.
 * i = row*COLS + col + 1; row 0 = sur, col 0 = oeste.
 */
export function buildRiskCells(c: GridConstants): RiskCell[] {
  const cells: RiskCell[] = [];
  for (let i = 1; i <= c.COLS * c.ROWS; i++) {
    const row = Math.floor((i - 1) / c.COLS);
    const col = (i - 1) % c.COLS;
    const w = round5(c.BASE_LON + col * c.STEP_LON);
    const s = round5(c.BASE_LAT + row * c.STEP_LAT);
    const e = round5(c.BASE_LON + (col + 1) * c.STEP_LON);
    const n = round5(c.BASE_LAT + (row + 1) * c.STEP_LAT);
    cells.push({
      cell_id: cellId(i),
      row,
      col,
      bbox: [w, s, e, n],
      centroid: [round6((w + e) / 2), round6((s + n) / 2)],
    });
  }
  return cells;
}

export function containsInclusive(b: BBox, lat: number, lon: number): boolean {
  return b[0] <= lon && lon <= b[2] && b[1] <= lat && lat <= b[3];
}

/** Índice numérico de un id VP-xxx. */
export function indexOf(id: string): number {
  return Number.parseInt(id.slice(3), 10);
}

/**
 * Celda que contiene (lat, lon), bordes inclusivos; empate → menor índice.
 * Devuelve null fuera de la grilla.
 */
export function assign(cells: readonly RiskCell[], lat: number, lon: number): string | null {
  let best: RiskCell | null = null;
  for (const c of cells) {
    if (containsInclusive(c.bbox, lat, lon)) {
      if (best === null || indexOf(c.cell_id) < indexOf(best.cell_id)) best = c;
    }
  }
  return best ? best.cell_id : null;
}

/** Centroide [lon, lat] del rectángulo de la celda. */
export function centroid(cells: readonly RiskCell[], id: string): LonLat {
  const c = cells.find((x) => x.cell_id === id);
  if (!c) throw new Error(`celda desconocida: ${id}`);
  const [w, s, e, n] = c.bbox;
  return [(w + e) / 2, (s + n) / 2];
}

/** Unión de los rectángulos (encuadre del mapa, C6). Nunca grid_bounds(). */
export function bboxUnion(cells: readonly RiskCell[]): BBox {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const c of cells) {
    w = Math.min(w, c.bbox[0]);
    s = Math.min(s, c.bbox[1]);
    e = Math.max(e, c.bbox[2]);
    n = Math.max(n, c.bbox[3]);
  }
  return [w, s, e, n];
}

/** Metros por grado de longitud (misma constante que grid.py). */
export function metersPerDegLon(lat: number): number {
  return 111_320 * Math.cos((lat * Math.PI) / 180);
}
export const METERS_PER_DEG_LAT = 111_132;

export interface CellSize {
  widthM: number;
  heightM: number;
  areaKm2: number;
  /** Rótulo C8, p. ej. "≈ 3,8 × 3,9 km (≈ 14,9 km²)". */
  label: string;
}

/** Tamaño nominal de celda en el centro de la grilla (C8). */
export function cellSize(c: GridConstants): CellSize {
  const lat0 = c.BASE_LAT + (c.ROWS * c.STEP_LAT) / 2;
  const widthM = c.STEP_LON * metersPerDegLon(lat0);
  const heightM = c.STEP_LAT * METERS_PER_DEG_LAT;
  const areaKm2 = (widthM * heightM) / 1e6;
  const f1 = (x: number) => x.toFixed(1).replace(".", ",");
  return {
    widthM,
    heightM,
    areaKm2,
    label: `≈ ${f1(widthM / 1000)} × ${f1(heightM / 1000)} km (≈ ${f1(areaKm2)} km²)`,
  };
}

// ---------------------------------------------------------------- Spread

/** Parámetros de la grilla SAPI Spread (contrato sapi-spread-grid). */
export interface SpreadGridSpec {
  nx: number;
  ny: number;
  /** Afín [a, b, c, d, e, f]: x = a*col + b*row + c ; y = d*col + e*row + f (EPSG:32719). */
  transform: readonly [number, number, number, number, number, number];
  /**
   * Malla de esquinas lon/lat precomputada, (ny+1) filas × (nx+1) columnas,
   * aplanada por filas: corners[(r*(nx+1)+c)*2 + 0|1] = lon|lat.
   */
  corners_lonlat: readonly number[];
}

export function spreadCellId(row: number, col: number): string {
  return `G${String(row).padStart(3, "0")}_${String(col).padStart(3, "0")}`;
}

export function parseSpreadCellId(id: string): { row: number; col: number } {
  const m = /^G(\d{3})_(\d{3})$/.exec(id);
  if (!m) throw new Error(`id de celda Spread inválido: ${id}`);
  return { row: Number(m[1]), col: Number(m[2]) };
}

export interface SpreadCellGeom {
  id: string;
  /** Anillo cerrado lon/lat: NO, NE, SE, SO, NO. */
  ring: LonLat[];
  /** Centro en coordenadas proyectadas EPSG:32719 [x, y]. */
  centerUtm: readonly [number, number];
}

/** Geometría de la celda (row, col) a partir de la malla de esquinas. */
export function spreadCellGeom(g: SpreadGridSpec, row: number, col: number): SpreadCellGeom {
  if (row < 0 || row >= g.ny || col < 0 || col >= g.nx) {
    throw new RangeError(`celda fuera de la grilla: (${row}, ${col})`);
  }
  const w = g.nx + 1;
  const at = (r: number, c: number): LonLat => {
    const k = (r * w + c) * 2;
    const lon = g.corners_lonlat[k];
    const lat = g.corners_lonlat[k + 1];
    if (lon === undefined || lat === undefined) throw new RangeError("malla de esquinas incompleta");
    return [lon, lat];
  };
  const [a, b, c0, d, e, f] = g.transform;
  const cx = a * (col + 0.5) + b * (row + 0.5) + c0;
  const cy = d * (col + 0.5) + e * (row + 0.5) + f;
  const nw = at(row, col);
  return {
    id: spreadCellId(row, col),
    ring: [nw, at(row, col + 1), at(row + 1, col + 1), at(row + 1, col), nw],
    centerUtm: [cx, cy],
  };
}
