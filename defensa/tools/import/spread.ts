/**
 * Conversión del formato ML-03 (OUTBOX/ML-03-SNAPSHOT-GEO-DEF02) al formato
 * de la app: CSV por cell_id → capas JSON base64; GeoJSON → snapshot validado.
 * Verifica SHA256SUMS antes de leer nada. Solo lectura de la carpeta de entrada.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { epsg32719ToLonLat } from "../../shared/geo/utm.ts";
import { parseSpreadCellId } from "../../shared/geo/geo-core.ts";
import { chooseQuantization, encodeValues } from "../../shared/geo/raster.ts";
import {
  VALIDATION_ONLY,
  type Clase,
  type Fuente,
  type Snapshot,
  type SpreadCapa,
  type SpreadGridContract,
  type SpreadGridFile,
  type SpreadLayer,
} from "../../shared/schemas/types.ts";
import {
  validateObservations,
  validateSpreadContract,
  validateSpreadGrid,
  validateSpreadLayer,
} from "../../shared/schemas/validate.ts";
import { sha256 } from "../lib/util.ts";

export interface Sha256Entry {
  file: string;
  sha256: string;
}

/** Lee SHA256SUMS (formato `<hex>  <archivo>`, LF) y verifica cada archivo. */
export function verifySha256Sums(dir: string): Sha256Entry[] {
  const text = readFileSync(join(dir, "SHA256SUMS"), "utf8");
  if (text.includes("\r")) throw new Error("SHA256SUMS con CRLF: se esperaba LF");
  const entries: Sha256Entry[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    if (!m || !m[1] || !m[2]) throw new Error(`línea inválida en SHA256SUMS: ${line}`);
    const actual = sha256(readFileSync(join(dir, m[2])));
    if (actual !== m[1]) throw new Error(`sha256 distinto para ${m[2]}: esperado ${m[1]}, obtenido ${actual}`);
    entries.push({ file: m[2], sha256: m[1] });
  }
  return entries;
}

/** Parser CSV mínimo (RFC 4180: comillas dobles, comas dentro de comillas). */
export function parseCsv(text: string): { header: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const header = rows.shift() ?? [];
  return { header, rows };
}

/** grid.json: malla de esquinas lon/lat (ny+1)×(nx+1) desde la transformación afín. */
export function buildGridFile(c: SpreadGridContract): SpreadGridFile {
  const [a, b, x0, d, e, y0] = c.transform_affine_abcdef;
  const corners: number[] = [];
  for (let r = 0; r <= c.ny; r++) {
    for (let col = 0; col <= c.nx; col++) {
      const x = a * col + b * r + x0;
      const y = d * col + e * r + y0;
      const [lon, lat] = epsg32719ToLonLat(x, y);
      corners.push(Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6);
    }
  }
  const g: SpreadGridFile = {
    grid: "sapi-spread",
    contract_version: c.version,
    dataset: c.dataset,
    estado: c.estado,
    crs_origen: "EPSG:32719",
    nx: c.nx,
    ny: c.ny,
    transform: [...c.transform_affine_abcdef],
    cell_id: "G{row:03d}_{col:03d}",
    corners_lonlat: corners,
  };
  const v = validateSpreadGrid(g);
  if (!v.ok) throw new Error(`grid.json inválido: ${v.errors.join("; ")}`);
  return g;
}

function cellIndex(c: SpreadGridContract, id: string): number {
  const { row, col } = parseSpreadCellId(id);
  if (row >= c.ny || col >= c.nx) throw new Error(`celda fuera de la grilla: ${id}`);
  return row * c.nx + col;
}

function num(s: string | undefined): number | null {
  if (s === undefined || s.trim() === "") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

export interface LayerOrigin {
  clase: Clase;
  fuente: Fuente;
  sha256: string;
  capa: SpreadCapa;
  unidades?: Record<string, string>;
}

/**
 * CSV estático (una fila por cell_id) → una capa por columna numérica.
 * Columnas posteriores al evento solo se aceptan si capa = validacion_posterior.
 */
export function csvToLayers(text: string, c: SpreadGridContract, o: LayerOrigin): SpreadLayer[] {
  const { header, rows } = parseCsv(text);
  const idCol = header.indexOf("cell_id");
  if (idCol < 0) throw new Error("el CSV no tiene columna cell_id");
  const layers: SpreadLayer[] = [];
  for (let k = 0; k < header.length; k++) {
    const col = header[k] as string;
    if (k === idCol) continue;
    if (VALIDATION_ONLY.test(col) && o.capa !== "validacion_posterior") {
      throw new Error(`columna ${col} es posterior al evento: solo permitida en la capa validacion_posterior`);
    }
    const values: Array<number | null> = new Array<number | null>(c.nx * c.ny).fill(null);
    let numeric = 0;
    for (const r of rows) {
      const v = num(r[k]);
      if (v !== null) numeric++;
      values[cellIndex(c, r[idCol] as string)] = v;
    }
    if (numeric === 0) continue; // columna sin valores numéricos (p. ej. texto)
    const q = chooseQuantization(values);
    layers.push(finishLayer({ id: col, values, q, c, o, unidad: o.unidades?.[col] ?? "sin_unidad" }));
  }
  return layers;
}

/**
 * CSV disperso por paso (cell_id, t_paso_utc, …) → una capa por paso con la
 * columna indicada (p. ej. n_det). Clase temporal: dinamica_causal.
 */
export function stepsCsvToLayers(
  text: string,
  c: SpreadGridContract,
  o: LayerOrigin,
  valueColumn = "n_det",
): SpreadLayer[] {
  const { header, rows } = parseCsv(text);
  const iId = header.indexOf("cell_id");
  const iT = header.indexOf("t_paso_utc");
  const iV = header.indexOf(valueColumn);
  if (iId < 0 || iT < 0 || iV < 0) throw new Error("CSV de pasos sin cell_id, t_paso_utc o la columna de valor");
  const byStep = new Map<string, Array<number | null>>();
  for (const r of rows) {
    const t = r[iT] as string;
    let arr = byStep.get(t);
    if (!arr) {
      arr = new Array<number | null>(c.nx * c.ny).fill(null);
      byStep.set(t, arr);
    }
    arr[cellIndex(c, r[iId] as string)] = num(r[iV]);
  }
  const steps = [...byStep.keys()].sort();
  return steps.map((t) => {
    const values = byStep.get(t) as Array<number | null>;
    const q = chooseQuantization(values);
    return finishLayer({ id: `${valueColumn}@${t}`, values, q, c, o, unidad: o.unidades?.[valueColumn] ?? "conteo", t });
  });
}

function finishLayer(p: {
  id: string;
  values: Array<number | null>;
  q: ReturnType<typeof chooseQuantization>;
  c: SpreadGridContract;
  o: LayerOrigin;
  unidad: string;
  t?: string;
}): SpreadLayer {
  const layer: SpreadLayer = {
    id: p.id,
    clase: p.o.clase,
    fuente: p.o.fuente,
    sha256: p.o.sha256,
    dtype: p.q.dtype,
    nodata: p.q.nodata,
    scale: p.q.scale,
    offset: p.q.offset,
    unidad: p.unidad,
    capa: p.o.capa,
    ...(p.t !== undefined ? { t_utc: p.t } : {}),
    nx: p.c.nx,
    ny: p.c.ny,
    encoding: "base64-le",
    data: encodeValues(p.values, p.q),
  };
  const v = validateSpreadLayer(layer);
  if (!v.ok) throw new Error(`capa ${p.id} inválida: ${v.errors.join("; ")}`);
  return layer;
}

/** GeoJSON de observaciones ML-03 → snapshot validado (contrato observations-geojson). */
export function geojsonToSnapshot(
  text: string,
  id: string,
  clase: Clase,
  fuente: Fuente,
  fileSha256: string,
  rotulo?: string,
): Snapshot {
  const fc = JSON.parse(text) as unknown;
  const v = validateObservations(fc);
  if (!v.ok) throw new Error(`GeoJSON ${id} inválido: ${v.errors.slice(0, 5).join("; ")}`);
  return {
    id,
    clase,
    fuente,
    sha256: fileSha256,
    contrato: "observations-geojson@1.0.0",
    ...(rotulo ? { rotulo } : {}),
    valor: fc,
  };
}

export function readSpreadContract(dir: string): SpreadGridContract {
  const c = JSON.parse(readFileSync(join(dir, "sapi_spread_grid_contract.json"), "utf8")) as unknown;
  const v = validateSpreadContract(c);
  if (!v.ok) throw new Error(`sapi_spread_grid_contract.json no cumple el esquema: ${v.errors.join("; ")}`);
  return c as SpreadGridContract;
}
