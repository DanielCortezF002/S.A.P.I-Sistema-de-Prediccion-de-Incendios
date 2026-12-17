/**
 * Snapshots del dashboard y del laboratorio (DEF-02-IMPL-F1 «Pedidos a Release» 1–6).
 *
 * - Solo lectura: los bytes llegan de `git show <sha>:<ruta>` (ReadOnlyGit).
 * - Antes de importar, el sha256 del blob debe coincidir con el que cita DEF-02;
 *   si no coincide, se aborta (no se importa nada).
 * - Solo se copian los campos pedidos; los excluidos quedan listados en
 *   `campos_excluidos`. La única transformación de texto permitida es la
 *   corrección de codificación (mojibake) y queda en `transformaciones`.
 */
import type {
  CampoExcluido,
  DecisionT,
  ExperimentContract,
  ExperimentFold,
  FoldMetrics,
  Fuente,
  ImportedSnapshot,
  LstmViabilityContract,
  MegaeventoContract,
  ModelResult,
  RankingContract,
  Snapshot,
  StationContract,
  Transformacion,
  XgboostMetricsContract,
} from "../../shared/schemas/types.ts";
import { SNAPSHOT_REQUESTS, type SnapshotRequest } from "../../apps/dashboard/pending.ts";
import { ReadOnlyGit, sha256 } from "../lib/util.ts";

/** sha256 de blob git citados por DEF-02 (apps/dashboard/pending.ts @ 8c94849). */
export const DASHBOARD_SOURCES = {
  ranking: {
    ruta: "artifacts/oc-e2e-20261024/ranking-response-01.json",
    sha256: "2f904d24dd7ea5c92d79e1ee422f056a0df1978cf0f92d5f86a3431dc71f85eb",
  },
  station: {
    ruta: "artifacts/hito1/reproducibility/dmc/dmc_meteo_2026-09-01.json",
    sha256: "69439eb14bdf6f8982ad1acdeeacb43a25e97eaba630c0b5dbe52613b5a207fd",
  },
  experiment: {
    ruta: "reports/experiment_abcd_h6_results.json",
    sha256: "4bbe4db0054c4c08c08c93cfc0253201475b2fab9562ec61ccd0acc8ae04f8cd",
  },
  lstm: {
    ruta: "reports/sapi63_lstm_viability_report.json",
    sha256: "b9f75e03d9e5b0c9515bc3860fbb3a6a384f13ac2723aaf4e6b52e19dcd0731d",
  },
  xgboost: {
    ruta: "reports/metrics.json",
    sha256: "abebcdf42ff49258161a094552a79648209e7d2f1cd14af3187100ab10421f80",
  },
  megaevento: {
    ruta: "reports/megaevento_2024-02-03_report.json",
    sha256: "32e6eb1ee8e5239bb2972909918d50a930abd85ce198a4417ad31c5e586ed1f5",
  },
} as const;

export type DashboardSourceKey = keyof typeof DASHBOARD_SOURCES;

export class Sha256MismatchError extends Error {}

/** Verifica el sha256 del blob contra el valor citado por DEF-02. */
export function assertBlobSha(key: DashboardSourceKey, bytes: Uint8Array): string {
  const actual = sha256(bytes);
  const expected = DASHBOARD_SOURCES[key].sha256;
  if (actual !== expected) {
    throw new Sha256MismatchError(
      `${DASHBOARD_SOURCES[key].ruta}: sha256 ${actual} ≠ citado por DEF-02 ${expected}. Importación detenida.`,
    );
  }
  return actual;
}

// ------------------------------------------------------------ mojibake

// cp1252: caracteres de 0x80–0x9F que no coinciden con latin-1.
const CP1252: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89,
  "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95,
  "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

const MOJIBAKE = /[ÃÂ][\u0080-¿‘-„†-•…‰‹›€™ŒœŠšŸŽžƒˆ˜]/;

/**
 * Corrige texto UTF-8 que fue decodificado como latin-1/cp1252
 * ("metodolÃ³gico" → "metodológico"). Solo actúa si detecta el patrón y si
 * la reinterpretación es UTF-8 válido; si no, devuelve el texto intacto.
 */
export function fixMojibake(s: string): { text: string; changed: boolean } {
  if (!MOJIBAKE.test(s)) return { text: s, changed: false };
  const bytes: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (cp <= 0xff) bytes.push(cp);
    else if (CP1252[ch] !== undefined) bytes.push(CP1252[ch] as number);
    else return { text: s, changed: false };
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
    return text === s ? { text: s, changed: false } : { text, changed: true };
  } catch {
    return { text: s, changed: false };
  }
}

/** Aplica fixMojibake a una cadena y registra la transformación si la hubo. */
function clean(campo: string, s: string, log: Transformacion[]): string {
  const r = fixMojibake(s);
  if (r.changed) log.push({ campo, tipo: "codificacion: latin1/cp1252 → utf-8 (mojibake)", original: s, resultado: r.text });
  return r.text;
}

function need<T>(o: Record<string, unknown>, k: string, ctx: string): T {
  if (!(k in o)) throw new Error(`${ctx}: falta el campo ${k}`);
  return o[k] as T;
}

function excluded(src: Record<string, unknown>, kept: readonly string[], motivos: Record<string, string>, defecto: string): CampoExcluido[] {
  return Object.keys(src)
    .filter((k) => !kept.includes(k))
    .map((campo) => ({ campo, motivo: motivos[campo] ?? defecto }));
}

type Make = (ruta: string) => Fuente;

// ------------------------------------------------------------ 1. ranking T

export const RANKING_ROTULO = "RETROSPECTIVO · no representa riesgo actual; score relativo, no probabilidad calibrada.";

const RANKING_FIELDS = [
  "schema_version", "model_version", "forecast_time", "inputs_fingerprint", "score_semantics",
  "horizon_hours", "disclaimer", "station_id", "station_name", "weather_timestamp", "cells",
] as const;

export function buildRanking(bytes: Uint8Array, fuente: Make): ImportedSnapshot<RankingContract> {
  const src = JSON.parse(Buffer.from(bytes).toString("utf8")) as Record<string, unknown>;
  const log: Transformacion[] = [];
  const v: Record<string, unknown> = {};
  for (const k of RANKING_FIELDS) {
    const x = need<unknown>(src, k, "ranking");
    v[k] = typeof x === "string" ? clean(k, x, log) : x;
  }
  v.cells = (v.cells as Array<Record<string, unknown>>).map((c) => ({
    cell_id: need<string>(c, "cell_id", "ranking.cells"),
    score: need<number>(c, "score", "ranking.cells"),
    rank: need<number>(c, "rank", "ranking.cells"),
    display_rank: need<number>(c, "display_rank", "ranking.cells"),
    tie_group_size: need<number>(c, "tie_group_size", "ranking.cells"),
  }));
  const valor = v as unknown as RankingContract;
  if (valor.forecast_time !== valor.weather_timestamp) {
    throw new Error(`ranking: forecast_time (${valor.forecast_time}) ≠ weather_timestamp (${valor.weather_timestamp})`);
  }
  const decision: DecisionT = {
    decision: `Instante T = forecast_time del ranking ${DASHBOARD_SOURCES.ranking.ruta}: ${valor.forecast_time}.`,
    instante_t: valor.forecast_time,
    criterio:
      "Decisión provisional de Release: se usa el artefacto de ranking pedido por DEF-02 (pedido 1), cuyo forecast_time coincide con weather_timestamp. Dirección puede preferir otro artefacto del instante T.",
    zona_horaria: "UTC (sufijo Z en forecast_time y weather_timestamp)",
    estado: "PENDIENTE_CONFIRMACION_DIRECCION",
    evidencia: [
      `${DASHBOARD_SOURCES.ranking.ruta}: forecast_time = weather_timestamp = ${valor.forecast_time}`,
      "OUTBOX/DEF-02-IMPL-F1.md, Pedidos a Release §1",
    ],
    claim: "C-T-RANKING",
  };
  return {
    id: "modelo-d-ranking-t",
    titulo: "Modelo D · ranking retrospectivo del instante T",
    clase: "retrospectivo",
    fuente: fuente(DASHBOARD_SOURCES.ranking.ruta),
    sha256: DASHBOARD_SOURCES.ranking.sha256,
    contrato: "sapi-ranking-t@1.0.0",
    rotulo: RANKING_ROTULO,
    campos_excluidos: excluded(
      src,
      RANKING_FIELDS,
      {
        age_hours: "depende de la hora de consulta, no del instante T",
        freshness: "depende de la hora de consulta, no del instante T",
        firms_status: "depende de la hora de consulta, no del instante T",
      },
      "no pedido por DEF-02 (pedido 1)",
    ),
    transformaciones: log,
    decision_t: decision,
    valor,
  };
}

// ------------------------------------------------------- 2. estación 330007

/** "13.5 °C" → {valor: 13.5, unidad: "°C"}; null/"" → null. */
export function parseMeasure(s: unknown): { valor: number | null; unidad: string | null } {
  if (s === null || s === undefined) return { valor: null, unidad: null };
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(.*?)\s*$/.exec(String(s));
  if (!m) return { valor: null, unidad: null };
  return { valor: Number(m[1]), unidad: m[2] || null };
}

export interface StationRecordChoice {
  index: number;
  momento: string;
}

/**
 * Último registro con momento ≤ T, sin mirar hacia adelante (misma regla que
 * src/procesamiento/regional_meteo.py: `series["momento"] <= target`).
 * `momento` viene sin zona: se interpreta en la zona `tz` declarada por el archivo.
 */
export function chooseRecordAtOrBefore(datos: Array<{ momento: string }>, tUtc: string, tz: "UTC"): StationRecordChoice | null {
  if (tz !== "UTC") return null;
  const t = Date.parse(tUtc);
  let best: StationRecordChoice | null = null;
  let bestMs = -Infinity;
  datos.forEach((r, index) => {
    const ms = Date.parse(r.momento.replace(" ", "T") + "Z");
    if (Number.isFinite(ms) && ms <= t && ms > bestMs) {
      bestMs = ms;
      best = { index, momento: r.momento };
    }
  });
  return best;
}

export function buildStation(bytes: Uint8Array, fuente: Make, tUtc: string): ImportedSnapshot<StationContract> {
  const root = JSON.parse(Buffer.from(bytes).toString("utf8")) as Record<string, Record<string, unknown>>;
  const st = root["330007"];
  if (!st) throw new Error("estación: falta la clave 330007");
  const tz = st.timezone;
  const de = st.datosEstaciones as { estacion: Record<string, unknown>; datos: Array<Record<string, string> & { momento: string }> };
  const e = de.estacion;
  const log: Transformacion[] = [];
  const evidencia = [
    `${DASHBOARD_SOURCES.station.ruta}, clave 330007: "timezone": ${JSON.stringify(tz)}, "fechaCreacion": ${JSON.stringify(st.fechaCreacion)} (encabezado del producto DMC)`,
    "src/procesamiento/regional_meteo.py:109 (repo académico @9e70867): combined[\"momento\"] = pd.to_datetime(combined[\"momento\"], utc=True), es decir, el pipeline trata `momento` como UTC",
    "src/procesamiento/regional_meteo.py:176: window = series[(series[\"momento\"] <= target) & ...], sin mirar hacia adelante (misma regla usada aquí)",
    "Coherencia física (secundaria): la temperatura máxima del archivo (20.0 °C) está en 2026-08-31 18:27 UTC = 14:27 hora de Chile (UTC−4)",
  ];
  const base = {
    station_id: String(need(e, "codigoNacional", "estacion")),
    station_name: String(need(e, "nombreEstacion", "estacion")),
    lon: Number(need(e, "longitud", "estacion")),
    lat: Number(need(e, "latitud", "estacion")),
    altura_m: Number(need(e, "altura", "estacion")),
  };
  for (const [campo, orig, res] of [
    ["estacion.latitud", e.latitud, base.lat],
    ["estacion.longitud", e.longitud, base.lon],
  ] as const) {
    log.push({ campo, tipo: "texto → número", original: String(orig), resultado: res });
  }
  const choice = tz === "UTC" ? chooseRecordAtOrBefore(de.datos, tUtc, "UTC") : null;
  if (!choice) {
    throw new Error(
      `estación: zona horaria de momento no determinable (timezone=${JSON.stringify(tz)}) o sin registro ≤ T; no se elige registro`,
    );
  }
  const r = de.datos[choice.index] as Record<string, string> & { momento: string };
  const temp = parseMeasure(r.temperatura);
  const hr = parseMeasure(r.humedadRelativa);
  const wind = parseMeasure(r.fuerzaDelViento);
  const dir = parseMeasure(r.direccionDelViento);
  for (const [campo, orig, res] of [
    ["datos.temperatura", r.temperatura, temp.valor],
    ["datos.humedadRelativa", r.humedadRelativa, hr.valor],
    ["datos.fuerzaDelViento", r.fuerzaDelViento, wind.valor],
    ["datos.direccionDelViento", r.direccionDelViento, dir.valor],
  ] as const) {
    log.push({ campo, tipo: "texto con unidad → número", original: orig ?? null, resultado: res });
  }
  const momentoUtc = r.momento.replace(" ", "T") + "Z";
  log.push({ campo: "datos.momento", tipo: "hora sin zona (declarada UTC) → ISO 8601 UTC", original: r.momento, resultado: momentoUtc });
  if (!wind.unidad) throw new Error("estación: la fuerza del viento no trae unidad");
  const valor: StationContract = {
    ...base,
    momento_utc: momentoUtc,
    temperatura_c: temp.unidad === "°C" ? temp.valor : null,
    humedad_relativa_pct: hr.unidad === "%" ? hr.valor : null,
    viento_valor: wind.valor,
    viento_unidad: wind.unidad,
    direccion_viento_deg: dir.unidad === "°" ? dir.valor : null,
  };
  return {
    id: "estacion-330007-t",
    titulo: "Estación DMC 330007 (Rodelillo) en el instante T",
    clase: "real",
    fuente: fuente(DASHBOARD_SOURCES.station.ruta),
    sha256: DASHBOARD_SOURCES.station.sha256,
    contrato: "station-t@1.0.0",
    rotulo: "Meteorología regional de una sola estación; no es un valor por celda.",
    nota: `Se importa 1 de ${de.datos.length} registros de 330007 y solo los campos pedidos. Las claves 330004 y 330005 del archivo traen "error" y no se importan.`,
    campos_excluidos: [
      { campo: "330004, 330005", motivo: "el archivo trae {\"error\": \"Información no disponible\"}" },
      { campo: "330007.datosEstaciones.datos[] (resto de registros)", motivo: "solo se importa el registro del instante T" },
      { campo: "otras variables del registro (presión, punto de rocío, ráfagas, etc.)", motivo: "no pedidas por DEF-02 (pedido 2)" },
    ],
    transformaciones: log,
    decision_t: {
      decision: `Registro de 330007 con momento ${r.momento} (UTC): el último con momento ≤ T = ${tUtc}.`,
      instante_t: tUtc,
      criterio: "Último registro con momento ≤ T, sin mirar hacia adelante (regla de regional_meteo.py). Decisión provisional de Release.",
      zona_horaria: "UTC",
      registro_origen: `datos[${choice.index}] momento "${r.momento}"`,
      estado: "PENDIENTE_CONFIRMACION_DIRECCION",
      evidencia,
      claim: "C-T-ESTACION",
    },
    valor,
  };
}

// --------------------------------------------------- 3. experimento ABCD h6

const MODELS = [
  "modelo_A", "modelo_B", "modelo_C", "modelo_D",
  "baseline_azar", "baseline_prevalencia", "baseline_historial_crudo_sin_entrenar",
] as const;
const METRICS = ["pr_auc", "roc_auc", "recall@5", "precision@5", "n_test", "n_positivos_test_filas"] as const;
const FOLD_FIELDS = ["fold", "test_bloque", "train_bloques", "n_train", "n_test", "n_positivos_train_filas", "n_positivos_test_filas"] as const;

export function buildExperiment(bytes: Uint8Array, fuente: Make): ImportedSnapshot<ExperimentContract> {
  const src = JSON.parse(Buffer.from(bytes).toString("utf8")) as Record<string, unknown>;
  const log: Transformacion[] = [];
  const folds = (need<Array<Record<string, unknown>>>(src, "folds", "experimento")).map((f): ExperimentFold => {
    const out: Record<string, unknown> = {};
    for (const k of FOLD_FIELDS) out[k] = need(f, k, `experimento.fold`);
    const fila = (need<Record<string, unknown>>(f, "resultados", "experimento.fold") as { fila: Record<string, Record<string, unknown>> }).fila;
    const res: Record<string, ModelResult> = {};
    for (const m of MODELS) {
      const r = fila[m];
      if (!r) continue;
      if ("error" in r) {
        res[m] = { error: clean(`folds[${String(f.fold)}].${m}.error`, String(r.error), log) };
        continue;
      }
      const mm: Record<string, number> = {};
      for (const k of METRICS) if (k in r) mm[k] = r[k] as number;
      res[m] = mm as unknown as ModelResult;
    }
    out.resultados = { fila: res };
    return out as unknown as ExperimentFold;
  });
  return {
    id: "experimento-abcd-h6",
    titulo: "Experimento ABCD h6 · folds walk-forward (preliminar)",
    clase: "retrospectivo",
    fuente: fuente(DASHBOARD_SOURCES.experiment.ruta),
    sha256: DASHBOARD_SOURCES.experiment.sha256,
    contrato: "experiment-abcd-h6@1.0.0",
    rotulo: "PRELIMINAR · exploratorio; no es evidencia de capacidad predictiva (ver AVISO literal).",
    campos_excluidos: [
      ...excluded(src, ["AVISO", "horizon_hours", "folds"], {}, "no pedido por DEF-02 (pedido 3)"),
      { campo: "folds[].{train_start, train_end, test_start, test_end, n_positive_dates_test, largest_episode_fraction_test}", motivo: "no pedido por DEF-02 (pedido 3)" },
      { campo: "folds[].resultados.fila.*.{brier_score, precision@3, recall@3, n_forecast_times_con_positivo_evaluados@*}", motivo: "no pedido por DEF-02 (pedido 3)" },
    ],
    transformaciones: log,
    valor: {
      AVISO: clean("AVISO", need<string>(src, "AVISO", "experimento"), log),
      horizon_hours: need<number>(src, "horizon_hours", "experimento"),
      folds,
    },
  };
}

// ---------------------------------------------------- 4. LSTM viabilidad

const LSTM_STATS = [
  "n_positivos", "ratio_desbalance", "n_folds_walk_forward", "folds_con_cero_positivos_test",
  "secuencias_validas_totales", "shape_3d_secuencias", "positivos_en_secuencias_validas",
] as const;

export function buildLstm(bytes: Uint8Array, fuente: Make): ImportedSnapshot<LstmViabilityContract> {
  const src = JSON.parse(Buffer.from(bytes).toString("utf8")) as Record<string, unknown>;
  const log: Transformacion[] = [];
  const est = need<Record<string, unknown>>(src, "estadisticas", "lstm");
  const con = need<Record<string, unknown>>(src, "conclusion", "lstm");
  const estadisticas: Record<string, unknown> = {};
  for (const k of LSTM_STATS) estadisticas[k] = need(est, k, "lstm.estadisticas");
  return {
    id: "lstm-viabilidad-sapi63",
    titulo: "LSTM · análisis de viabilidad (SAPI-63)",
    clase: "pendiente_validacion",
    fuente: fuente(DASHBOARD_SOURCES.lstm.ruta),
    sha256: DASHBOARD_SOURCES.lstm.sha256,
    contrato: "lstm-viability@1.0.0",
    rotulo: "Análisis de viabilidad de datos para una LSTM; no hay modelo LSTM en esta plataforma.",
    campos_excluidos: [
      ...excluded(src, ["sapi_issue", "estadisticas", "conclusion"], {}, "no pedido por DEF-02 (pedido 4)"),
      { campo: "estadisticas.* (resto)", motivo: "no pedido por DEF-02 (pedido 4)" },
      { campo: "conclusion.* salvo veredicto y aviso (incluye metricas_requeridas_si_se_entrena)", motivo: "no pedido por DEF-02 (pedido 4)" },
    ],
    transformaciones: log,
    valor: {
      sapi_issue: need<string>(src, "sapi_issue", "lstm"),
      estadisticas: estadisticas as LstmViabilityContract["estadisticas"],
      conclusion: {
        veredicto: clean("conclusion.veredicto", need<string>(con, "veredicto", "lstm.conclusion"), log),
        aviso: clean("conclusion.aviso", need<string>(con, "aviso", "lstm.conclusion"), log),
      },
    },
  };
}

// ------------------------------------------------------- 5. métricas xgboost

export function buildXgboost(bytes: Uint8Array, fuente: Make): ImportedSnapshot<XgboostMetricsContract> {
  const src = JSON.parse(Buffer.from(bytes).toString("utf8")) as Record<string, unknown>;
  const x = need<Record<string, unknown>>(src, "xgboost", "metrics");
  const b = need<Record<string, unknown>>(src, "baseline", "metrics");
  const log: Transformacion[] = [];
  return {
    id: "metricas-xgboost",
    titulo: "Métricas XGBoost (reports/metrics.json)",
    clase: "pendiente_validacion",
    fuente: fuente(DASHBOARD_SOURCES.xgboost.ruta),
    sha256: DASHBOARD_SOURCES.xgboost.sha256,
    contrato: "xgboost-metrics@1.0.0",
    rotulo: "Sin corrida real: los valores son null en el origen (ver _nota literal).",
    campos_excluidos: excluded(
      src,
      ["xgboost", "baseline", "_nota"],
      { _valores_historicos_fabricados_no_usar: "valores fabricados (mock de tests) según el propio archivo; prohibido importarlos" },
      "no pedido por DEF-02 (pedido 5)",
    ),
    transformaciones: log,
    valor: {
      // null se mantiene null: nunca se reemplaza por un valor plausible.
      xgboost: { recall: need<number | null>(x, "recall", "metrics.xgboost"), auc_roc: need<number | null>(x, "auc_roc", "metrics.xgboost") },
      baseline: { recall: need<number | null>(b, "recall", "metrics.baseline") },
      _nota: clean("_nota", need<string>(src, "_nota", "metrics"), log),
    },
  };
}

// --------------------------------------------------------- 6. megaevento

const MEGA_FIELDS = [
  "fecha", "n_detecciones_firms", "primera_deteccion", "ultima_deteccion", "celdas_afectadas",
  "n_celdas_afectadas", "n_raw_episodes", "n_positive_rows_ese_dia", "n_positive_rows_mes_completo",
  "n_positive_rows_dataset_completo", "fraccion_del_mes", "fraccion_del_dataset_completo", "conclusion",
] as const;

export function buildMegaevento(bytes: Uint8Array, fuente: Make): ImportedSnapshot<MegaeventoContract> {
  const src = JSON.parse(Buffer.from(bytes).toString("utf8")) as Record<string, unknown>;
  const log: Transformacion[] = [];
  const v: Record<string, unknown> = {};
  for (const k of MEGA_FIELDS) {
    const x = need<unknown>(src, k, "megaevento");
    v[k] = typeof x === "string" ? clean(k, x, log) : x;
  }
  return {
    id: "megaevento-2024-02-03",
    titulo: "Megaevento del 2024-02-03 · concentración de positivos",
    clase: "retrospectivo",
    fuente: fuente(DASHBOARD_SOURCES.megaevento.ruta),
    sha256: DASHBOARD_SOURCES.megaevento.sha256,
    contrato: "megaevento@1.0.0",
    rotulo: "RETROSPECTIVO · describe la concentración de etiquetas positivas en un día; no es un resultado de modelo.",
    campos_excluidos: excluded(src, MEGA_FIELDS, {}, "no pedido por DEF-02 (pedido 6)"),
    transformaciones: log,
    valor: v as unknown as MegaeventoContract,
  };
}

// ------------------------------------------- relevo del candidato (a5364e6)

function pick<T, K extends keyof T>(value: T, fields: readonly K[]): Pick<T, K> {
  return Object.fromEntries(fields.map((field) => {
    if (value[field] === undefined) throw new Error(`Falta el campo de origen: ${String(field)}`);
    return [field, value[field]];
  })) as Pick<T, K>;
}

function ranking(raw: RankingContract): RankingContract {
  const header = pick(raw, [
    "schema_version", "model_version", "forecast_time", "inputs_fingerprint",
    "score_semantics", "horizon_hours", "station_id", "station_name", "weather_timestamp",
  ]);
  const cells = raw.cells.map((row) => pick(row, ["cell_id", "score", "rank", "display_rank", "tie_group_size"]));
  const ids = new Set(cells.map((row) => row.cell_id));
  const ranks = new Set(cells.map((row) => row.rank));
  const positions = Array.from({ length: 50 }, (_, index) => index + 1);
  if (header.forecast_time !== "2026-09-01T00:00:00Z" || cells.length !== positions.length ||
    !positions.every((i) => ids.has(`VP-${String(i).padStart(3, "0")}`) && ranks.has(i))) {
    throw new Error("Ranking incompatible con el instante T o la grilla Risk");
  }
  // El aviso del blob ratificado trae una capa adicional de codificación Latin-1.
  const disclaimer = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(raw.disclaimer, "latin1"));
  return { ...header, disclaimer, cells };
}

const MODEL_KEYS = [
  "modelo_A", "modelo_B", "modelo_C", "modelo_D", "baseline_azar",
  "baseline_prevalencia", "baseline_historial_crudo_sin_entrenar",
] as const;

function metrics(raw: ModelResult): ModelResult {
  if ("error" in raw) return pick(raw, ["error"]);
  const fields = [
    "pr_auc", "roc_auc", "recall@5", "n_test", "n_positivos_test_filas",
  ] as const satisfies readonly (keyof FoldMetrics)[];
  return {
    ...pick(raw, fields),
    ...(raw["precision@5"] === undefined ? {} : pick(raw, ["precision@5"])),
  };
}

function experiment(raw: ExperimentContract): ExperimentContract {
  const folds = raw.folds.map((fold): ExperimentFold => ({
    ...pick(fold, [
      "fold", "test_bloque", "train_bloques", "n_train", "n_test",
      "n_positivos_train_filas", "n_positivos_test_filas",
    ]),
    resultados: { fila: Object.fromEntries(MODEL_KEYS.map((model) => {
      const row = fold.resultados.fila[model];
      if (!row) throw new Error(`Falta ${model} en el fold ${fold.fold}`);
      return [model, metrics(row)];
    })) },
  }));
  return { ...pick(raw, ["AVISO", "horizon_hours"]), folds };
}

function lstm(raw: LstmViabilityContract): LstmViabilityContract {
  return {
    sapi_issue: raw.sapi_issue,
    estadisticas: pick(raw.estadisticas, [
      "n_positivos", "ratio_desbalance", "n_folds_walk_forward", "folds_con_cero_positivos_test",
      "secuencias_validas_totales", "shape_3d_secuencias", "positivos_en_secuencias_validas",
    ]),
    conclusion: pick(raw.conclusion, ["veredicto", "aviso"]),
  };
}

function xgboost(raw: XgboostMetricsContract): XgboostMetricsContract {
  // Solo la primera oración de _nota, anterior al recuento de cifras fabricadas.
  const note = raw._nota.match(/^.+?\.(?= Los valores )/u)?.[0];
  if (!note) throw new Error("Formato inesperado de _nota en metrics.json");
  return { xgboost: pick(raw.xgboost, ["recall", "auc_roc"]), baseline: pick(raw.baseline, ["recall"]), _nota: note };
}

function megaevento(raw: MegaeventoContract): MegaeventoContract {
  return pick(raw, [
    "fecha", "n_detecciones_firms", "primera_deteccion", "ultima_deteccion", "celdas_afectadas",
    "n_celdas_afectadas", "n_raw_episodes", "n_positive_rows_ese_dia", "n_positive_rows_mes_completo",
    "n_positive_rows_dataset_completo", "fraccion_del_mes", "fraccion_del_dataset_completo", "conclusion",
  ]);
}

function derive<T>(
  git: ReadOnlyGit, request: SnapshotRequest, project: (source: T) => T, nota: string,
): { archivo: string; snapshot: Snapshot<T> } {
  const { id, titulo, clase, fuente, rotulo, archivo } = request;
  const bytes = git.showBlob(fuente.sha_origen, fuente.ruta);
  const hash = sha256(bytes);
  if (hash !== request.sha256) throw new Error(`SHA-256 de origen inesperado: ${fuente.ruta} (${hash})`);
  return {
    archivo,
    snapshot: { id, titulo, clase, fuente, sha256: hash, rotulo, nota, valor: project(JSON.parse(bytes.toString("utf8")) as T) },
  };
}

export function dashboardSnapshots(git: ReadOnlyGit) {
  const requests = SNAPSHOT_REQUESTS;
  return [
    derive(git, requests.ranking, ranking, "Campos retrospectivos del blob ratificado. Aviso normalizado de Latin-1 a UTF-8. Se omiten los campos de frescura."),
    derive(git, requests.experiment, experiment, "Resultados por fila. AVISO literal del informe de origen."),
    derive(git, requests.lstm, lstm, "Estudio de viabilidad e infraestructura de secuencias."),
    derive(git, requests.xgboost, xgboost, "Métricas nulas y primera oración de _nota, sobre el estado de la corrida."),
    derive(git, requests.megaevento, megaevento, "Alcance legado del informe: día calendario, episodios crudos y asignación del pipeline reportado."),
  ];
}
