/**
 * Semáforo meteorológico histórico por celda (V3-01 · Frente C). Lógica pura, sin DOM.
 *
 * Definición única fijada por dirección:
 *  - Una sola fuente por celda e instante para los tres criterios: T ≥ 30 °C, HR ≤ 30 %, viento ≥ 30 km/h.
 *  - Viento: promedio de 10 min cuando existe (DMC); ERA5 solo trae el valor horario instantáneo del reanálisis.
 *  - Las ráfagas nunca entran en el estado: solo se informan como sensibilidad aparte.
 *  - ERA5 y ERA5-Land solo dentro del casco de sus nodos (contrato V3-01 de Reserve A): fuera no se extiende ningún valor.
 *  - Falta cualquiera de las tres variables → gris. No se interpola ni se inventan muestras intermedias.
 *
 * Representa condiciones meteorológicas, no probabilidad de incendio.
 */
import { HOUR } from "./model.ts";
import type { NarrCell, NarrData } from "./narrative.ts";

export const UMBRAL = { tempC: 30, rh: 30, windKmh: 30 } as const;

export type Fuente = "era5" | "dmc" | "era5land";
export type Estado = "gris" | "verde" | "amarillo" | "naranja" | "rojo";

export const FUENTES: { id: Fuente; label: string; viento: string; pasoH: number }[] = [
  { id: "era5", label: "ERA5 · nodo más cercano (reanálisis, 1 h)", viento: "valor horario instantáneo a 10 m (no es promedio de 10 min)", pasoH: 1 },
  { id: "dmc", label: "DMC 330007 · estación (observado, 15 min)", viento: "promedio de 10 min", pasoH: 0.25 },
  { id: "era5land", label: "ERA5-Land · nodo más cercano (sin viento)", viento: "no disponible en el archivo", pasoH: 1 },
];

export const ESTADO_TXT: Record<Estado, string> = {
  gris: "insuficiente",
  verde: "0 de 3",
  amarillo: "1 de 3",
  naranja: "2 de 3",
  rojo: "3 de 3",
};
export const ESTADO_COLOR: Record<Estado, string> = {
  gris: "#6E747C",
  verde: "#3F8F5F",
  amarillo: "#E9D24A",
  naranja: "#E8702A",
  rojo: "#D6372F",
};

export interface Evaluacion {
  t: boolean | null;
  rh: boolean | null;
  v: boolean | null;
  /** Criterios cumplidos entre los evaluables. */
  n: number;
  estado: Estado;
}

export function evaluar(tempC: number | null, rh: number | null, windKmh: number | null): Evaluacion {
  const t = tempC === null ? null : tempC >= UMBRAL.tempC;
  const h = rh === null ? null : rh <= UMBRAL.rh;
  const v = windKmh === null ? null : windKmh >= UMBRAL.windKmh;
  const n = [t, h, v].filter((x) => x === true).length;
  const estado: Estado = t === null || h === null || v === null ? "gris" : n === 3 ? "rojo" : n === 2 ? "naranja" : n === 1 ? "amarillo" : "verde";
  return { t, rh: h, v, n, estado };
}

export interface Muestra extends Evaluacion {
  ms: number;
  tempC: number | null;
  rhPct: number | null;
  windKmh: number | null;
  /** Solo informativa (ERA5): no participa en el estado. */
  gustKmh: number | null;
}

/** Casco convexo de los 4 nodos ERA5 (un rectángulo): fuera de él no hay cobertura. */
export function dentroERA5(narr: NarrData, lat: number, lon: number): boolean {
  const lats = narr.meteo.era5.map((n) => n.lat);
  const lons = narr.meteo.era5.map((n) => n.lon);
  return lat >= Math.min(...lats) && lat <= Math.max(...lats) && lon >= Math.min(...lons) && lon <= Math.max(...lons);
}

type Pt = { lon: number; lat: number };
const giro = (o: Pt, a: Pt, b: Pt) => (a.lon - o.lon) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lon - o.lon);
const cascos = new WeakMap<NarrData, Pt[]>();

/** Casco convexo de los nodos ERA5-Land (cadena monótona): fuera de él tampoco se muestran T ni HR. */
export function dentroERA5Land(narr: NarrData, lat: number, lon: number): boolean {
  let h = cascos.get(narr);
  if (!h) {
    // Un nodo sin ningún valor (mar) no aporta cobertura.
    const p = narr.meteo.era5land.filter((n) => n.tempC.some((v) => v !== null)).sort((a, b) => a.lon - b.lon || a.lat - b.lat);
    const mitad = (list: Pt[]) => {
      const out: Pt[] = [];
      for (const q of list) {
        while (out.length > 1 && giro(out[out.length - 2]!, out[out.length - 1]!, q) <= 0) out.pop();
        out.push(q);
      }
      out.pop();
      return out;
    };
    h = [...mitad(p), ...mitad([...p].reverse())];
    cascos.set(narr, h);
  }
  return h.every((a, i) => giro(a, h![(i + 1) % h!.length]!, { lon, lat }) >= -1e-6);
}

export interface Serie {
  /** La celda queda fuera de la cobertura de la fuente: todas las muestras son grises y sin valores. */
  sinCobertura?: boolean;
  fuente: Fuente;
  nodo: string;
  km: number | null;
  pasoMs: number;
  muestras: Muestra[];
}

const muestra = (ms: number, tempC: number | null, rhPct: number | null, windKmh: number | null, gustKmh: number | null = null): Muestra => ({ ms, tempC, rhPct, windKmh, gustKmh, ...evaluar(tempC, rhPct, windKmh) });

const cache = new WeakMap<NarrData, Map<string, Serie>>();

/** Serie completa de estados de una celda para una fuente; `null` si la celda no tiene nodo de esa fuente. */
export function serieCelda(narr: NarrData, cell: NarrCell, fuente: Fuente): Serie | null {
  const ref = cell.nodos[fuente];
  if (!ref) return null;
  const key = fuente === "dmc" ? "dmc" : `${fuente}:${ref.nodo}`;
  let m = cache.get(narr);
  if (!m) cache.set(narr, (m = new Map()));
  let base = m.get(key);
  if (!base) {
    if (fuente === "dmc") {
      const d = narr.meteo.dmc15;
      const t0 = Date.parse(`${d.inicio.slice(0, 16)}:00Z`);
      const pasoMs = d.pasoMin * 60_000;
      base = { fuente, nodo: "DMC 330007", km: null, pasoMs, muestras: d.tempC.map((_, i) => muestra(t0 + i * pasoMs, d.tempC[i] ?? null, d.rh[i] ?? null, d.wind10Kmh[i] ?? null)) };
    } else {
      const nd = narr.meteo[fuente].find((x) => x.id === ref.nodo);
      if (!nd) return null;
      const n0 = Date.parse(`${narr.meteo.inicio[fuente].slice(0, 16)}:00Z`);
      base = { fuente, nodo: nd.id, km: null, pasoMs: HOUR, muestras: nd.tempC.map((_, i) => muestra(n0 + i * HOUR, nd.tempC[i] ?? null, nd.rh[i] ?? null, nd.windKmh?.[i] ?? null, nd.gustKmh?.[i] ?? null)) };
    }
    m.set(key, base);
  }
  const fuera = (fuente === "era5" && !dentroERA5(narr, cell.lat, cell.lon)) || (fuente === "era5land" && !dentroERA5Land(narr, cell.lat, cell.lon));
  if (fuera) return { ...base, km: ref.km, sinCobertura: true, muestras: base.muestras.map((x) => muestra(x.ms, null, null, null)) };
  return { ...base, km: ref.km };
}

/** Índice de la muestra vigente (la última con instante ≤ tMs); −1 fuera de la serie. */
export function indiceEn(s: Serie, tMs: number): number {
  const first = s.muestras[0];
  if (!first) return -1;
  const i = Math.floor((tMs - first.ms) / s.pasoMs);
  return i < 0 || i >= s.muestras.length ? -1 : i;
}

export interface Persistencia {
  /** Horas que el estado vigente se mantiene sin cambios, contando la muestra vigente. */
  mismoEstadoH: number;
  /** Horas consecutivas, hasta la muestra vigente, con 3/3, ≥2/3 y ≥1/3 (una muestra gris corta la racha). */
  h3: number;
  h2: number;
  h1: number;
}

export function persistencia(s: Serie, i: number): Persistencia {
  const pasoH = s.pasoMs / HOUR;
  const racha = (ok: (m: Muestra) => boolean) => {
    let k = 0;
    while (i - k >= 0 && ok(s.muestras[i - k]!)) k++;
    return k * pasoH;
  };
  const e = s.muestras[i]?.estado;
  if (e === undefined) return { mismoEstadoH: 0, h3: 0, h2: 0, h1: 0 };
  const cumple = (min: number) => (m: Muestra) => m.estado !== "gris" && m.n >= min;
  return { mismoEstadoH: racha((m) => m.estado === e), h3: racha(cumple(3)), h2: racha(cumple(2)), h1: racha(cumple(1)) };
}

export interface Resumen {
  total: number;
  evaluables: number;
  horas: Record<Estado, number>;
  /** Máximo de criterios simultáneos en toda la serie (solo muestras evaluables); null si ninguna lo es. */
  maxN: number | null;
  maxRachaH: { h2: number; h3: number };
  primeraMaxMs: number | null;
  /** Sensibilidad, nunca el semáforo: horas que cumplirían los tres si la ráfaga sustituyera al viento sostenido. */
  sensibilidadRafagaH: number | null;
}

export function resumen(s: Serie): Resumen {
  const pasoH = s.pasoMs / HOUR;
  const horas: Record<Estado, number> = { gris: 0, verde: 0, amarillo: 0, naranja: 0, rojo: 0 };
  let maxN: number | null = null;
  let primeraMaxMs: number | null = null;
  let r2 = 0;
  let r3 = 0;
  const maxR = { h2: 0, h3: 0 };
  let conRafaga = 0;
  let sens = 0;
  for (const m of s.muestras) {
    horas[m.estado] += pasoH;
    if (m.estado !== "gris" && (maxN === null || m.n > maxN)) {
      maxN = m.n;
      primeraMaxMs = m.ms;
    }
    r2 = m.estado !== "gris" && m.n >= 2 ? r2 + pasoH : 0;
    r3 = m.estado === "rojo" ? r3 + pasoH : 0;
    maxR.h2 = Math.max(maxR.h2, r2);
    maxR.h3 = Math.max(maxR.h3, r3);
    if (m.gustKmh !== null && m.t !== null && m.rh !== null) {
      conRafaga++;
      if (m.t && m.rh && m.gustKmh >= UMBRAL.windKmh) sens += pasoH;
    }
  }
  return { total: s.muestras.length, evaluables: s.muestras.filter((m) => m.estado !== "gris").length, horas, maxN, maxRachaH: maxR, primeraMaxMs, sensibilidadRafagaH: conRafaga ? sens : null };
}

/** Estado de todas las celdas en un instante con una sola fuente: lo que colorea el mapa. */
export function estadosEn(narr: NarrData, fuente: Fuente, tMs: number): Map<string, { estado: Estado; n: number }> {
  const out = new Map<string, { estado: Estado; n: number }>();
  for (const c of narr.celdas) {
    const s = serieCelda(narr, c, fuente);
    const i = s ? indiceEn(s, tMs) : -1;
    const m = s && i >= 0 ? s.muestras[i]! : null;
    out.set(c.id, m ? { estado: m.estado, n: m.n } : { estado: "gris", n: 0 });
  }
  return out;
}

/** Celda de la malla que contiene un punto (matriz o extensión), por centro y medio paso. */
export function celdaDe(narr: NarrData, lon: number, lat: number, stepLon = 0.0411, stepLat = 0.035): NarrCell | null {
  return narr.celdas.find((c) => Math.abs(c.lon - lon) <= stepLon / 2 && Math.abs(c.lat - lat) <= stepLat / 2) ?? null;
}
