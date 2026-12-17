/**
 * Retorno exacto de demos y evidencias (DEF-01-NARRATIVA §5): antes de salir se guarda
 * `{sección, diapositiva, beat, zoom}` en la URL de retorno (`?volver=#s/11/2/1&zoom=Z2`) y en
 * sessionStorage (con try/catch). Al volver se restaura sin reanimar transiciones.
 */
import { hashAPos, posAHash, zoomDe } from "./motor.ts";
import type { Deck, Demo, Posicion, Zoom } from "./tipos.ts";

export interface Retorno {
  pos: Posicion;
  zoom: Zoom;
  /** Hash legible `#s/<sección>/<diapositiva>/<beat>`. */
  hash: string;
}

export const CLAVE_RETORNO = "sapi-defensa:retorno";

export function crearRetorno(deck: Deck, pos: Posicion): Retorno {
  return { pos: { ...pos }, zoom: zoomDe(deck, pos), hash: posAHash(deck, pos) };
}

/** Parámetros `volver` y `zoom` para la URL de la demo. */
export function parametrosRetorno(r: Retorno): string {
  return `volver=${encodeURIComponent(r.hash)}&zoom=${encodeURIComponent(r.zoom)}`;
}

/** URL de la demo con el retorno incluido; la query va antes del hash (`/dashboard/?volver=…#celda/VP-038`). */
export function urlDemo(ruta: string, r: Retorno): string {
  const i = ruta.indexOf("#");
  const base = i < 0 ? ruta : ruta.slice(0, i);
  const hash = i < 0 ? "" : ruta.slice(i);
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}${parametrosRetorno(r)}${hash}`;
}

/** Lee `?volver=` de una query de la presentación. */
export function leerVolver(deck: Deck, search: string): Retorno | null {
  const q = new URLSearchParams(search);
  const h = q.get("volver");
  if (!h) return null;
  const pos = hashAPos(deck, h);
  if (!pos) return null;
  const r = crearRetorno(deck, pos);
  return r;
}

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function guardarRetorno(almacen: Almacen | null | undefined, r: Retorno): boolean {
  try {
    almacen?.setItem(CLAVE_RETORNO, JSON.stringify(r));
    return !!almacen;
  } catch {
    return false;
  }
}

export function leerRetorno(deck: Deck, almacen: Almacen | null | undefined): Retorno | null {
  try {
    const raw = almacen?.getItem(CLAVE_RETORNO);
    if (!raw) return null;
    const r = JSON.parse(raw) as Partial<Retorno>;
    if (typeof r.hash !== "string") return null;
    const pos = hashAPos(deck, r.hash);
    return pos ? crearRetorno(deck, pos) : null;
  } catch {
    return null;
  }
}

export function borrarRetorno(almacen: Almacen | null | undefined): void {
  try {
    almacen?.removeItem(CLAVE_RETORNO);
  } catch {
    /* sin almacenamiento: el retorno en memoria basta */
  }
}

/** Demo destino: ruta efectiva (con ancla opcional) o null si la ruta aún no existe. */
export function destinoDemo(demo: Demo, ancla?: string): string | null {
  if (!demo.ruta || demo.estado !== "disponible") return null;
  if (!ancla) return demo.ruta;
  const i = demo.ruta.indexOf("#");
  return `${i < 0 ? demo.ruta : demo.ruta.slice(0, i)}${ancla.startsWith("#") ? ancla : `#${ancla}`}`;
}
