/**
 * FIXTURES SINTÉTICOS DE PRUEBA. No son datos SAPI ni se empaquetan en la app:
 * solo verifican que los componentes renderizan bien los contratos propuestos
 * cuando Release entregue los snapshots. Los números son inventados a propósito.
 */
import type { Snapshot } from "@shared/schemas/types";
import type {
  ExperimentContract,
  LstmViabilityContract,
  MegaeventoContract,
  RankingContract,
  StationContract,
  XgboostMetricsContract,
} from "../contracts";

const fuente = (ruta: string) => ({ repo: "fixture-de-prueba", ruta, sha_origen: "no-versionado" });
const SHA = "0".repeat(64);

function scoreFor(i: number): number {
  // 3 celdas empatadas arriba, 2 empatadas abajo, el resto distinto.
  if (i <= 3) return 0.5;
  if (i >= 49) return 0.01;
  return 0.4 - i * 0.005;
}

export const rankingFixture: Snapshot<RankingContract> = {
  id: "fixture-ranking",
  clase: "retrospectivo",
  fuente: fuente("fixture/ranking.json"),
  sha256: SHA,
  valor: {
    schema_version: "fixture",
    model_version: "fixture_model",
    forecast_time: "2000-01-01T00:00:00Z",
    inputs_fingerprint: "fixture",
    score_semantics: "relative_rank",
    horizon_hours: 6,
    disclaimer: "fixture",
    station_id: "000000",
    station_name: "Fixture",
    weather_timestamp: "2000-01-01T00:00:00Z",
    cells: Array.from({ length: 50 }, (_, k) => {
      const i = k + 1;
      const s = scoreFor(i);
      return {
        cell_id: `VP-${String(i).padStart(3, "0")}`,
        score: s,
        rank: i,
        display_rank: i <= 3 ? 1 : i >= 49 ? 47 : i - 2,
        tie_group_size: i <= 3 ? 3 : i >= 49 ? 2 : 1,
      };
    }),
  },
};

export const stationFixture: Snapshot<StationContract> = {
  id: "fixture-station",
  clase: "real",
  fuente: fuente("fixture/station.json"),
  sha256: SHA,
  valor: {
    station_id: "000000",
    station_name: "Fixture",
    lon: -71.5,
    lat: -33,
    altura_m: 1,
    momento_utc: "2000-01-01 00:00",
    temperatura_c: 11.1,
    humedad_relativa_pct: 22,
    viento_valor: 3.3,
    viento_unidad: "kt",
    direccion_viento_deg: 90,
  },
};

const m = (pr: number) => ({ n_test: 100, n_positivos_test_filas: 2, pr_auc: pr, roc_auc: 0.6, "recall@5": 0.1 });
const err = { error: "train con 1 ejemplo(s) de la clase minoritaria, insuficiente para entrenar" };

export const experimentFixture: Snapshot<ExperimentContract> = {
  id: "fixture-experiment",
  clase: "retrospectivo",
  fuente: fuente("fixture/experiment.json"),
  sha256: SHA,
  valor: {
    AVISO: "PRELIMINAR — texto de fixture.",
    horizon_hours: 6,
    folds: [
      {
        fold: 1,
        test_bloque: "2022",
        train_bloques: ["2021"],
        n_train: 10,
        n_test: 100,
        n_positivos_train_filas: 1,
        n_positivos_test_filas: 2,
        resultados: { fila: { modelo_A: err, modelo_B: err, modelo_C: err, modelo_D: err, baseline_azar: m(0.002), baseline_prevalencia: m(0.0011) } },
      },
      {
        fold: 2,
        test_bloque: "2023",
        train_bloques: ["2021", "2022"],
        n_train: 20,
        n_test: 100,
        n_positivos_train_filas: 3,
        n_positivos_test_filas: 2,
        resultados: {
          fila: { modelo_A: m(0.003), modelo_B: m(0.004), modelo_C: m(0.005), modelo_D: m(0.0066), baseline_azar: m(0.002), baseline_prevalencia: m(0.0012) },
        },
      },
    ],
  },
};

export const lstmFixture: Snapshot<LstmViabilityContract> = {
  id: "fixture-lstm",
  clase: "pendiente_validacion",
  fuente: fuente("fixture/lstm.json"),
  sha256: SHA,
  valor: {
    sapi_issue: "FIXTURE",
    estadisticas: {
      n_positivos: 5,
      ratio_desbalance: "1:9",
      n_folds_walk_forward: 3,
      folds_con_cero_positivos_test: 1,
      secuencias_validas_totales: 40,
      shape_3d_secuencias: [40, 4, 2],
      positivos_en_secuencias_validas: 4,
    },
    conclusion: { veredicto: "INVIABLE con datos actuales (fixture).", aviso: "Fixture." },
  },
};

/** Incluye a propósito el bloque fabricado: la UI debe descartarlo. */
export const xgboostFixture = {
  id: "fixture-xgboost",
  clase: "pendiente_validacion",
  fuente: fuente("fixture/metrics.json"),
  sha256: SHA,
  valor: {
    xgboost: { recall: null, auc_roc: null },
    baseline: { recall: null },
    _nota: "fixture",
    _valores_historicos_fabricados_no_usar: { baseline_recall: 0.987654, xgboost_recall: 0.876543, xgboost_auc_roc: 0.765432 },
  },
} as Snapshot<XgboostMetricsContract>;

export const megaFixture: Snapshot<MegaeventoContract> = {
  id: "fixture-mega",
  clase: "retrospectivo",
  fuente: fuente("fixture/mega.json"),
  sha256: SHA,
  valor: {
    fecha: "2000-01-01",
    n_detecciones_firms: 9,
    primera_deteccion: "2000-01-01 01:00",
    ultima_deteccion: "2000-01-01 02:00",
    celdas_afectadas: ["VP-001", "VP-002"],
    n_celdas_afectadas: 2,
    n_raw_episodes: 3,
    n_positive_rows_ese_dia: 1,
    n_positive_rows_mes_completo: 2,
    n_positive_rows_dataset_completo: 4,
    fraccion_del_mes: 0.5,
    fraccion_del_dataset_completo: 0.25,
    conclusion: "Conclusión de fixture.",
  },
};
