/**
 * Cronómetro con presupuesto por sección (DEF-01-CONCEPTO §5, NARRATIVA §3.2). Puro: el reloj
 * (`ahora`, en ms) lo entrega quien llama. Nada avanza solo: solo calcula y sugiere.
 * La duración oficial no se conoce: sin `dur` no hay presupuesto en minutos, solo pesos.
 */
import type { Deck, Seccion } from "./tipos.ts";

export interface EstadoCrono {
  corriendo: boolean;
  /** Instante desde el que se acumula tiempo a `seccion` (solo si corre). */
  marca: number | null;
  /** ms acumulados por clave de sección. */
  porSeccion: Record<string, number>;
  /** Sección a la que se imputa el tiempo en curso. */
  seccion: string;
}

export function cronoNuevo(seccion = "1"): EstadoCrono {
  return { corriendo: false, marca: null, porSeccion: {}, seccion };
}

function asentar(e: EstadoCrono, ahora: number): Record<string, number> {
  if (!e.corriendo || e.marca === null) return e.porSeccion;
  const dt = Math.max(0, ahora - e.marca);
  return { ...e.porSeccion, [e.seccion]: (e.porSeccion[e.seccion] ?? 0) + dt };
}

export function cronoAlternar(e: EstadoCrono, ahora: number): EstadoCrono {
  if (e.corriendo) return { ...e, porSeccion: asentar(e, ahora), corriendo: false, marca: null };
  return { ...e, corriendo: true, marca: ahora };
}

export function cronoReiniciar(e: EstadoCrono): EstadoCrono {
  return cronoNuevo(e.seccion);
}

/** Cambio de sección: el tiempo previo queda en la sección anterior. */
export function cronoSeccion(e: EstadoCrono, seccion: string, ahora: number): EstadoCrono {
  if (seccion === e.seccion) return e;
  return { ...e, porSeccion: asentar(e, ahora), seccion, marca: e.corriendo ? ahora : null };
}

export function tiempoSeccion(e: EstadoCrono, seccion: string, ahora: number): number {
  return asentar(e, ahora)[seccion] ?? 0;
}

export function transcurrido(e: EstadoCrono, ahora: number): number {
  return Object.values(asentar(e, ahora)).reduce((a, b) => a + b, 0);
}

/** Presupuesto por sección en ms = duración × peso / 100. Sin duración → null. */
export function presupuestos(deck: Deck, durMin: number | null): Record<string, number> | null {
  if (durMin === null || !(durMin > 0)) return null;
  const out: Record<string, number> = {};
  for (const s of deck.secciones) out[s.clave] = (durMin * 60_000 * s.peso) / 100;
  return out;
}

/**
 * Desfase acumulado en ms (positivo = atrasado, negativo = adelantado):
 * Σ_{i<actual}(t_i − p_i) + max(0, t_actual − p_actual).
 * Las secciones de anexo no cuentan (peso 0, fuera del tiempo).
 */
export function desfase(deck: Deck, e: EstadoCrono, ahora: number, durMin: number | null, seccionActual: string): number | null {
  const p = presupuestos(deck, durMin);
  if (!p) return null;
  const t = asentar(e, ahora);
  const idx = deck.secciones.findIndex((s) => s.clave === seccionActual);
  if (idx < 0) {
    // En anexos: se compara todo lo ya expuesto con su presupuesto.
    return deck.secciones.reduce((acc, s) => acc + ((t[s.clave] ?? 0) > 0 ? (t[s.clave] ?? 0) - (p[s.clave] ?? 0) : 0), 0);
  }
  let d = 0;
  for (let i = 0; i < idx; i++) {
    const s = deck.secciones[i] as Seccion;
    d += (t[s.clave] ?? 0) - (p[s.clave] ?? 0);
  }
  d += Math.max(0, (t[seccionActual] ?? 0) - (p[seccionActual] ?? 0));
  return d;
}

export type Aviso = "ok" | "80" | "100";

/** Avisos al 80 % y 100 % del presupuesto de la sección. */
export function avisoSeccion(tMs: number, presupuestoMs: number | null | undefined): Aviso {
  if (!presupuestoMs || presupuestoMs <= 0) return "ok";
  const r = tMs / presupuestoMs;
  if (r >= 1) return "100";
  if (r >= 0.8) return "80";
  return "ok";
}

export interface Sugerencia {
  clave: string;
  accion: "anexo-D3" | "comprimir";
  texto: string;
  presupuestoMs: number;
}

/** Orden de recorte de la narrativa §3.2 (secciones C). Nunca E. */
export const ORDEN_COMPRIMIBLES = ["4", "6", "9", "12", "13", "14"] as const;

/**
 * Sugerencias de recorte (NARRATIVA §3.2): solo si el desfase supera `umbral` × duración.
 * Primero D3 a anexo; luego comprimir a una frase las secciones C aún no expuestas, en orden.
 * Se detiene cuando lo sugerido cubre el desfase. Nunca omite E ni rótulos obligatorios.
 */
export function sugerenciasRecorte(
  deck: Deck,
  seccionActual: string,
  desfaseMs: number | null,
  durMin: number | null,
  umbral = 0.1,
): Sugerencia[] {
  const p = presupuestos(deck, durMin);
  if (!p || desfaseMs === null || durMin === null) return [];
  if (desfaseMs <= umbral * durMin * 60_000) return [];
  const idxActual = deck.secciones.findIndex((s) => s.clave === seccionActual);
  const pendiente = (clave: string) => {
    const i = deck.secciones.findIndex((s) => s.clave === clave);
    return idxActual < 0 ? false : i >= idxActual;
  };
  const out: Sugerencia[] = [];
  let cubierto = 0;
  if (pendiente("11")) {
    out.push({
      clave: "11",
      accion: "anexo-D3",
      texto: "Pasar D3 (laboratorio ilustrativo, SIMULADO) a anexo; mantener D1 Risk.",
      presupuestoMs: p["11"] ?? 0,
    });
  }
  for (const clave of ORDEN_COMPRIMIBLES) {
    if (cubierto >= desfaseMs) break;
    const sec = deck.secciones.find((s) => s.clave === clave);
    if (!sec || sec.prioridad !== "C" || !pendiente(clave) || clave === seccionActual) continue;
    const ps = p[clave] ?? 0;
    out.push({ clave, accion: "comprimir", texto: `Comprimir ${clave} · ${sec.titulo} a una frase.`, presupuestoMs: ps });
    cubierto += ps;
  }
  return out;
}

/** `?dur=<min>` (1–240). Cualquier otro valor → null (no se fija nada en minutos). */
export function leerDuracion(search: string): number | null {
  const v = new URLSearchParams(search).get("dur");
  if (v === null) return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= 240 ? n : null;
}

/** mm:ss con signo opcional. */
export function formatoTiempo(ms: number, conSigno = false): string {
  const neg = ms < 0;
  const total = Math.round(Math.abs(ms) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  const signo = conSigno ? (neg ? "−" : "+") : neg ? "−" : "";
  return `${signo}${m}:${String(s).padStart(2, "0")}`;
}
