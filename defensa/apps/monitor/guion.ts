/**
 * Recorrido guiado (OP13). Cada paso depende solo de la hora del reloj: avanzar, retroceder o saltar muestran
 * siempre el mismo paso. Los textos describen lo documentado; no explican causas ni predicen.
 */
import { HOUR } from "./model.ts";
import { dmcAt } from "./narrative.ts";
import type { NarrData } from "./narrative.ts";
import { CONTEXTO_DESDE, INICIO_REPORTADO } from "./ritmo.ts";

export type Vista = "general" | "origen";
export interface Paso {
  id: string;
  desde: number;
  vista: Vista;
  titulo: string;
  texto: string;
  /** Texto cuando la capa GOES está oculta. */
  sinGoes?: string;
}

export const PASOS_GUIA: readonly Paso[] = [
  { id: "contexto", desde: CONTEXTO_DESDE, vista: "general", titulo: "Dos días antes", texto: "Zona de estudio y estación meteorológica de Rodelillo. Las celdas se colorean solo donde se observaron detecciones; todavía no hay ninguna del evento. En la región hubo 23 detecciones previas, fuera de este mapa, que no se atribuyen a este incendio." },
  { id: "manana", desde: INICIO_REPORTADO - 6 * HOUR, vista: "general", titulo: "La mañana del 2 de febrero", texto: "La estación registra el aumento de temperatura. La regla 30-30-30 resume tres condiciones medidas en un punto; no es una probabilidad." },
  { id: "inicio", desde: INICIO_REPORTADO, vista: "origen", titulo: "Primer acontecimiento: inicio reportado", texto: "Prensa sitúa el inicio desde las 11:56 en el sector sur (Peñuelas, Las Tablas), fuera de la matriz académica de 50 celdas. La primera imagen GOES-16 con señal térmica es de las 12:10.", sinGoes: "Prensa sitúa el inicio desde las 11:56 en el sector sur (Peñuelas, Las Tablas), fuera de la matriz académica de 50 celdas." },
  { id: "general", desde: INICIO_REPORTADO + 1.5 * HOUR, vista: "general", titulo: "Vista general", texto: "GOES-16 entrega una imagen cada 10 minutos, con píxeles de unos 2 km. Una señal térmica no es un perímetro.", sinGoes: "El reloj sigue avanzando. Entre pasadas satelitales no hay puntos nuevos: una señal térmica no es un perímetro." },
  { id: "pasada", desde: Date.parse("2024-02-02T18:38:00Z"), vista: "general", titulo: "Primer paso S-NPP (15:38 Chile)", texto: "Detecciones simultáneas de una sola pasada: no muestran en qué orden ardió cada punto ni una propagación continua." },
  { id: "siguiente", desde: INICIO_REPORTADO + 12 * HOUR, vista: "general", titulo: "El día siguiente", texto: "Las pasadas satelitales posteriores agregan detecciones. El color de cada punto es la potencia radiativa observada." },
  { id: "resultado", desde: INICIO_REPORTADO + 36 * HOUR, vista: "general", titulo: "Hacia el resultado documentado", texto: "El perímetro final se mide con una imagen del 5 de febrero y solo se dibuja desde ese momento." },
];

export function pasoGuia(tMs: number): Paso {
  let p = PASOS_GUIA[0]!;
  for (const x of PASOS_GUIA) if (tMs >= x.desde) p = x;
  return p;
}

/** Minutos respecto del inicio reportado en que la estación cumplió por primera vez al menos `n` criterios ese día. */
export function primerCumplimiento(narr: NarrData, n: number): number | null {
  for (let t = Date.parse("2024-02-02T03:00:00Z"); t <= Date.parse("2024-02-03T03:00:00Z"); t += HOUR / 4) {
    const c = dmcAt(narr, t)?.crit;
    if (c && c.n >= n) return Math.round((t - INICIO_REPORTADO) / 60_000);
  }
  return null;
}

export function relativo(min: number | null): string {
  if (min === null) return "no ocurrió en el día";
  return min <= 0 ? `${-min} minutos antes del inicio reportado` : `${min} minutos después del inicio reportado`;
}
