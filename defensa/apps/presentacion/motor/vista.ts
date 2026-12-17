/**
 * Geometría del escenario cartográfico (DEF-01-NARRATIVA §2, zoom semántico Z0–Z4/Z∅). Pura.
 * Proyección equirectangular local (km) centrada en la grilla: suficiente para un esquema sin
 * mapa base; las coordenadas de origen son lon/lat EPSG:4326 del snapshot sapi-risk-cells.
 */
import type { Capa, Variante, Zoom } from "./tipos.ts";

export const ANCHO = 1600;
export const ALTO = 900;

const LAT_REF = -33.05;
const KM_LON = 111.32 * Math.cos((LAT_REF * Math.PI) / 180);
const KM_LAT = 110.95;
const LON_REF = -71.4;

/** lon/lat → coordenadas de mundo en km (x este, y sur). */
export function proyectar(lon: number, lat: number): [number, number] {
  return [(lon - LON_REF) * KM_LON, (LAT_REF - lat) * KM_LAT];
}

/** Caja de la grilla SAPI Risk (unión de las 50 celdas, C6) y de la malla Spread (DEF-02 §4). */
export const CAJA_RISK: [number, number, number, number] = [-71.58, -33.14, -71.169, -32.965];
export const CAJA_SPREAD: [number, number, number, number] = [-71.7, -33.3, -71.15, -32.9];

export interface Vista {
  /** Centro en lon/lat. */
  lon: number;
  lat: number;
  /** Km visibles a lo ancho del marco completo. */
  anchoKm: number;
}

const centroRisk = { lon: (CAJA_RISK[0] + CAJA_RISK[2]) / 2, lat: (CAJA_RISK[1] + CAJA_RISK[3]) / 2 };

export function vistaDe(zoom: Zoom, capa: Capa | undefined, foco: readonly [number, number] | null): Vista {
  if (capa === "spread") return { lon: -71.425, lat: -33.1, anchoKm: 105 };
  switch (zoom) {
    case "Z0":
      return { lon: -71.25, lat: -33.0, anchoKm: 230 };
    case "Z1":
      return { ...centroRisk, anchoKm: 100 };
    case "Z3":
      return foco ? { lon: foco[0], lat: foco[1], anchoKm: 15 } : { ...centroRisk, anchoKm: 66 };
    default:
      return { ...centroRisk, anchoKm: 66 };
  }
}

/** Punto focal en pantalla: centro del escenario (62 % izquierdo en la variante ficha). */
export function focal(variante: Variante, retrato: boolean, ancha = false): [number, number] {
  if (retrato) return [ANCHO / 2, ALTO / 2];
  const lateral = variante === "ficha" || variante === "demo";
  return [lateral ? ANCHO * (ancha ? 0.21 : 0.31) : ANCHO / 2, ALTO * 0.51];
}

export interface Transformacion {
  escala: number;
  tx: number;
  ty: number;
}

export function transformacion(v: Vista, f: [number, number]): Transformacion {
  const escala = ANCHO / v.anchoKm;
  const [cx, cy] = proyectar(v.lon, v.lat);
  return { escala, tx: f[0] - cx * escala, ty: f[1] - cy * escala };
}

/** ¿Se ve el mapa? En Z4 (dato) y Z∅ (sistema) el plano sustituye al mapa. */
export function mapaVisible(zoom: Zoom): boolean {
  return zoom !== "Z4" && zoom !== "ZS";
}

/** Barra de escala: km "redondos" y su largo como fracción del ancho del marco. */
export function barraEscala(anchoKm: number): { km: number; fraccion: number } {
  const objetivo = anchoKm * 0.12;
  const pasos = [1, 2, 5, 10, 20, 50];
  const km = pasos.reduce((a, b) => (Math.abs(b - objetivo) < Math.abs(a - objetivo) ? b : a), 1);
  return { km, fraccion: km / anchoKm };
}
