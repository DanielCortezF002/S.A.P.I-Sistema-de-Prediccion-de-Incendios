/**
 * Ritmo de la narración (OP12). Un solo reloj histórico: la velocidad depende de la hora que se está mostrando,
 * para dedicar más tiempo al período principal. De 48 h antes del inicio reportado al resultado posterior: 300 s.
 */
import { HOUR } from "./model.ts";

/** Inicio reportado (banda de prensa: 11:56 hora de Chile del 2-feb). */
export const INICIO_REPORTADO = Date.parse("2024-02-02T14:56:00Z");
/** Comienzo del contexto: 48 h antes del inicio reportado. */
export const CONTEXTO_DESDE = INICIO_REPORTADO - 48 * HOUR;
/** Fin de la narración: ya existe el perímetro final (adquirido el 5-feb 14:50 UTC). */
export const NARRACION_HASTA = Date.parse("2024-02-05T15:00:00Z");

export interface Tramo {
  desde: number;
  hasta: number;
  segundos: number;
  titulo: string;
}

export const TRAMOS: readonly Tramo[] = [
  { desde: CONTEXTO_DESDE, hasta: INICIO_REPORTADO - 6 * HOUR, segundos: 55, titulo: "Contexto: dos días antes" },
  { desde: INICIO_REPORTADO - 6 * HOUR, hasta: INICIO_REPORTADO, segundos: 35, titulo: "La mañana del 2 de febrero" },
  { desde: INICIO_REPORTADO, hasta: INICIO_REPORTADO + 12 * HOUR, segundos: 130, titulo: "Período principal" },
  { desde: INICIO_REPORTADO + 12 * HOUR, hasta: INICIO_REPORTADO + 36 * HOUR, segundos: 50, titulo: "El día siguiente" },
  { desde: INICIO_REPORTADO + 36 * HOUR, hasta: NARRACION_HASTA, segundos: 30, titulo: "Hasta el resultado documentado" },
];

export const NARRACION_SEGUNDOS = TRAMOS.reduce((a, t) => a + t.segundos, 0);

/** Tramo que contiene la hora; fuera de la narración, el primero o el último. */
export function tramoEn(tMs: number): Tramo {
  return TRAMOS.find((t) => tMs < t.hasta) ?? TRAMOS[TRAMOS.length - 1]!;
}

/** Horas históricas por segundo real. */
export const horasPorSegundo = (t: Tramo): number => (t.hasta - t.desde) / HOUR / t.segundos;

/** Avanza el reloj `dt` segundos con el ritmo narrativo, cruzando tramos sin saltos. */
export function avanzar(tMs: number, dt: number): number {
  let t = tMs;
  let resto = dt;
  for (let i = 0; i <= TRAMOS.length && resto > 1e-9; i++) {
    const tr = tramoEn(t);
    const v = horasPorSegundo(tr) * HOUR;
    const hasta = t < tr.hasta ? tr.hasta : Infinity;
    const paso = Math.min(resto, (hasta - t) / v);
    t += paso * v;
    resto -= paso;
  }
  return t;
}

/** Segundos de narración ya transcurridos al llegar a una hora (0 antes del contexto). */
export function segundosEn(tMs: number): number {
  let s = 0;
  for (const t of TRAMOS) {
    if (tMs <= t.desde) break;
    s += t.segundos * Math.min(1, (tMs - t.desde) / (t.hasta - t.desde));
  }
  return s;
}

/** «1 s = 6 min históricos»: la velocidad vigente, en palabras. */
export function velocidadExplicita(horasPorSeg: number): string {
  const min = horasPorSeg * 60;
  return min < 90 ? `1 s = ${Math.round(min)} min históricos` : `1 s = ${horasPorSeg.toLocaleString("es-CL", { maximumFractionDigits: 1 })} h históricas`;
}
