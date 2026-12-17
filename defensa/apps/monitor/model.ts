/**
 * Lógica pura del tercer monitor (sin DOM ni React).
 *
 * Todo lo que se muestra sale de data/monitor/feb2024.json (datos históricos
 * con procedencia). No hay probabilidades, no hay modelos y no se rellenan
 * faltantes: un dato ausente es `null` y la interfaz lo dice.
 */
import { buildRiskCells } from "../../shared/geo/geo-core.ts";
import type { BBox, GridConstants, RiskCell } from "../../shared/geo/geo-core.ts";

export type ClaseDato = "observado" | "reprocesado" | "base";

export interface MonitorSource {
  id: string;
  nombre: string;
  clase: ClaseDato;
  archivos: { archivo: string; sha256: string }[];
  nota: string;
}

export interface Hit {
  t: string;
  lat: number;
  lon: number;
  frp: number | null;
  conf: string;
  sat: string;
  dn: string;
  cell: string | null;
}

export interface EraNode {
  id: string;
  lat: number;
  lon: number;
  windKmh: (number | null)[];
  windDirFrom: (number | null)[];
  gustKmh: (number | null)[];
}

export interface MonitorEvent {
  id: string;
  tipo: "reportado" | "verificado";
  desde: string;
  hasta: string;
  etiqueta: string;
  fuente: string;
}

export interface MonitorData {
  meta: {
    id: string;
    titulo: string;
    ventana: { inicio: string; fin: string; pasoHoras: number; pasos: number };
    zonaHoraria: { local: string; offsetHoras: number; nota: string };
    fuentes: MonitorSource[];
    convenciones: {
      rafagas: { fuente: string; dmc: string; era5Land: string; procedenciaEra5: { archivo: string; sha256: string }[] };
      recuadroNodosERA5: { oeste: number; este: number; sur: number; norte: number };
      viento: string;
      verificacionDireccion: { nodoERA5: string; muestras: number; difMediaGrados: number | null; difMediaInvertidaGrados: number | null; estado: string };
    };
    cobertura: {
      dmcFaltantes: { tempC: number; rh: number; windKmh: number; windDirFrom: number; de: number };
      firms: {
        enVentana: number; dentroDelEncuadre: number; fueraDelEncuadre: number; dentroDeLaGrilla: number;
        alSurDeLaGrilla: number; fueraDeLaGrillaDentroDelEncuadre: number; confianzaBaja: number;
        fueraDelEncuadrePorLado: Record<string, number>; fueraDelEncuadreADenosDe02Grados: number; fueraDelEncuadreCajaSantiagoAprox: number; nota: string;
      };
    };
  };
  grid: { constants: GridConstants; frame: readonly [number, number, number, number] };
  estacion: {
    codigo: string;
    nombre: string;
    lat: number;
    lon: number;
    alturaM: number;
    serie: { tempC: (number | null)[]; rh: (number | null)[]; windKmh: (number | null)[]; windDirFrom: (number | null)[] };
  };
  era5: { nodos: EraNode[] };
  firms: Hit[];
  eventos: MonitorEvent[];
}

export const HOUR = 3_600_000;

export const parseT = (s: string): number => Date.parse(s.length === 17 ? `${s.slice(0, 16)}:00Z` : s);

export interface Timebase {
  startMs: number;
  endMs: number;
  steps: number;
}

export function timebase(d: MonitorData): Timebase {
  const startMs = parseT(d.meta.ventana.inicio);
  const endMs = parseT(d.meta.ventana.fin);
  return { startMs, endMs, steps: d.meta.ventana.pasos };
}

/** Paso horario vigente (los datos son horarios; se mantiene el último, sin interpolar). */
export function stepAt(tb: Timebase, tMs: number): number {
  const s = Math.floor((tMs - tb.startMs) / HOUR);
  return Math.max(0, Math.min(tb.steps - 1, s));
}

const pad = (n: number) => String(n).padStart(2, "0");
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function fmtUTC(tMs: number): string {
  const d = new Date(tMs);
  return `${pad(d.getUTCDate())} ${MES[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/** Hora de Chile (principal en pantalla). Febrero de 2024: UTC−3, constante en toda la ventana. */
export function fmtChile(tMs: number, offsetHours = -3): string {
  const d = new Date(tMs + offsetHours * HOUR);
  return `${pad(d.getUTCDate())} ${MES[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} Chile`;
}

export function fmtLocal(tMs: number, offsetHours: number): string {
  const d = new Date(tMs + offsetHours * HOUR);
  return `${pad(d.getUTCDate())} ${MES[d.getUTCMonth()]} · ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} hora local (UTC${offsetHours >= 0 ? "+" : "−"}${Math.abs(offsetHours)})`;
}

/** Componentes del viento hacia donde SOPLA (este, norte), en km/h, desde dirección FROM. */
export function windUV(speedKmh: number, dirFromDeg: number): { u: number; v: number } {
  const r = (dirFromDeg * Math.PI) / 180;
  return { u: -speedKmh * Math.sin(r), v: -speedKmh * Math.cos(r) };
}

export function uvToFromDir(u: number, v: number): number {
  return ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;
}

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
export const compass = (deg: number): string => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]!;

export interface WindSample {
  speedKmh: number;
  dirFrom: number;
  gustKmh: number | null;
  /** «interpolado» dentro del recuadro de los nodos ERA5; «extendido» fuera (se copia el borde, no se mide ni se interpola). */
  zona: "interpolado" | "extendido";
}

/** ¿(lon, lat) cae dentro del recuadro de los nodos ERA5? */
export function inNodesBox(nodes: readonly EraNode[], lon: number, lat: number): boolean {
  const lons = nodes.map((n) => n.lon);
  const lats = nodes.map((n) => n.lat);
  return lon >= Math.min(...lons) && lon <= Math.max(...lons) && lat >= Math.min(...lats) && lat <= Math.max(...lats);
}

/** Nodo ERA5 más cercano (grados) a (lon, lat). */
export function nearestNode(nodes: readonly EraNode[], lon: number, lat: number): EraNode {
  return nodes.reduce((a, b) => (Math.hypot(a.lon - lon, a.lat - lat) <= Math.hypot(b.lon - lon, b.lat - lat) ? a : b));
}

/**
 * Viento ERA5 en (lon, lat) en el paso dado: interpolación bilineal de las
 * componentes u/v entre los nodos de la rejilla de 0,25°; fuera de la rejilla
 * se mantiene el valor del borde. Es un campo de VISUALIZACIÓN, no una medición.
 */
export function windAt(nodes: readonly EraNode[], step: number, lon: number, lat: number): WindSample | null {
  const lons = [...new Set(nodes.map((n) => n.lon))].sort((a, b) => a - b);
  const lats = [...new Set(nodes.map((n) => n.lat))].sort((a, b) => a - b);
  if (lons.length < 2 || lats.length < 2) return null;
  const clampIdx = (arr: number[], x: number): [number, number, number] => {
    if (x <= arr[0]!) return [0, 0, 0];
    if (x >= arr[arr.length - 1]!) return [arr.length - 1, arr.length - 1, 0];
    let i = 0;
    while (arr[i + 1]! < x) i++;
    return [i, i + 1, (x - arr[i]!) / (arr[i + 1]! - arr[i]!)];
  };
  const [x0, x1, fx] = clampIdx(lons, lon);
  const [y0, y1, fy] = clampIdx(lats, lat);
  const get = (xi: number, yi: number) => nodes.find((n) => n.lon === lons[xi] && n.lat === lats[yi]);
  const corners = [
    { n: get(x0, y0), w: (1 - fx) * (1 - fy) },
    { n: get(x1, y0), w: fx * (1 - fy) },
    { n: get(x0, y1), w: (1 - fx) * fy },
    { n: get(x1, y1), w: fx * fy },
  ];
  let u = 0;
  let v = 0;
  let g = 0;
  let wsum = 0;
  let gw = 0;
  for (const { n, w } of corners) {
    if (!n || w === 0) continue;
    const s = n.windKmh[step];
    const d = n.windDirFrom[step];
    if (s === null || s === undefined || d === null || d === undefined) continue;
    const c = windUV(s, d);
    u += c.u * w;
    v += c.v * w;
    wsum += w;
    const gu = n.gustKmh[step];
    if (gu !== null && gu !== undefined) {
      g += gu * w;
      gw += w;
    }
  }
  if (wsum === 0) return null;
  u /= wsum;
  v /= wsum;
  return { speedKmh: Math.hypot(u, v), dirFrom: uvToFromDir(u, v), gustKmh: gw > 0 ? g / gw : null, zona: inNodesBox(nodes, lon, lat) ? "interpolado" : "extendido" };
}

export interface Criteria303030 {
  t: boolean | null;
  rh: boolean | null;
  v: boolean | null;
  n: number;
}

/**
 * Indicador 30-30-30 (convención inclusiva didáctica de SAPI: T ≥ 30 °C,
 * HR ≤ 30 %, viento ≥ 30 km/h). Es una regla práctica de condiciones
 * meteorológicas, no una probabilidad ni una predicción.
 */
export function criteria303030(tempC: number | null, rh: number | null, windKmh: number | null): Criteria303030 {
  const t = tempC === null ? null : tempC >= 30;
  const h = rh === null ? null : rh <= 30;
  const v = windKmh === null ? null : windKmh >= 30;
  return { t, rh: h, v, n: [t, h, v].filter((x) => x === true).length };
}

export type Fase = "previo" | "evento";

/** Antes o desde el inicio reportado (comienzo de la banda T0). */
export function faseAt(d: MonitorData, tMs: number): Fase {
  const t0 = d.eventos.find((e) => e.id === "t0-banda");
  return t0 && tMs >= parseT(t0.desde) ? "evento" : "previo";
}

export interface ShownHit extends Hit {
  ms: number;
  ageH: number;
  /** Índice de la detección en `firms`. */
  i: number;
}

/** Detecciones con t ≤ tMs, con su edad en horas (acumulativas; las viejas se atenúan en la vista). */
export function hitsUpTo(hits: readonly Hit[], tMs: number): ShownHit[] {
  const out: ShownHit[] = [];
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i]!;
    const ms = parseT(h.t);
    if (ms > tMs) break;
    out.push({ ...h, ms, ageH: (tMs - ms) / HOUR, i });
  }
  return out;
}

/** Conteo por celda de detecciones en las últimas `hours` horas hasta tMs. */
export function cellCounts(hits: readonly Hit[], tMs: number, hours: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const h of hits) {
    const ms = parseT(h.t);
    if (ms > tMs) break;
    if (tMs - ms <= hours * HOUR && h.cell) m.set(h.cell, (m.get(h.cell) ?? 0) + 1);
  }
  return m;
}

/** Banda de prioridad visual (ámbar/naranja/rojo) por número de detecciones en la ventana. */
export function countBand(n: number): 0 | 1 | 2 | 3 {
  if (n <= 0) return 0;
  if (n <= 2) return 1;
  if (n <= 9) return 2;
  return 3;
}

export function frpBand(frp: number | null): 1 | 2 | 3 {
  if (frp === null || frp < 5) return 1;
  return frp < 20 ? 2 : 3;
}

export function riskCells(d: MonitorData): RiskCell[] {
  return buildRiskCells(d.grid.constants);
}

// ------------------------------------------------- Extensión descriptiva
//
// La matriz académica de 50 celdas (VP-001..VP-050) está congelada y no se toca.
// La «extensión descriptiva» prolonga la MISMA malla (mismo origen y paso) fuera de
// la matriz, solo para contar detecciones observadas allí. Sus celdas (EXT r c) no
// pertenecen a la matriz académica, no tienen identificador VP y no agrupan focos
// por incendio: son casillas espaciales.

export interface ExtCell {
  id: string;
  row: number;
  col: number;
  bbox: BBox;
  centroid: [number, number];
}

export const extId = (row: number, col: number): string => `EXT r${row} c${col}`;

export function extCellAt(c: GridConstants, lat: number, lon: number): ExtCell {
  const row = Math.floor((lat - c.BASE_LAT) / c.STEP_LAT);
  const col = Math.floor((lon - c.BASE_LON) / c.STEP_LON);
  const w = c.BASE_LON + col * c.STEP_LON;
  const s = c.BASE_LAT + row * c.STEP_LAT;
  return { id: extId(row, col), row, col, bbox: [w, s, w + c.STEP_LON, s + c.STEP_LAT], centroid: [w + c.STEP_LON / 2, s + c.STEP_LAT / 2] };
}

export interface ExtensionIndex {
  /** Celdas EXT con al menos una detección en toda la ventana, ordenadas por total descendente. */
  cells: ExtCell[];
  /** id EXT por detección (mismo orden que `firms`); null si la detección cae en la matriz académica. */
  hitExt: (string | null)[];
}

export function extensionIndex(d: MonitorData): ExtensionIndex {
  const byId = new Map<string, { c: ExtCell; n: number }>();
  const hitExt = d.firms.map((h) => {
    if (h.cell) return null;
    const c = extCellAt(d.grid.constants, h.lat, h.lon);
    const e = byId.get(c.id) ?? { c, n: 0 };
    e.n++;
    byId.set(c.id, e);
    return c.id;
  });
  return { cells: [...byId.values()].sort((a, b) => b.n - a.n).map((e) => e.c), hitExt };
}

/** Conteo por celda EXT en las últimas `hours` horas hasta tMs. */
export function extCounts(d: MonitorData, idx: ExtensionIndex, tMs: number, hours: number): Map<string, number> {
  const m = new Map<string, number>();
  d.firms.forEach((h, i) => {
    const id = idx.hitExt[i];
    if (!id) return;
    const ms = parseT(h.t);
    if (ms <= tMs && tMs - ms <= hours * HOUR) m.set(id, (m.get(id) ?? 0) + 1);
  });
  return m;
}

/** Lugar OSM más cercano (solo como referencia de orientación; no atribuye el foco a ese lugar). */
export function nearestPlace(places: readonly { name: string; lon: number; lat: number }[], lon: number, lat: number): { name: string; km: number } | null {
  let best: { name: string; km: number } | null = null;
  for (const p of places) {
    const km = Math.hypot((p.lon - lon) * 93.3, (p.lat - lat) * 111.13);
    if (!best || km < best.km) best = { name: p.name, km };
  }
  return best;
}

/** Caja [oeste, sur, este, norte] de las detecciones al sur de la matriz, con margen en grados. */
export function southSectorBox(d: MonitorData, pad = 0.02): BBox | null {
  const s = d.firms.filter((h) => h.lat < d.grid.constants.BASE_LAT);
  if (s.length === 0) return null;
  return [Math.min(...s.map((h) => h.lon)) - pad, Math.min(...s.map((h) => h.lat)) - pad, Math.max(...s.map((h) => h.lon)) + pad, d.grid.constants.BASE_LAT + pad];
}

export interface HourBin {
  step: number;
  n: number;
}

/** Histograma horario de detecciones dentro del encuadre (para la línea temporal). */
export function hourlyHistogram(d: MonitorData): HourBin[] {
  const tb = timebase(d);
  const bins: HourBin[] = Array.from({ length: tb.steps }, (_, step) => ({ step, n: 0 }));
  for (const h of d.firms) {
    const s = Math.floor((parseT(h.t) - tb.startMs) / HOUR);
    if (s >= 0 && s < tb.steps) bins[s]!.n++;
  }
  return bins;
}

/** 0 = narración de 5 minutos (ritmo por tramos, ver ritmo.ts); el resto son horas históricas por segundo. */
export const NARRACION = 0;
export const SPEEDS = [NARRACION, 0.1, 0.25, 0.5, 1, 2, 4, 8, 16] as const;
export type Speed = (typeof SPEEDS)[number];
/** Horas históricas por segundo real con velocidad 1×. */
export const HOURS_PER_SECOND_AT_1X = 1;

/** Puntos de salto rápido de la línea temporal. */
export function presets(d: MonitorData): { id: string; label: string; tMs: number }[] {
  const tb = timebase(d);
  const t0 = d.eventos.find((e) => e.id === "t0-banda");
  const firstGrid = d.firms.find((h) => h.cell);
  const bins = hourlyHistogram(d);
  const peak = bins.reduce((a, b) => (b.n > a.n ? b : a), bins[0]!);
  const list = [{ id: "inicio", label: "Inicio de la ventana", tMs: tb.startMs }];
  if (t0) list.push({ id: "previo", label: "Víspera (24 h antes)", tMs: parseT(t0.desde) - 24 * HOUR });
  if (t0) list.push({ id: "t0", label: "Inicio reportado", tMs: parseT(t0.desde) });
  if (firstGrid) list.push({ id: "primera", label: "Primer paso S-NPP (simultáneas)", tMs: parseT(firstGrid.t) });
  list.push({ id: "pico", label: "Hora con más detecciones", tMs: tb.startMs + peak.step * HOUR });
  const se = d.estacion.serie;
  let bestN = -1;
  let bestStep = 0;
  for (let i = 0; i < tb.steps; i++) {
    const n = criteria303030(se.tempC[i] ?? null, se.rh[i] ?? null, se.windKmh[i] ?? null).n;
    if (n > bestN) {
      bestN = n;
      bestStep = i;
    }
  }
  if (bestN > 0) list.push({ id: "c303030", label: "Mayor cumplimiento 30-30-30 (estación)", tMs: tb.startMs + bestStep * HOUR });
  list.push({ id: "fin", label: "Fin de la ventana", tMs: tb.endMs });
  return list;
}

// ------------------------------------------------------------ Proyección

export interface View {
  lon: number;
  lat: number;
  /** Píxeles por grado de longitud. */
  ppd: number;
}

const COSLAT = Math.cos((-33.05 * Math.PI) / 180);
export const mercY = (lat: number): number => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * (180 / Math.PI);

/** lon/lat → píxeles (Mercator local; el eje y se escala igual que x para conservar la forma). */
export function project(v: View, w: number, h: number, lon: number, lat: number): [number, number] {
  return [w / 2 + (lon - v.lon) * v.ppd, h / 2 - (mercY(lat) - mercY(v.lat)) * v.ppd];
}

export function unproject(v: View, w: number, h: number, x: number, y: number): [number, number] {
  const lon = v.lon + (x - w / 2) / v.ppd;
  const my = mercY(v.lat) - (y - h / 2) / v.ppd;
  const lat = (2 * Math.atan(Math.exp((my * Math.PI) / 180)) - Math.PI / 2) * (180 / Math.PI);
  return [lon, lat];
}

/** Vista que encuadra `bbox` [oeste, sur, este, norte] con margen en píxeles y un recorte superior (`topInset`) para rótulos flotantes. */
export function fitView(bbox: readonly [number, number, number, number], w: number, h: number, pad = 24, topInset = 0, bottomInset = 0): View {
  const [west, south, east, north] = bbox;
  // En un mapa bajo (panel temporal al máximo) los márgenes se reducen en proporción: sin esto el encuadre colapsa.
  const k = Math.min(1, Math.max(0, h - 2 * pad) * 0.4 / (topInset + bottomInset || 1));
  topInset *= k;
  bottomInset *= k;
  const sx = (w - 2 * pad) / (east - west);
  const sy = (h - 2 * pad - topInset - bottomInset) / (mercY(north) - mercY(south));
  const ppd = Math.max(1, Math.min(sx, sy));
  // Con recorte superior el centro de la vista sube `topInset / 2` píxeles respecto del centro del encuadre.
  const my = (mercY(south) + mercY(north)) / 2 + (topInset - bottomInset) / 2 / ppd;
  return { lon: (west + east) / 2, lat: (2 * Math.atan(Math.exp((my * Math.PI) / 180)) - Math.PI / 2) * (180 / Math.PI), ppd };
}

export const COSLAT_REF = COSLAT;
