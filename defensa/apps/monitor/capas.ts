/**
 * Capas de la línea temporal (V3-01 · Frente F). Lógica pura: a qué capa pertenece cada acontecimiento,
 * qué ventana muestra cada zoom y qué marcadores se agrupan.
 */
import { HOUR } from "./model.ts";
import { evMs } from "./narrative.ts";
import type { NarrEvent } from "./narrative.ts";

export type Capa = "meteo" | "regla" | "inicio" | "detecciones" | "territorio" | "impacto" | "respuesta";

export const CAPAS: { id: Capa; label: string }[] = [
  { id: "meteo", label: "Meteorología" },
  { id: "regla", label: "Regla 30-30-30" },
  { id: "inicio", label: "Inicio · reportado por prensa" },
  { id: "detecciones", label: "Detecciones satelitales" },
  { id: "territorio", label: "Evolución territorial" },
  { id: "impacto", label: "Impacto documentado" },
  { id: "respuesta", label: "Respuesta institucional acreditada" },
];

/** Hitos de prensa que describen una detección satelital. */
const SATELITE = new Set(["crono-05", "crono-06", "crono-09", "crono-10"]);

export function capaDe(e: Pick<NarrEvent, "id" | "categoria" | "evidencia">): Capa {
  if (e.categoria === "meteo-303030") return "regla";
  if (e.categoria.startsWith("meteo")) return "meteo";
  if (SATELITE.has(e.id) || e.categoria === "deteccion") return "detecciones";
  if (e.categoria === "sector") return "territorio";
  if (e.categoria === "afectacion") return "impacto";
  // Los reportes de prensa sobre el arranque (declaraciones incluidas) son inicio reportado: no acreditan respuesta.
  if (e.id === "i-t0" || e.evidencia === "reportado-prensa") return "inicio";
  return "respuesta";
}

/** Zoom temporal: horas visibles (0 = ventana completa). */
export const ZOOMS = [0, 48, 24, 12, 6] as const;
export type Zoom = (typeof ZOOMS)[number];

/** Ventana visible: centrada en la hora actual y recortada a los límites de los datos. */
export function ventana(startMs: number, endMs: number, tMs: number, zoom: number): [number, number] {
  const span = zoom * HOUR;
  if (zoom <= 0 || span >= endMs - startMs) return [startMs, endMs];
  // El centro avanza en pasos de un cuarto de ventana para que la escala no se deslice en cada cuadro.
  const paso = span / 4;
  const from = Math.max(startMs, Math.min(endMs - span, startMs + Math.round((tMs - startMs - span / 2) / paso) * paso));
  return [from, from + span];
}

/**
 * Ventana que no se desliza bajo el cursor: se conserva la anterior mientras la hora siga dentro de ella y solo
 * se recoloca cuando la hora sale (al reproducir o saltar). Arrastrar dentro de la barra no mueve la escala.
 */
export function ventanaEstable(startMs: number, endMs: number, tMs: number, zoom: number, previa: [number, number] | null): [number, number] {
  const span = zoom * HOUR;
  if (zoom <= 0 || span >= endMs - startMs) return [startMs, endMs];
  if (previa && previa[1] - previa[0] === span && tMs >= previa[0] && tMs <= previa[1]) return previa;
  return ventana(startMs, endMs, tMs, zoom);
}

/** Agrupa los acontecimientos de una capa que quedarían superpuestos (separados menos que `tolMs`). */
export function agrupar(events: readonly NarrEvent[], tolMs: number): NarrEvent[][] {
  const out: NarrEvent[][] = [];
  for (const e of [...events].filter((x) => x.t !== null).sort((a, b) => evMs(a) - evMs(b))) {
    const g = out[out.length - 1];
    if (g && evMs(e) - evMs(g[0]!) <= tolMs) g.push(e);
    else out.push([e]);
  }
  return out;
}

/** Rótulo de un marcador: el número del primer acontecimiento y, si agrupa varios, cuántos son («2 ×8»). */
export function rotuloGrupo(numeros: readonly number[]): string {
  const n = [...numeros].sort((a, b) => a - b);
  return n.length === 1 ? String(n[0]) : `${n[0]} ×${n.length}`;
}

/** El dataset no registra fechas de publicación de los acontecimientos: se declara en vez de suponerla. */
export const PUBLICACION = "fecha de publicación: no registrada en el dataset";
