/**
 * Validadores Ajv (draft 2020-12) de los contratos. Solo Node (tools/ y tests/);
 * la app no valida en tiempo de ejecución: los datos se validan antes del build.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020Module from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";

const here = dirname(fileURLToPath(import.meta.url));
const load = (f: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(here, f), "utf8")) as Record<string, unknown>;

const SCHEMA_FILES = [
  "snapshot.schema.json",
  "evidence.schema.json",
  "ledger.schema.json",
  "manifest.schema.json",
  "sapi-risk-cells.schema.json",
  "sapi-spread-grid.schema.json",
  "observations-geojson.schema.json",
  "dashboard-snapshots.schema.json",
] as const;

type AjvCtor = new (opts: Record<string, unknown>) => {
  addSchema(s: unknown): void;
  addKeyword(k: string): void;
  getSchema(id: string): ValidateFunction | undefined;
};
// ajv publica CJS: en ESM el constructor puede venir en .default
const Ajv2020 = ((Ajv2020Module as unknown as { default?: AjvCtor }).default ??
  (Ajv2020Module as unknown as AjvCtor)) as AjvCtor;

const ajv = new Ajv2020({ allErrors: true, strict: true, strictTuples: false, strictRequired: false, allowUnionTypes: true });
ajv.addKeyword("x-estado");
for (const f of SCHEMA_FILES) ajv.addSchema(load(f));

const BASE = "https://sapi-defensa.local/schemas/";
function get(ref: string): ValidateFunction {
  const v = ajv.getSchema(BASE + ref);
  if (!v) throw new Error(`esquema no encontrado: ${ref}`);
  return v;
}

export interface Result {
  ok: boolean;
  errors: string[];
}

function run(v: ValidateFunction, data: unknown): Result {
  const ok = v(data) as boolean;
  return {
    ok,
    errors: ok ? [] : (v.errors ?? []).map((e: ErrorObject) => `${e.instancePath || "/"} ${e.message ?? ""}`.trim()),
  };
}

export const validateSnapshot = (d: unknown) => run(get("snapshot.schema.json"), d);
export const validateEvidence = (d: unknown) => run(get("evidence.schema.json"), d);
export const validateLedger = (d: unknown) => run(get("ledger.schema.json"), d);
export const validateManifest = (d: unknown) => run(get("manifest.schema.json"), d);
export const validateRiskCells = (d: unknown) => run(get("sapi-risk-cells.schema.json"), d);
export const validateSpreadContract = (d: unknown) => run(get("sapi-spread-grid.schema.json"), d);
export const validateSpreadGrid = (d: unknown) => run(get("sapi-spread-grid.schema.json#/$defs/grid"), d);
export const validateSpreadLayer = (d: unknown) => run(get("sapi-spread-grid.schema.json#/$defs/layer"), d);
export const validateObservations = (d: unknown) => run(get("observations-geojson.schema.json"), d);

export type DashboardDef = "ranking" | "station" | "experiment" | "lstm" | "xgboost" | "megaevento";
export const validateDashboard = (def: DashboardDef, d: unknown) =>
  run(get(`dashboard-snapshots.schema.json#/$defs/${def}`), d);

/** Valida `valor` según el contrato declarado en el snapshot. */
export function validateSnapshotDeep(d: unknown): Result {
  const r = validateSnapshot(d);
  if (!r.ok) return r;
  const s = d as { contrato?: string; valor: unknown };
  const name = s.contrato?.split("@")[0];
  switch (name) {
    case undefined:
      return r;
    case "sapi-risk-cells":
      return prefix("valor", validateRiskCells(s.valor));
    case "sapi-spread-grid":
      return prefix("valor", validateSpreadGrid(s.valor));
    case "sapi-spread-layer":
      return prefix("valor", validateSpreadLayer(s.valor));
    case "observations-geojson":
      return prefix("valor", validateObservations(s.valor));
    case "prototype-model-d-metadata":
      return r;
    case "sapi-ranking-t":
      return prefix("valor", validateDashboard("ranking", s.valor));
    case "station-t": {
      const station = validateDashboard("station", s.valor);
      if (!station.ok) return prefix("valor", station);
      // Guard del candidato (a5364e6) conservado además del esquema de Release:
      // la lectura debe ser de 330007, en UTC y anterior o igual al instante T.
      const { station_id, momento_utc } = s.valor as { station_id: string; momento_utc: string };
      const decision = (d as { decision_t?: { instante_t?: string; zona_horaria?: string } }).decision_t;
      const instant = decision?.instante_t;
      if (station_id !== "330007" || decision?.zona_horaria !== "UTC" || !instant ||
        !instant.endsWith("Z") || !Number.isFinite(Date.parse(instant)) ||
        !Number.isFinite(Date.parse(momento_utc)) || Date.parse(momento_utc) > Date.parse(instant)) {
        return { ok: false, errors: ["/decision_t exige estación 330007 y lectura UTC anterior o igual a T"] };
      }
      return station;
    }
    case "experiment-abcd-h6":
      return prefix("valor", validateDashboard("experiment", s.valor));
    case "lstm-viability":
      return prefix("valor", validateDashboard("lstm", s.valor));
    case "xgboost-metrics":
      return prefix("valor", validateDashboard("xgboost", s.valor));
    case "megaevento":
      return prefix("valor", validateDashboard("megaevento", s.valor));
    default:
      return { ok: false, errors: [`contrato desconocido: ${s.contrato}`] };
  }
}

function prefix(p: string, r: Result): Result {
  return { ok: r.ok, errors: r.errors.map((e) => `/${p}${e}`) };
}
