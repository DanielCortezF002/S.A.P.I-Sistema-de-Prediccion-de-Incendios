/**
 * Validación pura de payloads remotos contra los contratos acreditados
 * (`ml-service.v0.yaml` / `backend.v0.yaml`, ver `./contracts.ts`).
 *
 * Reglas: se ignoran campos desconocidos (lo exige el contrato); todo lo
 * demás que falte o no cumpla es error y el llamador NO muestra datos.
 * Las invariantes que JSON Schema no expresa (las 50 celdas exactas,
 * ranks 1..50, scores no crecientes, `display_rank`/`tie_group_size`
 * derivados) se comprueban aquí, igual que las documenta el contrato.
 */
import {
  RANKING_SCHEMA_VERSION,
  RANKING_SCORE_SEMANTICS,
  type ApiErrorBody,
  type BackendHealth,
  type CellRanking,
  type MlHealth,
  type RankingResult,
} from "./contracts.ts";

export type Validation<T> =
  | { ok: true; value: T }
  | { ok: false; errors: string[] };

const fail = <T>(errors: string[]): Validation<T> => ({ ok: false, errors });

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}
function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
function isInt(v: unknown): v is number {
  return isFiniteNumber(v) && Number.isInteger(v);
}
/** date-time ISO 8601 con zona (Z u offset), como exige `format: date-time`. */
function isDateTimeWithZone(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /(Z|[+-]\d{2}:?\d{2})$/i.test(v) &&
    !Number.isNaN(Date.parse(v))
  );
}
function isDateOnly(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === (m ?? 1) - 1 && dt.getUTCDate() === d;
}

export const EXPECTED_CELL_IDS: readonly string[] = Array.from(
  { length: 50 },
  (_, i) => `VP-${String(i + 1).padStart(3, "0")}`,
);

/**
 * Invariantes de las 50 celdas (compartidas por el validador remoto y por
 * el proveedor histórico, que valida el snapshot con las mismas reglas).
 * Devuelve la lista de errores; vacío = válido.
 */
export function validateCells(cells: unknown): string[] {
  if (!Array.isArray(cells)) return ["cells: se esperaba un arreglo de 50 celdas"];
  const errors: string[] = [];
  if (cells.length !== 50) errors.push(`cells: se esperaban 50 celdas y llegaron ${cells.length}`);

  const rows: CellRanking[] = [];
  cells.forEach((raw, i) => {
    if (!isRecord(raw)) {
      errors.push(`cells[${i}]: no es un objeto`);
      return;
    }
    const { cell_id, score, rank, display_rank, tie_group_size } = raw;
    let rowOk = true;
    if (typeof cell_id !== "string" || !/^VP-\d{3}$/.test(cell_id)) {
      errors.push(`cells[${i}].cell_id: debe ser VP-###`);
      rowOk = false;
    }
    if (!isFiniteNumber(score) || score < 0 || score > 1) {
      errors.push(`cells[${i}].score: debe estar en [0, 1]`);
      rowOk = false;
    }
    if (!isInt(rank) || rank < 1 || rank > 50) {
      errors.push(`cells[${i}].rank: debe ser entero 1..50`);
      rowOk = false;
    }
    if (!isInt(display_rank) || display_rank < 1 || display_rank > 50) {
      errors.push(`cells[${i}].display_rank: debe ser entero 1..50`);
      rowOk = false;
    }
    if (!isInt(tie_group_size) || tie_group_size < 1 || tie_group_size > 50) {
      errors.push(`cells[${i}].tie_group_size: debe ser entero 1..50`);
      rowOk = false;
    }
    if (rowOk) {
      rows.push({
        cell_id: cell_id as string,
        score: score as number,
        rank: rank as number,
        display_rank: display_rank as number,
        tie_group_size: tie_group_size as number,
      });
    }
  });
  if (rows.length !== cells.length) return errors;

  const ids = new Set(rows.map((r) => r.cell_id));
  if (ids.size !== 50 || EXPECTED_CELL_IDS.some((id) => !ids.has(id))) {
    errors.push("cells: los cell_id deben ser exactamente VP-001..VP-050, sin repetir");
  }
  const ranks = [...rows.map((r) => r.rank)].sort((a, b) => a - b);
  if (ranks.some((r, i) => r !== i + 1)) {
    errors.push("cells: los rank deben formar 1..50, sin huecos ni repetidos");
  }
  const byRank = [...rows].sort((a, b) => a.rank - b.rank);
  rows.forEach((r, i) => {
    if (r.rank !== i + 1) errors.push("cells: deben venir en orden ascendente de rank");
  });
  for (let i = 1; i < byRank.length; i++) {
    const prev = byRank[i - 1]!;
    const cur = byRank[i]!;
    if (cur.score > prev.score) {
      errors.push("cells: el score no puede crecer al avanzar el rank");
      break;
    }
  }
  for (const r of rows) {
    const expectedDisplay = 1 + rows.filter((o) => o.score > r.score).length;
    if (r.display_rank !== expectedDisplay) {
      errors.push(`cells[${r.cell_id}]: display_rank debe ser ${expectedDisplay} (método min)`);
    }
    const expectedTie = rows.filter((o) => o.score === r.score).length;
    if (r.tie_group_size !== expectedTie) {
      errors.push(`cells[${r.cell_id}]: tie_group_size debe ser ${expectedTie}`);
    }
  }
  return errors;
}

const FRESHNESS = ["DATOS RECIENTES", "DATOS CON RETRASO", "DATOS HISTÓRICOS / DESACTUALIZADOS"];
const FIRMS_ORIGIN = ["baseline", "current", "reproducibility"];
const FIRMS_STATUS = ["FIRMS AL DÍA", "FIRMS DESACTUALIZADO"];

/** Valida un `RankingResult` remoto completo. No rellena nada. */
export function parseRankingResult(input: unknown): Validation<RankingResult> {
  if (!isRecord(input)) return fail(["ranking: la respuesta no es un objeto JSON"]);
  const errors: string[] = [];
  const req = (key: string) => input[key];

  if (req("schema_version") !== RANKING_SCHEMA_VERSION) {
    errors.push(`schema_version: debe ser "${RANKING_SCHEMA_VERSION}"`);
  }
  if (!isNonEmptyString(req("model_version"))) errors.push("model_version: falta o está vacío");
  if (!isDateTimeWithZone(req("forecast_time"))) {
    errors.push("forecast_time: debe ser date-time ISO 8601 con zona horaria");
  }
  const fingerprint = req("inputs_fingerprint");
  if (typeof fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(fingerprint)) {
    errors.push("inputs_fingerprint: debe ser sha256 hex de 64 caracteres");
  }
  if (req("score_semantics") !== RANKING_SCORE_SEMANTICS) {
    errors.push(`score_semantics: debe ser "${RANKING_SCORE_SEMANTICS}"`);
  }
  if (req("scientific_model_validation") !== false) {
    errors.push("scientific_model_validation: el contrato v0 exige false");
  }
  errors.push(...validateCells(req("cells")));

  // Opcionales: si vienen, deben cumplir su tipo en el contrato.
  const optIntMin = (key: string, min: number) => {
    const v = input[key];
    if (v !== undefined && (!isInt(v) || v < min)) errors.push(`${key}: debe ser entero ≥ ${min}`);
  };
  optIntMin("horizon_hours", 1);
  optIntMin("firms_lag_days", 0);
  if (input.disclaimer !== undefined && typeof input.disclaimer !== "string") {
    errors.push("disclaimer: debe ser texto");
  }
  if (input.weather_timestamp !== undefined && !isDateTimeWithZone(input.weather_timestamp)) {
    errors.push("weather_timestamp: debe ser date-time ISO 8601 con zona horaria");
  }
  if (input.age_hours !== undefined && (!isFiniteNumber(input.age_hours) || input.age_hours < 0)) {
    errors.push("age_hours: debe ser número ≥ 0");
  }
  if (input.freshness !== undefined && !FRESHNESS.includes(input.freshness as string)) {
    errors.push(`freshness: valor fuera del contrato (${FRESHNESS.join(" | ")})`);
  }
  if (input.station_id !== undefined && !isNonEmptyString(input.station_id)) {
    errors.push("station_id: falta o está vacío");
  }
  if (input.station_name !== undefined && !isNonEmptyString(input.station_name)) {
    errors.push("station_name: falta o está vacío");
  }
  if (input.firms_origin !== undefined && !FIRMS_ORIGIN.includes(input.firms_origin as string)) {
    errors.push(`firms_origin: valor fuera del contrato (${FIRMS_ORIGIN.join(" | ")})`);
  }
  if (input.firms_coverage_end !== undefined && !isDateOnly(input.firms_coverage_end)) {
    errors.push("firms_coverage_end: debe ser fecha YYYY-MM-DD");
  }
  if (input.firms_status !== undefined && !FIRMS_STATUS.includes(input.firms_status as string)) {
    errors.push(`firms_status: valor fuera del contrato (${FIRMS_STATUS.join(" | ")})`);
  }

  if (errors.length > 0) return fail(errors);

  const value: RankingResult = {
    schema_version: RANKING_SCHEMA_VERSION,
    model_version: input.model_version as string,
    forecast_time: input.forecast_time as string,
    inputs_fingerprint: input.inputs_fingerprint as string,
    score_semantics: RANKING_SCORE_SEMANTICS,
    scientific_model_validation: false,
    cells: (input.cells as Record<string, unknown>[]).map((c) => ({
      cell_id: c.cell_id as string,
      score: c.score as number,
      rank: c.rank as number,
      display_rank: c.display_rank as number,
      tie_group_size: c.tie_group_size as number,
    })),
    ...(input.horizon_hours !== undefined ? { horizon_hours: input.horizon_hours as number } : {}),
    ...(input.disclaimer !== undefined ? { disclaimer: input.disclaimer as string } : {}),
    ...(input.weather_timestamp !== undefined ? { weather_timestamp: input.weather_timestamp as string } : {}),
    ...(input.age_hours !== undefined ? { age_hours: input.age_hours as number } : {}),
    ...(input.freshness !== undefined ? { freshness: input.freshness as RankingResult["freshness"] } : {}),
    ...(input.station_id !== undefined ? { station_id: input.station_id as string } : {}),
    ...(input.station_name !== undefined ? { station_name: input.station_name as string } : {}),
    ...(input.firms_origin !== undefined ? { firms_origin: input.firms_origin as RankingResult["firms_origin"] } : {}),
    ...(input.firms_coverage_end !== undefined ? { firms_coverage_end: input.firms_coverage_end as string } : {}),
    ...(input.firms_lag_days !== undefined ? { firms_lag_days: input.firms_lag_days as number } : {}),
    ...(input.firms_status !== undefined ? { firms_status: input.firms_status as RankingResult["firms_status"] } : {}),
  };
  return { ok: true, value };
}

/** Valida `MlHealth` (`GET /health` del servicio ML). */
export function parseMlHealth(input: unknown): Validation<MlHealth> {
  if (!isRecord(input)) return fail(["health ML: la respuesta no es un objeto JSON"]);
  const errors: string[] = [];
  if (input.status !== "ok" && input.status !== "degraded") {
    errors.push('status: debe ser "ok" o "degraded"');
  }
  if (!("model_version" in input) || (input.model_version !== null && !isNonEmptyString(input.model_version))) {
    errors.push("model_version: debe ser texto no vacío o null");
  }
  if (input.status === "ok" && input.model_version === null) {
    errors.push("model_version: con status ok no puede ser null");
  }
  if (errors.length > 0) return fail(errors);
  return {
    ok: true,
    value: {
      status: input.status as MlHealth["status"],
      model_version: input.model_version as string | null,
    },
  };
}

/** Valida `BackendHealth` (`GET /health` del backend). */
export function parseBackendHealth(input: unknown): Validation<BackendHealth> {
  if (!isRecord(input)) return fail(["health backend: la respuesta no es un objeto JSON"]);
  if (input.status !== "UP" && input.status !== "DOWN") {
    return fail(['status: debe ser "UP" o "DOWN"']);
  }
  return { ok: true, value: { status: input.status } };
}

/** Valida el cuerpo de error tipado (`Error`) de ambos contratos. */
export function parseApiError(input: unknown): Validation<ApiErrorBody> {
  if (!isRecord(input)) return fail(["error: el cuerpo no es un objeto JSON"]);
  const errors: string[] = [];
  if (input.status !== "error") errors.push('status: debe ser "error"');
  if (!isNonEmptyString(input.error_type)) errors.push("error_type: falta o está vacío");
  if (typeof input.message !== "string") errors.push("message: debe ser texto");
  if (errors.length > 0) return fail(errors);
  return {
    ok: true,
    value: {
      status: "error",
      error_type: input.error_type as string,
      message: input.message as string,
    },
  };
}

/**
 * ¿El servicio ya clasificó la evaluación como desactualizada?
 * Solo se mira lo que el servicio afirma (`freshness`/`age_hours`);
 * el cliente no recalcula antigüedad por su reloj.
 */
export function rankingIsStale(v: Pick<RankingResult, "freshness" | "age_hours">): boolean {
  return v.freshness === "DATOS HISTÓRICOS / DESACTUALIZADOS" || (v.age_hours !== undefined && v.age_hours > 24);
}
