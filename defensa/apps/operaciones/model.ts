/**
 * Lógica pura del centro de operaciones (sin DOM ni MapLibre).
 *
 * Todo estado que se muestra se DERIVA de snapshots versionados. Si un dato
 * no existe en un snapshot, la capa o el modelo queda "pendiente" y la UI lo
 * dice; nunca se rellena.
 */
import type {
  ExperimentContract, LstmViabilityContract, MegaeventoContract, RankingContract, RegionalStationSnapshot, XgboostMetricsContract,
} from "../dashboard/contracts.ts";
import { rankBand, withTieGroups } from "../dashboard/ranking.ts";
import type { RiskCell } from "../../shared/geo/geo-core.ts";
import type { Clase, Snapshot } from "../../shared/schemas/types.ts";

// ------------------------------------------------------------------ Modelos

export type ModelEstado = "prototipo_retrospectivo" | "preliminar" | "sin_corrida" | "no_entrenado" | "pendiente";

export interface ModelEntry {
  id: "modelo-d" | "abcd-h6" | "xgboost" | "lstm" | "spread";
  nombre: string;
  familia: string;
  estado: ModelEstado;
  /** Rótulo corto del estado, derivado del snapshot. */
  estadoLabel: string;
  /** Detalle literal o derivado del snapshot (nunca una cifra inventada). */
  detalle: string;
  /** ¿Tiene una salida espacial que se pueda dibujar en el mapa? */
  salidaMapa: boolean;
  clase: Clase;
  /** id del snapshot en MANIFEST (para el enlace a /evidencias/). */
  refId: string | null;
}

export interface ModelInputs {
  modelD: Snapshot<{ model_version: string; status: string; model_type: string; aviso: string }> | null;
  ranking: Snapshot<RankingContract> | null;
  experiment: Snapshot<ExperimentContract> | null;
  xgboost: Snapshot<XgboostMetricsContract> | null;
  lstm: Snapshot<LstmViabilityContract> | null;
}

export const ESTADO_LABEL: Record<ModelEstado, string> = {
  prototipo_retrospectivo: "Prototipo · ranking retrospectivo",
  preliminar: "Preliminar · solo métricas",
  sin_corrida: "Sin corrida real",
  no_entrenado: "No entrenado",
  pendiente: "Pendiente",
};

export function modelCatalog(i: ModelInputs): ModelEntry[] {
  const out: ModelEntry[] = [];

  out.push(
    i.modelD && i.ranking
      ? {
          id: "modelo-d",
          nombre: "Modelo D",
          familia: i.modelD.valor.model_type,
          estado: "prototipo_retrospectivo",
          estadoLabel: `${i.modelD.valor.status} · ranking del ${i.ranking.valor.forecast_time.slice(0, 10)}`,
          detalle: i.ranking.rotulo ?? i.modelD.valor.aviso,
          salidaMapa: true,
          clase: i.ranking.clase,
          refId: i.ranking.id,
        }
      : {
          id: "modelo-d",
          nombre: "Modelo D",
          familia: i.modelD?.valor.model_type ?? "—",
          estado: "pendiente",
          estadoLabel: "Sin ranking en snapshot",
          detalle: "No hay snapshot de ranking para dibujar.",
          salidaMapa: false,
          clase: "pendiente_validacion",
          refId: i.modelD?.id ?? null,
        },
  );

  if (i.experiment) {
    const nFolds = i.experiment.valor.folds.length;
    out.push({
      id: "abcd-h6",
      nombre: "Modelos A–C (experimento ABCD-H6)",
      familia: "Comparación walk-forward",
      estado: "preliminar",
      estadoLabel: `Preliminar · ${nFolds} folds`,
      detalle: i.experiment.rotulo ?? "PRELIMINAR",
      salidaMapa: false,
      clase: i.experiment.clase,
      refId: i.experiment.id,
    });
  }

  if (i.xgboost) {
    const v = i.xgboost.valor;
    const sinCorrida = v.xgboost.recall === null && v.xgboost.auc_roc === null;
    out.push({
      id: "xgboost",
      nombre: "XGBoost",
      familia: "Gradient boosting",
      estado: sinCorrida ? "sin_corrida" : "preliminar",
      estadoLabel: sinCorrida ? "Sin corrida real (métricas null)" : "Con métricas registradas",
      detalle: i.xgboost.rotulo ?? v._nota,
      salidaMapa: false,
      clase: i.xgboost.clase,
      refId: i.xgboost.id,
    });
  }

  if (i.lstm) {
    const veredicto = i.lstm.valor.conclusion.veredicto;
    const corto = veredicto.split("(")[0]!.trim();
    out.push({
      id: "lstm",
      nombre: "LSTM / RNN",
      familia: "Secuencias temporales",
      estado: "no_entrenado",
      estadoLabel: `No entrenada · viabilidad: ${corto.toLowerCase()}`,
      detalle: i.lstm.rotulo ?? veredicto,
      salidaMapa: false,
      clase: i.lstm.clase,
      refId: i.lstm.id,
    });
  }

  out.push({
    id: "spread",
    nombre: "SAPI Spread",
    familia: "Propagación (malla 375 m, EPSG:32719)",
    estado: "pendiente",
    estadoLabel: "Pendiente ML-05 · solo fixture sintético",
    detalle: "Sin salida real. Malla separada de SAPI Risk; no se convierte entre grillas.",
    salidaMapa: false,
    clase: "pendiente_validacion",
    refId: null,
  });

  return out;
}

// -------------------------------------------------------------------- Capas

export type LayerId = "base" | "grilla" | "ranking" | "megaevento" | "firms" | "estacion" | "spread";

export interface LayerDef {
  id: LayerId;
  nombre: string;
  disponible: boolean;
  /** Por qué no está disponible, o qué representa. */
  nota: string;
  clase: Clase | null;
  porDefecto: boolean;
}

export function layerCatalog(opts: { ranking: boolean; megaevento: boolean; modeloMapa: boolean }): LayerDef[] {
  return [
    { id: "base", nombre: "Cartografía base (OSM)", disponible: true, nota: "Costa, vías y áreas urbanas · © OpenStreetMap (ODbL)", clase: null, porDefecto: true },
    { id: "grilla", nombre: "Grilla SAPI Risk · 50 celdas", disponible: true, nota: "Geometría de análisis, EPSG:4326", clase: "real", porDefecto: true },
    {
      id: "ranking",
      nombre: "Ranking Modelo D (retrospectivo)",
      disponible: opts.ranking && opts.modeloMapa,
      nota: !opts.ranking ? "Sin snapshot de ranking" : opts.modeloMapa ? "Quintiles de rango; no es probabilidad" : "El modelo seleccionado no tiene salida espacial",
      clase: "retrospectivo",
      porDefecto: true,
    },
    {
      id: "megaevento",
      nombre: "Celdas afectadas 03-02-2024",
      disponible: opts.megaevento,
      nota: opts.megaevento ? "Asignación del pipeline legado; día calendario" : "Sin snapshot del caso",
      clase: "retrospectivo",
      porDefecto: false,
    },
    { id: "firms", nombre: "Detecciones FIRMS puntuales", disponible: false, nota: "Pendiente snapshot FIRMS 02–05/02/2024 (C3/C4)", clase: "pendiente_validacion", porDefecto: false },
    { id: "estacion", nombre: "Estación DMC 330007", disponible: false, nota: "Lectura regional en el panel; sin capa meteorológica por celda", clase: "pendiente_validacion", porDefecto: false },
    { id: "spread", nombre: "SAPI Spread (375 m)", disponible: false, nota: "Pendiente ML-05; malla separada", clase: "pendiente_validacion", porDefecto: false },
  ];
}

// ----------------------------------------------------------------- GeoJSON

export interface CellProps {
  cell_id: string;
  row: number;
  col: number;
  /** Banda de rango 1..5 (0 = sin ranking). */
  band: number;
  display_rank: number | null;
  afectada: boolean;
}

export interface CellFeature {
  type: "Feature";
  id: number;
  properties: CellProps;
  geometry: { type: "Polygon"; coordinates: [number, number][][] };
}

export function cellsFeatureCollection(
  cells: readonly RiskCell[],
  ranking: RankingContract | null,
  afectadas: readonly string[] = [],
): { type: "FeatureCollection"; features: CellFeature[] } {
  const ranked = ranking ? withTieGroups(ranking.cells) : [];
  const byId = new Map(ranked.map((r) => [r.cell_id, r]));
  const af = new Set(afectadas);
  return {
    type: "FeatureCollection",
    features: cells.map((c, idx) => {
      const [w, s, e, n] = c.bbox;
      const r = byId.get(c.cell_id);
      return {
        type: "Feature",
        id: idx + 1,
        properties: {
          cell_id: c.cell_id,
          row: c.row,
          col: c.col,
          band: r ? rankBand(r.display_rank, ranked.length) : 0,
          display_rank: r?.display_rank ?? null,
          afectada: af.has(c.cell_id),
        },
        geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
      };
    }),
  };
}

// ------------------------------------------------------- Reconstrucción

export interface TimelineItem {
  id: "ventana-inicio" | "ventana-fin";
  /** Siempre del snapshot satelital: nunca el inicio del evento/incendio. */
  tipo: "snapshot";
  momento: string;
  titulo: string;
  detalle: string;
}

/**
 * Claves temporales del caso: el inicio del evento NO está en el snapshot
 * (null a propósito); lo acreditado es la ventana del snapshot satelital.
 */
export function megaeventoClaves(m: MegaeventoContract) {
  return {
    inicioEvento: null as string | null,
    snapshotFecha: m.fecha,
    ventanaInicio: m.primera_deteccion,
    ventanaFin: m.ultima_deteccion,
    progresionHorariaDisponible: false,
  };
}

/** Línea de tiempo SOLO con instantes presentes en el snapshot del caso. */
export function reconstructionTimeline(m: MegaeventoContract): TimelineItem[] {
  return [
    {
      id: "ventana-inicio",
      tipo: "snapshot",
      momento: m.primera_deteccion,
      titulo: "Inicio de la ventana del snapshot satelital",
      detalle: `Primera detección FIRMS del registro del ${m.fecha} (UTC). No es el inicio del evento.`,
    },
    {
      id: "ventana-fin",
      tipo: "snapshot",
      momento: m.ultima_deteccion,
      titulo: "Fin de la ventana del snapshot satelital",
      detalle: `${m.n_detecciones_firms} detecciones en ${m.n_celdas_afectadas} celdas; ${m.n_raw_episodes} episodios crudos.`,
    },
  ];
}

// ------------------------------------------------------------- Centro de datos

export type SourceEstado = "disponible" | "pendiente" | "no_configurado";

export interface SourceEntry {
  id: "dmc" | "firms" | "noaa" | "copernicus";
  nombre: string;
  estado: SourceEstado;
  estadoLabel: string;
  cobertura: string;
  timestamp: string;
  detalle: string;
  refId: string | null;
}

/**
 * Catálogo de fuentes externas visibles (Fase E). Cada estado se deriva de
 * los snapshots presentes; sin evidencia en MANIFEST ⇒ «sin snapshot»,
 * jamás «conectado» simulado.
 */
export function sourceCatalog(opts: {
  station: RegionalStationSnapshot | null;
  megaevento: Snapshot<MegaeventoContract> | null;
}): SourceEntry[] {
  const station = opts.station?.valor;
  const mega = opts.megaevento?.valor ?? null;
  return [
    {
      id: "dmc",
      nombre: "DMC · estación regional 330007",
      estado: station ? "disponible" : "pendiente",
      estadoLabel: station ? "Lectura regional versionada" : "Pendiente de snapshot",
      cobertura: station ? `Una estación regional · ${station.station_id} ${station.station_name}` : "—",
      timestamp: station?.momento_utc ?? "—",
      detalle: station ? "Selección provisional para T. Uso por el servicio sin acreditar." : "Lectura regional pendiente.",
      refId: opts.station?.id ?? null,
    },
    {
      id: "firms",
      nombre: "FIRMS (anomalías térmicas satelitales)",
      estado: mega ? "disponible" : "pendiente",
      estadoLabel: mega ? "Snapshot disponible (agregado del día)" : "Pendiente de snapshot",
      cobertura: mega ? `Día calendario ${mega.fecha} · ${mega.n_celdas_afectadas} celdas afectadas` : "—",
      timestamp: mega ? `${mega.primera_deteccion} → ${mega.ultima_deteccion}` : "—",
      detalle: mega
        ? `${mega.n_detecciones_firms} detecciones agregadas el día del snapshot; detecciones puntuales y progresión horaria pendientes (C3/C4).`
        : "Sin snapshot del caso en esta entrega.",
      refId: opts.megaevento?.id ?? null,
    },
    {
      id: "noaa",
      nombre: "NOAA",
      estado: "no_configurado",
      estadoLabel: "Sin snapshot en esta entrega",
      cobertura: "—",
      timestamp: "—",
      detalle: "No hay evidencia NOAA en el MANIFEST de esta entrega: no se declara cobertura ni disponibilidad.",
      refId: null,
    },
    {
      id: "copernicus",
      nombre: "Copernicus",
      estado: "no_configurado",
      estadoLabel: "Sin snapshot en esta entrega",
      cobertura: "—",
      timestamp: "—",
      detalle: "No hay evidencia Copernicus en el MANIFEST de esta entrega: no se declara cobertura ni disponibilidad.",
      refId: null,
    },
  ];
}

/** "2024-02-03 05:56:00+00:00" → "05:56 UTC" (sin convertir zona). */
export function hhmmUtc(s: string): string {
  const m = /(\d{2}):(\d{2})/.exec(s.split(" ")[1] ?? s);
  return m ? `${m[1]}:${m[2]} UTC` : s;
}
