/**
 * Tipos TS de los contratos de shared/schemas/*.schema.json.
 * Mantener sincronizados con los JSON Schema (los tests validan ambos lados).
 */
import type { RiskCell, GridConstants } from "../geo/geo-core.ts";

export const CLASES = ["real", "retrospectivo", "simulado", "pendiente_validacion"] as const;
export type Clase = (typeof CLASES)[number];

export interface Fuente {
  repo: string;
  ruta: string;
  /** Commit git de 40 hex o "no-versionado". */
  sha_origen: string;
  ancla?: string;
}

export interface Snapshot<T = unknown> {
  id: string;
  titulo?: string;
  clase: Clase;
  fuente: Fuente;
  /** sha256 del archivo de origen. */
  sha256: string;
  contrato?: string;
  rotulo?: string;
  nota?: string;
  valor: T;
}

export type EvidenceTipo = "json" | "geojson" | "csv" | "python" | "texto" | "pdf" | "imagen" | "otro";

export interface Evidence {
  id: string;
  titulo: string;
  ruta: string;
  sha256: string;
  bytes: number;
  tipo: EvidenceTipo;
  clase: Clase;
  fuente: Fuente;
  rotulo?: string;
  nota?: string;
}

export interface ManifestSnapshotEntry {
  id: string;
  archivo: string;
  /** sha256 del archivo de snapshot tal como está en data/snapshots/. */
  sha256_archivo: string;
  clase: Clase;
  fuente: Fuente;
  sha256: string;
  contrato?: string;
}

export interface Manifest {
  manifest: "sapi-defensa-data";
  version: string;
  nota?: string;
  origen: { repo: string; sha: string; ref?: string };
  snapshots: ManifestSnapshotEntry[];
  evidencias: Evidence[];
}

export type EstadoLedger = "VERIFICADO" | "PENDIENTE";

export interface LedgerFact {
  id: string;
  enunciado: string;
  valor?: string | number | boolean;
  unidad?: string;
  fuente: Fuente;
  snapshot?: string;
  estado: EstadoLedger;
  nota?: string;
}

export interface LedgerClaim {
  id: string;
  texto: string;
  facts: string[];
  estado: EstadoLedger;
  uso?: Array<"presentacion" | "dashboard" | "laboratorio" | "evidencias">;
}

export interface Ledger {
  version: string;
  facts: LedgerFact[];
  claims: LedgerClaim[];
}

export interface RiskCellsContract {
  contract: "sapi-risk-cells";
  version: string;
  status?: string;
  source: {
    repo_head: string;
    file: "src/geo/grid.py";
    sha256: string;
    sha256_nota?: string;
    constants: GridConstants;
  };
  crs: string;
  indexing: string;
  assignment_rule: string;
  marker_rule: string;
  cells: RiskCell[];
}

export type Affine = [number, number, number, number, number, number];

export interface SpreadGridContract {
  contract: "sapi-spread-grid";
  version: string;
  dataset: string;
  estado: string;
  crs: "EPSG:32719";
  res_m: number;
  nx: number;
  ny: number;
  transform_affine_abcdef: Affine;
  origen?: string;
  cell_id: "G{row:03d}_{col:03d}";
  centro_celda_utm?: string;
  separacion_grillas?: string;
  fuente_parquet_sha256?: Record<string, string>;
}

export interface SpreadGridFile {
  grid: "sapi-spread";
  contract_version: string;
  dataset?: string;
  estado: string;
  crs_origen: "EPSG:32719";
  nx: number;
  ny: number;
  transform: Affine;
  cell_id: "G{row:03d}_{col:03d}";
  corners_lonlat: number[];
}

export type SpreadCapa = "pre_incendio" | "dinamica_causal" | "validacion_posterior";

export interface SpreadLayer {
  id: string;
  clase: Clase;
  fuente: Fuente;
  sha256: string;
  dtype: "uint8" | "uint16";
  nodata: number;
  scale: number;
  offset: number;
  unidad: string;
  capa: SpreadCapa;
  t_utc?: string;
  nx: number;
  ny: number;
  encoding: "base64-le";
  data: string;
}

/** Columnas posteriores al evento: jamás entrada ni "predicción" (DEF-02 §4). */
export const VALIDATION_ONLY = /(_VALIDACION$|^s2_nbr_post_20240212$|^s2_dnbr$)/;

// ------------------------------------------------------------------
// Snapshots del dashboard y del laboratorio (DEF-02-IMPL-F1 §1–6).
// Estructuralmente idénticos a apps/dashboard/contracts.ts; validados por
// shared/schemas/dashboard-snapshots.schema.json.

export interface CampoExcluido {
  campo: string;
  motivo: string;
}

export interface Transformacion {
  campo: string;
  tipo: string;
  original: string | number | null;
  resultado: string | number | null;
}

export interface DecisionT {
  decision: string;
  instante_t?: string;
  criterio: string;
  zona_horaria?: string;
  registro_origen?: string;
  estado: "PENDIENTE_CONFIRMACION_DIRECCION" | "CONFIRMADO_DIRECCION";
  evidencia: string[];
  claim?: string;
}

/** Envoltorio con los metadatos opcionales de importación. */
export type ImportedSnapshot<T> = Snapshot<T> & {
  campos_excluidos?: CampoExcluido[];
  transformaciones?: Transformacion[];
  decision_t?: DecisionT;
};

export interface RankingRow {
  cell_id: string;
  score: number;
  rank: number;
  display_rank: number;
  tie_group_size: number;
}

export interface RankingContract {
  schema_version: string;
  model_version: string;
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

export interface StationContract {
  station_id: string;
  station_name: string;
  lon: number;
  lat: number;
  altura_m: number;
  momento_utc: string;
  temperatura_c: number | null;
  humedad_relativa_pct: number | null;
  viento_valor: number | null;
  viento_unidad: string;
  direccion_viento_deg: number | null;
}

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

export interface ExperimentContract {
  AVISO: string;
  horizon_hours: number;
  folds: ExperimentFold[];
}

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

export interface XgboostMetricsContract {
  xgboost: { recall: number | null; auc_roc: number | null };
  baseline: { recall: number | null };
  _nota: string;
}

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

/** Clave prohibida en cualquier snapshot (reports/metrics.json). */
export const FORBIDDEN_KEYS = ["_valores_historicos_fabricados_no_usar"] as const;
