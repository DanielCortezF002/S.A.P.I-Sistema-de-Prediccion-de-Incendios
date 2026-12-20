/**
 * Motor sección › diapositiva › beat (DEF-01 §6 Fase 1.1). Funciones puras: sin DOM ni React.
 * Generaliza `scene › beat` de ExpoSmart (js/motor/presenter.js @ cdf9410): el número de
 * secciones, diapositivas y beats sale del deck, no del código.
 */
import type { Deck, Diapositiva, Posicion, Seccion, Zoom } from "./tipos.ts";

/** Secciones navegables: las 16 de la exposición y, al final, la de anexos. */
export function todasLasSecciones(deck: Deck): Seccion[] {
  return [...deck.secciones, deck.anexos];
}

export function indiceAnexos(deck: Deck): number {
  return deck.secciones.length;
}

export function esAnexo(deck: Deck, pos: Posicion): boolean {
  return pos.s === indiceAnexos(deck);
}

export function seccionDe(deck: Deck, pos: Posicion): Seccion {
  const s = todasLasSecciones(deck)[pos.s];
  if (!s) throw new Error(`sección fuera de rango: ${pos.s}`);
  return s;
}

export function diapositivaDe(deck: Deck, pos: Posicion): Diapositiva {
  const d = seccionDe(deck, pos).diapositivas[pos.d];
  if (!d) throw new Error(`diapositiva fuera de rango: ${pos.s}/${pos.d}`);
  return d;
}

/** Beats de una diapositiva = mayor beat declarado + 1 (mínimo 1). */
export function numBeats(d: Diapositiva): number {
  let max = 0;
  for (const a of d.afirmaciones ?? []) max = Math.max(max, a.beat ?? 0);
  for (const b of d.tabla?.beatsFilas ?? []) max = Math.max(max, b);
  for (const n of d.plano?.nodos ?? []) max = Math.max(max, n.beat ?? 0);
  for (const a of d.plano?.aristas ?? []) max = Math.max(max, a.beat ?? 0);
  for (const o of d.objetivos ?? []) max = Math.max(max, o.beat ?? 0);
  if (d.accion) max = Math.max(max, d.accion.beat);
  return max + 1;
}

export function zoomDe(deck: Deck, pos: Posicion): Zoom {
  return diapositivaDe(deck, pos).escenario?.zoom ?? seccionDe(deck, pos).zoom;
}

export const INICIO: Posicion = { s: 0, d: 0, b: 0 };

export function iguales(a: Posicion, b: Posicion): boolean {
  return a.s === b.s && a.d === b.d && a.b === b.b;
}

/** Normaliza una posición a un rango válido. */
export function acotar(deck: Deck, pos: Posicion): Posicion {
  const secs = todasLasSecciones(deck);
  const s = Math.min(Math.max(0, Math.trunc(pos.s) || 0), secs.length - 1);
  const sec = secs[s] as Seccion;
  const d = Math.min(Math.max(0, Math.trunc(pos.d) || 0), sec.diapositivas.length - 1);
  const b = Math.min(Math.max(0, Math.trunc(pos.b) || 0), numBeats(sec.diapositivas[d] as Diapositiva) - 1);
  return { s, d, b };
}

/**
 * Siguiente beat / diapositiva / sección. En la exposición se detiene en la última diapositiva
 * de la sección 16 (los anexos no se alcanzan avanzando); en anexos se mueve solo dentro de ellos.
 */
export function siguiente(deck: Deck, pos: Posicion): Posicion {
  const sec = seccionDe(deck, pos);
  const dia = diapositivaDe(deck, pos);
  if (pos.b < numBeats(dia) - 1) return { ...pos, b: pos.b + 1 };
  if (pos.d < sec.diapositivas.length - 1) return { s: pos.s, d: pos.d + 1, b: 0 };
  if (esAnexo(deck, pos)) return pos;
  if (pos.s < deck.secciones.length - 1) return { s: pos.s + 1, d: 0, b: 0 };
  return pos;
}

/** Anterior: retrocede un beat; al cambiar de diapositiva llega a su último beat (todo visible). */
export function anterior(deck: Deck, pos: Posicion): Posicion {
  if (pos.b > 0) return { ...pos, b: pos.b - 1 };
  if (pos.d > 0) {
    const d = pos.d - 1;
    return { s: pos.s, d, b: numBeats(seccionDe(deck, pos).diapositivas[d] as Diapositiva) - 1 };
  }
  if (esAnexo(deck, pos) || pos.s === 0) return pos;
  const s = pos.s - 1;
  const sec = todasLasSecciones(deck)[s] as Seccion;
  const d = sec.diapositivas.length - 1;
  return { s, d, b: numBeats(sec.diapositivas[d] as Diapositiva) - 1 };
}

/** Home: portada. */
export function inicio(): Posicion {
  return { ...INICIO };
}

/** End: cierre (primera diapositiva de la última sección de la exposición, sección 16). */
export function fin(deck: Deck): Posicion {
  return { s: deck.secciones.length - 1, d: 0, b: 0 };
}

/** Ir al inicio de la sección por su clave ("1".."16" o "A"). */
export function irASeccion(deck: Deck, clave: string): Posicion | null {
  const s = todasLasSecciones(deck).findIndex((x) => x.clave === clave);
  return s < 0 ? null : { s, d: 0, b: 0 };
}

/** Hash `#s/<clave>/<diapositiva>/<beat>` (1-based; diapositiva y beat opcionales). */
export function posAHash(deck: Deck, pos: Posicion): string {
  const sec = seccionDe(deck, pos);
  return `#s/${sec.clave}/${pos.d + 1}/${pos.b + 1}`;
}

export function hashAPos(deck: Deck, hash: string): Posicion | null {
  const m = /^#?s\/([0-9A]+)(?:\/(\d+))?(?:\/(\d+))?\/?$/.exec(hash.trim());
  if (!m) return null;
  const base = irASeccion(deck, m[1] as string);
  if (!base) return null;
  const d = m[2] ? Number(m[2]) - 1 : 0;
  const b = m[3] ? Number(m[3]) - 1 : 0;
  return acotar(deck, { s: base.s, d, b });
}

/** Lista plana de diapositivas (índice `G`). */
export interface EntradaIndice {
  pos: Posicion;
  clave: string;
  seccion: string;
  titulo: string;
  zoom: Zoom;
  anexo: boolean;
}

export function indicePlano(deck: Deck): EntradaIndice[] {
  const out: EntradaIndice[] = [];
  todasLasSecciones(deck).forEach((sec, s) => {
    sec.diapositivas.forEach((dia, d) => {
      out.push({
        pos: { s, d, b: 0 },
        clave: sec.clave,
        seccion: sec.titulo,
        titulo: dia.titulo,
        zoom: dia.escenario?.zoom ?? sec.zoom,
        anexo: !!sec.anexo,
      });
    });
  });
  return out;
}

/** Ordinal plano (1-based) de una posición y total de diapositivas de la exposición. */
export function ordinal(deck: Deck, pos: Posicion): { n: number; total: number } {
  const lista = indicePlano(deck);
  const i = lista.findIndex((e) => e.pos.s === pos.s && e.pos.d === pos.d);
  return { n: i + 1, total: lista.filter((e) => !e.anexo).length };
}

/** Diapositiva siguiente (para la vista de expositor). */
export function diapositivaSiguiente(deck: Deck, pos: Posicion): Posicion | null {
  const sec = seccionDe(deck, pos);
  if (pos.d < sec.diapositivas.length - 1) return { s: pos.s, d: pos.d + 1, b: 0 };
  if (esAnexo(deck, pos) || pos.s >= deck.secciones.length - 1) return null;
  return { s: pos.s + 1, d: 0, b: 0 };
}
