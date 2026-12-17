/**
 * Capa narrativa del monitor (Operación 07 · Bloque 01). Lógica pura, sin DOM.
 *
 * Fuente: data/monitor/narrativa.json (contrato de Reserve A + series del monitor).
 * Reglas:
 *  - Ninguna función inventa resolución temporal: cada serie conserva su paso original
 *    (DMC 15 min, ERA5/ERA5-Land horario, FIRMS por detección).
 *  - Las anotaciones no son hechos hasta que el investigador las confirma (CONFIRMADOS).
 *  - El área quemada solo existe como perímetro final retrospectivo: no hay serie temporal.
 */
import narrJson from "../../data/monitor/narrativa.json";
import { HOUR, hourlyHistogram, nearestPlace, parseT } from "./model.ts";
import type { ExtensionIndex, MonitorData } from "./model.ts";
import { evaluar } from "./semaforo.ts";
import type { Evaluacion } from "./semaforo.ts";

export type Evidencia = "dato-sellado" | "reportado" | "reportado-prensa" | "pendiente-investigador";
export type Etapa = "previo" | "inicio" | "evolucion" | "impacto" | "respuesta";

export interface FuenteRef {
  id: string;
  nombre: string;
  archivo: string;
  sha256: string;
}

export interface NarrEvent {
  id: string;
  categoria: string;
  etapa: Etapa;
  t: string | null;
  tHasta?: string;
  titulo: string;
  texto: string;
  sector: string | null;
  ancla: [number, number] | null;
  evidencia: Evidencia;
  fuente: FuenteRef | null;
  importante: boolean;
  /** Clasificación del contrato V2.1 (observado, derivado, documentado) o null. */
  clase: string | null;
}

export interface SemFuente {
  nodo: string;
  distanciaKm: number;
  evaluables: number;
  rojo: number;
  ambarInst: number;
  ambar10min: number | null;
  verde: number;
  gris: number;
  estado: string;
  estacionFisica: boolean;
  nota: string;
}

export interface NarrCell {
  id: string;
  idContrato: string;
  tipo: "matriz" | "extension";
  row: number;
  col: number;
  lat: number;
  lon: number;
  ha: { emsr715Del: number | null; emsr715Gra: number | null };
  /** Cobertura natural dentro del perímetro quemado (adenda V2.3, nat_dentro_*). */
  usoNatural: Record<string, number>;
  /** Total de la capa de cobertura natural en la celda, incluido lo no quemado (nat_capa_completa_*). */
  usoCapaCompletaHa: number;
  edificado: { danado: number; destruido: number; posiblementeDanado: number };
  worldcover: Record<string, number>;
  nodos: Record<"dmc" | "noaa" | "era5" | "era5land", { nodo: string; nodoContrato?: string; km: number } | null>;
  /** Edificaciones afectadas EMSN188 por grado (damage_gra 1, 2, 3). */
  dano: { posible: number; danado: number; destruido: number };
  asentamientos: { n: number; areaHa: number };
  /** Resumen del semáforo de la ventana (V2.1 de Reserve A, umbrales estrictos). */
  semaforo: { dmc: SemFuente; era5: SemFuente; era5land: SemFuente };
}

export interface NarrNode {
  id: string;
  lat: number;
  lon: number;
  tempC: (number | null)[];
  rh: (number | null)[];
  windKmh?: (number | null)[];
  windDirFrom?: (number | null)[];
  gustKmh?: (number | null)[];
}

export interface NarrData {
  meta: {
    schema: string;
    fuentes: { archivo: string; sha256: string }[];
    manifiestos: { superficie: { sha256: string }; c303030: { sha256: string } };
    superficie: { perimetro_emsr715_del_v2: { poligonos: number; hectareas: number }; perimetro_emsr715_gra_v3: { poligonos: number; hectareas: number }; matriz_50_celdas: Record<string, number>; extension_7_celdas: Record<string, number>; nota: string };
    consistencia: { notaViento: string };
    estacionCelda: string;
    firms: { regionalEnVentana: number; enEncuadre: number; dentroDelPerimetroFinal: number; primerPasoRegional: number; primerPasoEnEncuadre: number; primerPasoEnPerimetro: number; fuenteSerie: string; nota: string };
    confirmados: Record<string, string>;
    manifiestoSello: { sha256: string; sha256sums: string };
    usoDentroDelPerimetro: { porClaseHa: Record<string, number>; sumaHa: number; bosqueHa: number; capaEnteraHa: number; fueraDelPerimetroHa: number };
    adendaUsos: { schema: string; celdasCorregidas: number; excesoCorregidoHa: number; nota: string; fuentes: { archivo: string; sha256: string }[] };
    era5Incertidumbre: Record<string, { series: number; rangoMaxC: number; horasCambianT30: number }>;
    notas: string[];
  };
  meteo: {
    dmc15: { inicio: string; pasoMin: number; n: number; tempC: (number | null)[]; rh: (number | null)[]; windKmh: (number | null)[]; /** Promedio de 10 min (el que usa el semáforo V3). */ wind10Kmh: (number | null)[]; windDirFrom: (number | null)[] };
    /** Primer instante de cada reanálisis, leído de su CSV. */
    inicio: { era5: string; era5land: string };
    era5: NarrNode[];
    era5land: NarrNode[];
    noaa: { id: string; lat: number; lon: number; registros: number }[];
  };
  celdas: NarrCell[];
  eventos: NarrEvent[];
}

/**
 * Acontecimientos confirmados en el dataset sellado de Reserve A (campo CONFIRMADOS del contrato, con su evidencia).
 * Se traducen a los ids del monitor. Los hitos de prensa (crono-*), lo reportado y lo pendiente nunca entran.
 */
const ID_MONITOR: Record<string, string> = { "crono-06": "d-goes", "firms-paso-1838": "d-firms-paso1", "conaf-complejo-las-tablas": "a-conaf", "perimetro-emsr715": "a-perimetro", "dano-emsn188": "a-danos" };
export const CONFIRMADOS: readonly string[] = Object.keys((narrJson as unknown as { meta: { confirmados: Record<string, string> } }).meta.confirmados).map((k) => ID_MONITOR[k]!).filter(Boolean);
/**
 * Salvaguarda: hectáreas de cobertura natural que exceden lo quemado en la celda (0 si son compatibles).
 * Con la adenda V2.3 es 0 en todas; si una revisión futura vuelve a medir la capa completa, no se muestra como quemado.
 */
export function usoExcedeQuemado(c: Pick<NarrCell, "usoNatural" | "ha">): number {
  const suma = Object.values(c.usoNatural).reduce((a, b) => a + b, 0);
  const exc = suma - (c.ha.emsr715Del ?? 0);
  return exc > 1 ? exc : 0;
}
/** Equivalencia documentada de damage_gra (EMSN188, Tabla 4-1), de mayor a menor severidad, con su color en el mapa. */
export const DANO_EMSN188 = [
  { codigo: 3, etiqueta: "destruido", color: "#D6372F" },
  { codigo: 2, etiqueta: "dañado", color: "#E8702A" },
  { codigo: 1, etiqueta: "posible daño", color: "#F2B134" },
] as const;
export const evidenciaConfirmacion = (id: string): string | null => {
  const k = Object.entries(ID_MONITOR).find(([, v]) => v === id)?.[0];
  return k ? (narrJson as unknown as { meta: { confirmados: Record<string, string> } }).meta.confirmados[k] ?? null : null;
};
export const esConfirmado = (id: string, confirmados: readonly string[] = CONFIRMADOS): boolean => confirmados.includes(id);

// ------------------------------------------------------------ Meteorología

export interface DmcSample {
  /** Instante de la muestra vigente (la última a las HH:00/15/30/45 que no supera tMs). */
  sampleMs: number;
  tempC: number | null;
  rh: number | null;
  /** Lectura instantánea (informativa). */
  windKmh: number | null;
  /** Promedio de 10 min: el que evalúa el semáforo. */
  wind10Kmh: number | null;
  windDirFrom: number | null;
  crit: Evaluacion;
}

/** Última muestra del DMC (15 min) con instante ≤ tMs; `null` fuera de la serie. No interpola. */
export function dmcAt(n: NarrData, tMs: number): DmcSample | null {
  const m = n.meteo.dmc15;
  const t0 = Date.parse(`${m.inicio.slice(0, 16)}:00Z`);
  const i = Math.floor((tMs - t0) / (m.pasoMin * 60_000));
  if (i < 0 || i >= m.n) return null;
  const tempC = m.tempC[i] ?? null;
  const rh = m.rh[i] ?? null;
  const wind10Kmh = m.wind10Kmh[i] ?? null;
  return { sampleMs: t0 + i * m.pasoMin * 60_000, tempC, rh, windKmh: m.windKmh[i] ?? null, wind10Kmh, windDirFrom: m.windDirFrom[i] ?? null, crit: evaluar(tempC, rh, wind10Kmh) };
}

export interface NodeSample {
  id: string;
  sampleMs: number;
  tempC: number | null;
  rh: number | null;
  windKmh: number | null;
  windDirFrom: number | null;
  gustKmh: number | null;
}

/** Muestra horaria vigente de un nodo ERA5 / ERA5-Land por id; `null` si no existe o está fuera de la serie. */
export function nodeAt(nodes: readonly NarrNode[], id: string, tMs: number, startMs: number): NodeSample | null {
  const nd = nodes.find((x) => x.id === id);
  if (!nd) return null;
  const i = Math.floor((tMs - startMs) / HOUR);
  if (i < 0 || i >= nd.tempC.length) return null;
  return {
    id,
    sampleMs: startMs + i * HOUR,
    tempC: nd.tempC[i] ?? null,
    rh: nd.rh[i] ?? null,
    windKmh: nd.windKmh?.[i] ?? null,
    windDirFrom: nd.windDirFrom?.[i] ?? null,
    gustKmh: nd.gustKmh?.[i] ?? null,
  };
}

export const narrStart = (n: NarrData): number => Date.parse(`${n.meteo.dmc15.inicio.slice(0, 16)}:00Z`);

// --------------------------------------------------------------- Eventos

export const timedEvents = (n: NarrData): NarrEvent[] => n.eventos.filter((e) => e.t !== null);
export const evMs = (e: NarrEvent): number => parseT(e.t!);

/** Evento con hora inmediatamente anterior (estricto) a tMs, o `null`. */
export function prevEvent(n: NarrData, tMs: number, eps = 1000): NarrEvent | null {
  const list = timedEvents(n).filter((e) => evMs(e) < tMs - eps);
  return list.length ? list[list.length - 1]! : null;
}
/** Evento con hora inmediatamente posterior (estricto) a tMs, o `null`. */
export function nextEvent(n: NarrData, tMs: number, eps = 1000): NarrEvent | null {
  return timedEvents(n).find((e) => evMs(e) > tMs + eps) ?? null;
}
/** Eventos cuya hora cae a ±`tolMin` minutos de tMs. */
export function eventsNear(n: NarrData, tMs: number, tolMin = 15): NarrEvent[] {
  return timedEvents(n).filter((e) => Math.abs(evMs(e) - tMs) <= tolMin * 60_000);
}

/**
 * Opacidad de una anotación sobre el mapa: aparece al alcanzar el acontecimiento (rampa de 20 min),
 * se mantiene `holdH` horas y se desvanece en la última hora. Es presentación; no cambia datos.
 */
export function annotationAlpha(ev: NarrEvent, tMs: number, holdH = 5): number {
  if (ev.t === null) return 0;
  const dtH = (tMs - evMs(ev)) / HOUR;
  if (dtH < 0) return 0;
  const rampIn = Math.min(1, dtH / (1 / 3));
  const out = holdH - dtH < 1 ? Math.max(0, holdH - dtH) : 1;
  return Math.max(0, Math.min(rampIn, out));
}

// ------------------------------------------------------------- Sector activo

export interface SectorActivo {
  id: string;
  n: number;
  ref: string | null;
}
/** Celda (VP o EXT) con más detecciones en las últimas `hours` horas, con el lugar OSM más cercano solo como referencia. */
export function sectorActivo(d: MonitorData, ext: ExtensionIndex, places: readonly { name: string; lon: number; lat: number }[], tMs: number, hours = 6): SectorActivo | null {
  const m = new Map<string, { n: number; lon: number; lat: number }>();
  d.firms.forEach((h, i) => {
    const ms = parseT(h.t);
    if (ms > tMs || tMs - ms > hours * HOUR) return;
    const id = h.cell ?? ext.hitExt[i];
    if (!id) return;
    const e = m.get(id) ?? { n: 0, lon: h.lon, lat: h.lat };
    e.n++;
    m.set(id, e);
  });
  let best: [string, { n: number; lon: number; lat: number }] | null = null;
  for (const e of m) if (!best || e[1].n > best[1].n) best = e;
  if (!best) return null;
  const np = nearestPlace(places, best[1].lon, best[1].lat);
  return { id: best[0], n: best[1].n, ref: np ? `${np.name} (a ${np.km.toFixed(1)} km)` : null };
}

// ----------------------------------------------------------- Vista previa

export interface Preview {
  tMs: number;
  fase: "previo" | "evento";
  sector: SectorActivo | null;
  eventos: NarrEvent[];
  dmc: DmcSample | null;
  firmsTotal: number;
  firmsUltimas6h: number;
}

/** Todo lo que muestra la vista previa de la línea temporal en tMs (solo datos disponibles; el resto es `null`). */
export function previewAt(d: MonitorData, n: NarrData, ext: ExtensionIndex, places: readonly { name: string; lon: number; lat: number }[], tMs: number): Preview {
  const t0 = d.eventos.find((e) => e.id === "t0-banda");
  let total = 0;
  let h6 = 0;
  for (const h of d.firms) {
    const ms = parseT(h.t);
    if (ms > tMs) break;
    total++;
    if (tMs - ms <= 6 * HOUR) h6++;
  }
  return {
    tMs,
    fase: t0 && tMs >= parseT(t0.desde) ? "evento" : "previo",
    sector: sectorActivo(d, ext, places, tMs),
    eventos: eventsNear(n, tMs, 15),
    dmc: dmcAt(n, tMs),
    firmsTotal: total,
    firmsUltimas6h: h6,
  };
}

export const ETAPAS: { id: Etapa; label: string }[] = [
  { id: "previo", label: "Condiciones previas" },
  { id: "inicio", label: "Inicio documentado" },
  { id: "evolucion", label: "Evolución" },
  { id: "impacto", label: "Impacto" },
  { id: "respuesta", label: "Respuesta" },
];

export function fmtDur(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Histograma horario normalizado: reutilizado por la línea temporal. */
export { hourlyHistogram };
