/**
 * Contratos de los snapshots que el dashboard y el laboratorio consumen
 * mediante @shared/data.
 */
import type { Snapshot } from "@shared/schemas/types";

// ------------------------------------------------------------- Ranking (T)

/** Una fila del ranking del servicio (sapi-ranking-v0). */
export interface RankingRow {
  cell_id: string;
  /** Score relativo del Modelo D. No es probabilidad. */
  score: number;
  /** Rango del servicio (1..50, único). */
  rank: number;
  /** Rango mostrado: igual para celdas empatadas. */
  display_rank: number;
  /** Tamaño del grupo de empate según el servicio. */
  tie_group_size: number;
}

/** Ranking retrospectivo del instante T (artifacts/oc-e2e-20261024/ranking-response-01.json). */
export interface RankingContract {
  schema_version: string;
  model_version: string;
  /** Instante T (UTC, ISO 8601). */
  forecast_time: string;
  inputs_fingerprint: string;
  score_semantics: string;
  horizon_hours: number;
  disclaimer: string;
  station_id: string;
  station_name: string;
  weather_timestamp: string;
  cells: RankingRow[];
}

// --------------------------------------------------- Estación 330007 (regional)

export interface StationContract {
  station_id: string;
  station_name: string;
  /** Lon/lat de la estación (WGS84). */
  lon: number;
  lat: number;
  altura_m: number;
  /** Momento de la lectura regional en UTC. */
  momento_utc: string;
  temperatura_c: number | null;
  humedad_relativa_pct: number | null;
  /** Fuerza del viento en la unidad que entregue la DMC (sin convertir). */
  viento_valor: number | null;
  viento_unidad: string;
  direccion_viento_deg: number | null;
}

export type RegionalStationSnapshot = Snapshot<StationContract> & {
  decision_t?: {
    instante_t: string;
    estado: "PENDIENTE_CONFIRMACION_DIRECCION" | "CONFIRMADO_DIRECCION";
  };
};

// ------------------------------------------------------------ Laboratorio

export interface FoldMetrics {
  n_test: number;
  n_positivos_test_filas: number;
  pr_auc: number;
  roc_auc: number;
  "recall@5": number;
  "precision@5"?: number;
}

export type ModelResult = FoldMetrics | { error: string };

export interface ExperimentFold {
  fold: number;
  test_bloque: string;
  train_bloques: string[];
  n_train: number;
  n_test: number;
  n_positivos_train_filas: number;
  n_positivos_test_filas: number;
  resultados: { fila: Record<string, ModelResult> };
}

/** reports/experiment_abcd_h6_results.json (subconjunto). */
export interface ExperimentContract {
  /** Texto literal del archivo ("PRELIMINAR — NO presentar …"). */
  AVISO: string;
  horizon_hours: number;
  folds: ExperimentFold[];
}

/** reports/sapi63_lstm_viability_report.json (subconjunto). */
export interface LstmViabilityContract {
  sapi_issue: string;
  estadisticas: {
    n_positivos: number;
    ratio_desbalance: string;
    n_folds_walk_forward: number;
    folds_con_cero_positivos_test: number;
    secuencias_validas_totales: number;
    shape_3d_secuencias: number[];
    positivos_en_secuencias_validas: number;
  };
  conclusion: { veredicto: string; aviso: string };
}

/**
 * reports/metrics.json. El bloque `_valores_historicos_fabricados_no_usar`
 * NO forma parte del contrato: Release no debe importarlo y la UI lo descarta
 * aunque llegue (ver `sanitizeXgboost`).
 */
export interface XgboostMetricsContract {
  xgboost: { recall: number | null; auc_roc: number | null };
  baseline: { recall: number | null };
  _nota: string;
}

/** reports/megaevento_2024-02-03_report.json (subconjunto). */
export interface MegaeventoContract {
  fecha: string;
  n_detecciones_firms: number;
  primera_deteccion: string;
  ultima_deteccion: string;
  celdas_afectadas: string[];
  n_celdas_afectadas: number;
  n_raw_episodes: number;
  n_positive_rows_ese_dia: number;
  n_positive_rows_mes_completo: number;
  n_positive_rows_dataset_completo: number;
  fraccion_del_mes: number;
  fraccion_del_dataset_completo: number;
  conclusion: string;
}

export interface DashboardSources {
  ranking: Snapshot<RankingContract> | null;
  station: RegionalStationSnapshot | null;
}

export interface LabSources {
  experiment: Snapshot<ExperimentContract> | null;
  lstm: Snapshot<LstmViabilityContract> | null;
  xgboost: Snapshot<XgboostMetricsContract> | null;
  megaevento: Snapshot<MegaeventoContract> | null;
}
