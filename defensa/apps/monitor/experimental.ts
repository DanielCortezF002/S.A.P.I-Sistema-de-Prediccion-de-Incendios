/** Matriz territorial experimental V3-01 (Reserve A). No reemplaza la matriz académica de 50 celdas. */
import raw from "../../data/monitor/experimental.json";
import type { NarrCell, NarrData } from "./narrative.ts";
import { indiceEn, serieCelda } from "./semaforo.ts";
import type { Estado, Fuente } from "./semaforo.ts";

export interface CeldaExp {
  id: string;
  lat: number;
  lon: number;
  bbox: [number, number, number, number];
  elevM: number;
  pendienteDeg: number;
  orientacionDeg: number;
  firms2021a2026: number;
  vp: string | null;
  cobertura: { era5: boolean; noaa: boolean; era5land: boolean };
  /** Distancia al nodo más cercano de cada fuente (km). */
  km: { dmc: number; era5: number; era5land: number };
  /** Nodo asignado por la especificación de cobertura de Reserve A («lat,lon»). */
  nodo: { era5: string; era5land: string };
  categoria: string;
}

export const EXPERIMENTAL = raw as unknown as { meta: { version: string; sha256sums: string }; celdas: CeldaExp[]; academica: Record<string, CeldaExp["cobertura"]> };

const mismoNodo = <T extends { lat: number; lon: number; id: string }>(nodes: readonly T[], ref: string): string => {
  const [la, lo] = ref.split(",").map(Number);
  const n = nodes.find((x) => Math.abs(x.lat - la!) < 0.02 && Math.abs(x.lon - lo!) < 0.02);
  if (!n) throw new Error(`La cobertura cita un nodo que el monitor no tiene: ${ref}`);
  return n.id;
};

const celdas = new WeakMap<NarrData, NarrCell[]>();
/** Las celdas experimentales vistas por el semáforo: mismo nodo más cercano de cada fuente. */
export function comoCeldas(narr: NarrData): NarrCell[] {
  let out = celdas.get(narr);
  if (!out) {
    out = EXPERIMENTAL.celdas.map((c) => ({
      id: c.id, lat: c.lat, lon: c.lon,
      nodos: { dmc: { nodo: "DMC 330007", km: c.km.dmc }, noaa: null, era5: { nodo: mismoNodo(narr.meteo.era5, c.nodo.era5), km: c.km.era5 }, era5land: { nodo: mismoNodo(narr.meteo.era5land, c.nodo.era5land), km: c.km.era5land } },
    }) as unknown as NarrCell);
    celdas.set(narr, out);
  }
  return out;
}

export interface Cobertura {
  celdas: number;
  /** Celdas con las tres variables (semáforo evaluable). */
  evaluables: number;
  /** Celdas con temperatura y humedad (aunque falte viento). */
  conDatos: number;
  /** Series meteorológicas distintas que alimentan las celdas evaluables: las observaciones independientes no son las celdas. */
  series: number;
}

/** Cuántas celdas de una malla se pueden evaluar con cada fuente y con cuántas series distintas. */
export function cobertura(narr: NarrData, malla: readonly NarrCell[], fuente: Fuente): Cobertura {
  let evaluables = 0;
  let conDatos = 0;
  const series = new Set<string>();
  for (const c of malla) {
    const s = serieCelda(narr, c, fuente);
    if (!s) continue;
    if (s.muestras.some((m) => m.tempC !== null && m.rhPct !== null)) conDatos++;
    if (s.muestras.some((m) => m.estado !== "gris")) {
      evaluables++;
      series.add(s.nodo);
    }
  }
  return { celdas: malla.length, evaluables, conDatos, series: series.size };
}

export function estadosExperimental(narr: NarrData, fuente: Fuente, tMs: number): Map<string, { estado: Estado; n: number }> {
  return new Map(comoCeldas(narr).map((c) => {
    const s = serieCelda(narr, c, fuente);
    const i = s ? indiceEn(s, tMs) : -1;
    const m = s && i >= 0 ? s.muestras[i]! : null;
    return [c.id, m ? { estado: m.estado, n: m.n } : { estado: "gris" as const, n: 0 }];
  }));
}
