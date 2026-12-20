import type { RankingContract } from "../../apps/dashboard/contracts.ts";
import type { Fuente, Snapshot } from "../schemas/types.ts";
import type { RankingDataResult } from "./providers.ts";

/** Fecha/hora civil ingresada en los controles UTC, con precisión de segundos. */
export function parseUtcInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const utc = value.length === 16 ? `${value}:00Z` : `${value}Z`;
  const time = Date.parse(utc);
  if (!Number.isFinite(time)) return null;
  return new Date(time).toISOString().replace(".000Z", "Z") === utc ? utc : null;
}

export interface RetrospectiveCut {
  forecast_time: string;
  horizon_hours: 6;
}

export interface RetrospectiveQuery extends RetrospectiveCut {
  /** Identificador de la grilla Risk (VP-001..VP-050). T es forecast_time. */
  cell_id: string;
}

export type AvailableEvidence<T> =
  | { kind: "disponible"; snapshot: Snapshot<T> }
  | { kind: "datos_ausentes" | "error"; source: Fuente | null; message: string };

/** Puerto de integración. Las tres salidas conservan su procedencia independiente. */
export interface RetrospectiveResult<Observation, Fixture> {
  query: RetrospectiveQuery;
  observations: AvailableEvidence<Observation>;
  fixtures: AvailableEvidence<Fixture>;
  predictions: RankingDataResult;
}

export interface RetrospectiveSimulator<Observation, Fixture> {
  run(query: RetrospectiveQuery): Promise<RetrospectiveResult<Observation, Fixture>>;
}

export function retrospectiveQuery(cellId: string, civilUtc: string): RetrospectiveQuery | null {
  const forecastTime = parseUtcInput(civilUtc);
  if (!forecastTime || !/^VP-(00[1-9]|0[1-4][0-9]|050)$/.test(cellId)) return null;
  return { cell_id: cellId, forecast_time: forecastTime, horizon_hours: 6 };
}

export function historicalRanking(snapshot: Snapshot<RankingContract> | null, cut: RetrospectiveCut) {
  return snapshot?.valor.forecast_time === cut.forecast_time && snapshot.valor.horizon_hours === cut.horizon_hours
    ? snapshot
    : null;
}
