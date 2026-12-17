/**
 * Contratos remotos acreditados (solo lectura, repo académico
 * `contracts/openapi/ml-service.v0.yaml` + `backend.v0.yaml`, SHA de
 * contraste DOCUMENTADO en docs/CONTRATOS-SERVICIOS-REALES.md):
 *
 *  - Servicio ML (FastAPI, interno): `GET /health`, `POST /predict`.
 *    Su único cliente acreditado es el backend; el navegador NO lo llama.
 *  - Backend (Spring Boot, público): `GET /health`,
 *    `GET /api/v1/ranking?forecast_time=`, que reexpone `RankingResult`
 *    (`sapi-ranking-v0`) sin reordenar ni recalcular.
 *
 * Este módulo solo declara tipos y constantes del contrato; la validación
 * de payloads vive en `./validate.ts` y los adaptadores en `./providers.ts`.
 * Nunca se inventan campos: lo ausente es `null`/ausente y la UI lo dice.
 */

export const RANKING_SCHEMA_VERSION = "sapi-ranking-v0" as const;
export const RANKING_SCORE_SEMANTICS = "relative_rank" as const;

/** Una celda del ranking remoto (`CellRanking` de ml-service.v0). */
export interface CellRanking {
  cell_id: string;
  /** Score relativo en [0,1]. No es probabilidad calibrada. */
  score: number;
  /** Posición única 1..50, en el orden del servicio. */
  rank: number;
  /** Rango mostrado (método min entre empatadas). */
  display_rank: number;
  /** Cantidad de celdas con exactamente este score. */
  tie_group_size: number;
}

export type RankingFreshness =
  | "DATOS RECIENTES"
  | "DATOS CON RETRASO"
  | "DATOS HISTÓRICOS / DESACTUALIZADOS";

export type FirmsOrigin = "baseline" | "current" | "reproducibility";
export type FirmsStatus = "FIRMS AL DÍA" | "FIRMS DESACTUALIZADO";

/**
 * `RankingResult` (`sapi-ranking-v0`) tal como lo devuelve el backend
 * (`GET /api/v1/ranking`) o el servicio ML (`POST /predict`).
 * Los campos opcionales del contrato quedan opcionales: no se rellenan.
 */
export interface RankingResult {
  schema_version: typeof RANKING_SCHEMA_VERSION;
  model_version: string;
  forecast_time: string;
  inputs_fingerprint: string;
  score_semantics: typeof RANKING_SCORE_SEMANTICS;
  /** El contrato v0 exige `false`; otro valor exige nueva versión. */
  scientific_model_validation: false;
  cells: readonly CellRanking[];
  horizon_hours?: number;
  disclaimer?: string;
  weather_timestamp?: string;
  age_hours?: number;
  freshness?: RankingFreshness;
  station_id?: string;
  station_name?: string;
  firms_origin?: FirmsOrigin;
  firms_coverage_end?: string;
  firms_lag_days?: number;
  firms_status?: FirmsStatus;
}

/** `GET /health` del servicio ML (`MlHealth`). */
export interface MlHealth {
  status: "ok" | "degraded";
  model_version: string | null;
}

/** `GET /health` del backend (`BackendHealth`). */
export interface BackendHealth {
  status: "UP" | "DOWN";
}

/** Cuerpo de error tipado de ambos contratos (`Error`). */
export interface ApiErrorBody {
  status: "error";
  error_type: string;
  message: string;
}

/** Valores conocidos de `error_type` en v0 (la lista del contrato es abierta). */
export const KNOWN_ERROR_TYPES = [
  "invalid_request",
  "prototype_unavailable",
  "data_unavailable",
  "internal_error",
  "upstream_invalid_response",
  "upstream_unavailable",
  "upstream_timeout",
] as const;
export type KnownErrorType = (typeof KNOWN_ERROR_TYPES)[number];
