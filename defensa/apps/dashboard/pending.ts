/**
 * Pedidos de snapshot a Release (DEF-02 fase 1).
 *
 * Cada bloque sin snapshot se muestra "pendiente de snapshot" con DataTag
 * `pendiente_validacion` que enlaza a /evidencias/#pedido-<id>, donde se
 * lista este registro. Aquí solo hay PROCEDENCIA (archivo de origen, commit y
 * sha256 del blob git, leídos con `git show`), nunca valores del archivo.
 */
import type { Clase, Fuente } from "@shared/schemas/types";

export const ACADEMIC_REPO = "Proyecto SAPI (repo académico)";
export const ACADEMIC_SHA = "9e70867bc303e954f03f06964ba505bf839a7957";

export interface SnapshotRequest {
  /** id propuesto del snapshot en data/MANIFEST.json. */
  id: string;
  titulo: string;
  /** Archivo destino propuesto bajo data/snapshots/. */
  archivo: string;
  /** Clase que tendrá el snapshot cuando exista. */
  clase: Clase;
  /** Rótulo obligatorio que debe llevar el snapshot. */
  rotulo: string;
  fuente: Fuente;
  /** sha256 del blob git de origen en ACADEMIC_SHA (procedencia, no valor). */
  sha256: string;
  /** Campos del archivo de origen que el contrato necesita. */
  campos: string[];
  /** Campos que NO deben importarse. */
  excluir?: string[];
  usadoEn: string;
  motivoPendiente?: string;
}

const src = (ruta: string, ancla?: string): Fuente => ({
  repo: ACADEMIC_REPO,
  ruta,
  sha_origen: ACADEMIC_SHA,
  ...(ancla ? { ancla } : {}),
});

export const SNAPSHOT_REQUESTS = {
  ranking: {
    id: "modelo-d-ranking-t",
    titulo: "Ranking retrospectivo del Modelo D en el instante T (2026-09-01 00:00 UTC)",
    archivo: "data/snapshots/modelo-d/ranking-t.json",
    clase: "retrospectivo",
    rotulo: "RETROSPECTIVO · no representa riesgo actual; score relativo, no probabilidad calibrada.",
    fuente: src("artifacts/oc-e2e-20261024/ranking-response-01.json"),
    sha256: "2f904d24dd7ea5c92d79e1ee422f056a0df1978cf0f92d5f86a3431dc71f85eb",
    campos: [
      "schema_version",
      "model_version",
      "forecast_time",
      "inputs_fingerprint",
      "score_semantics",
      "horizon_hours",
      "disclaimer",
      "station_id",
      "station_name",
      "weather_timestamp",
      "cells[].{cell_id, score, rank, display_rank, tie_group_size}",
    ],
    excluir: ["age_hours", "freshness", "firms_status (dependen de la hora de consulta)"],
    usadoEn: "Dashboard: ranking, matriz 10×5 (grupos de empate), color del mapa, panel de celda",
  },
  station: {
    id: "estacion-330007-t",
    titulo: "Lectura regional de la estación DMC Rodelillo 330007 en el instante T",
    archivo: "data/snapshots/meteo/estacion-330007-t.json",
    clase: "real",
    rotulo: "Meteorología regional: una sola estación para las 50 celdas; no es un valor por celda.",
    fuente: src("artifacts/hito1/reproducibility/dmc/dmc_meteo_2026-09-01.json", "330007.datosEstaciones"),
    sha256: "69439eb14bdf6f8982ad1acdeeacb43a25e97eaba630c0b5dbe52613b5a207fd",
    campos: [
      "estacion.{codigoNacional, nombreEstacion, latitud, longitud, altura}",
      "datos[90].{momento, temperatura, humedadRelativa, fuerzaDelViento, direccionDelViento} (registro seleccionado provisionalmente por Release)",
    ],
    excluir: ["330004 y 330005 (\"Información no disponible\")"],
    usadoEn: "Dashboard: panel regional de la estación",
    motivoPendiente: "Falta una lectura regional acreditada para el corte seleccionado. La selección de Release para septiembre es provisional.",
  },
  experiment: {
    id: "experimento-abcd-h6",
    titulo: "Métricas por fold del experimento ABCD (horizonte 6 h)",
    archivo: "data/snapshots/laboratorio/experiment-abcd-h6.json",
    clase: "retrospectivo",
    rotulo: "PRELIMINAR — exploratorio; no es evidencia de capacidad predictiva.",
    fuente: src("reports/experiment_abcd_h6_results.json"),
    sha256: "4bbe4db0054c4c08c08c93cfc0253201475b2fab9562ec61ccd0acc8ae04f8cd",
    campos: [
      "AVISO (literal)",
      "horizon_hours",
      "folds[].{fold, test_bloque, train_bloques, n_train, n_test, n_positivos_train_filas, n_positivos_test_filas}",
      "folds[].resultados.fila.{modelo_A..modelo_D, baseline_azar, baseline_prevalencia, baseline_historial_crudo_sin_entrenar}.{pr_auc, roc_auc, recall@5, precision@5, n_test, n_positivos_test_filas | error}",
    ],
    usadoEn: "Laboratorio: tabla de métricas por fold",
  },
  lstm: {
    id: "lstm-viabilidad-sapi63",
    titulo: "Viabilidad LSTM (SAPI-63): veredicto e infraestructura de secuencias",
    archivo: "data/snapshots/laboratorio/lstm-viabilidad.json",
    clase: "pendiente_validacion",
    rotulo: "Viabilidad de secuencias. Sin métricas de entrenamiento.",
    fuente: src("reports/sapi63_lstm_viability_report.json"),
    sha256: "b9f75e03d9e5b0c9515bc3860fbb3a6a384f13ac2723aaf4e6b52e19dcd0731d",
    campos: [
      "sapi_issue",
      "estadisticas.{n_positivos, ratio_desbalance, n_folds_walk_forward, folds_con_cero_positivos_test, secuencias_validas_totales, shape_3d_secuencias, positivos_en_secuencias_validas}",
      "conclusion.{veredicto, aviso}",
    ],
    usadoEn: "Laboratorio: fila LSTM vacía",
  },
  xgboost: {
    id: "metricas-xgboost",
    titulo: "Métricas XGBoost/baseline de reports/metrics.json (null = sin corrida real)",
    archivo: "data/snapshots/laboratorio/metrics-xgboost.json",
    clase: "pendiente_validacion",
    rotulo: "Sin corrida real.",
    fuente: src("reports/metrics.json"),
    sha256: "abebcdf42ff49258161a094552a79648209e7d2f1cd14af3187100ab10421f80",
    campos: ["xgboost.{recall, auc_roc}", "baseline.recall", "_nota (primera oración literal)"],
    excluir: ["_valores_historicos_fabricados_no_usar", "resto de _nota (incluye las cifras del mock)"],
    usadoEn: "Laboratorio: fila XGBoost",
  },
  megaevento: {
    id: "megaevento-2024-02-03",
    titulo: "Caso megaevento 2024-02-03",
    archivo: "data/snapshots/laboratorio/megaevento-2024-02-03.json",
    clase: "retrospectivo",
    rotulo: "Retrospectivo · día calendario y asignación a celdas del pipeline legado.",
    fuente: src("reports/megaevento_2024-02-03_report.json"),
    sha256: "32e6eb1ee8e5239bb2972909918d50a930abd85ce198a4417ad31c5e586ed1f5",
    campos: [
      "fecha",
      "n_detecciones_firms",
      "primera_deteccion",
      "ultima_deteccion",
      "celdas_afectadas",
      "n_celdas_afectadas",
      "n_raw_episodes",
      "n_positive_rows_ese_dia",
      "n_positive_rows_mes_completo",
      "n_positive_rows_dataset_completo",
      "fraccion_del_mes",
      "fraccion_del_dataset_completo",
      "conclusion",
    ],
    usadoEn: "Laboratorio: caso megaevento",
  },
} as const satisfies Record<string, SnapshotRequest>;

export type RequestKey = keyof typeof SNAPSHOT_REQUESTS;

export const pedidoAnchor = (r: SnapshotRequest) => `pedido-${r.id}`;
