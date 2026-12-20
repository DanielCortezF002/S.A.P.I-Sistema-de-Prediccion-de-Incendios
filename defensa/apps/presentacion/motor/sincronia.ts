/**
 * Mensajes entre la vista pública y la vista de expositor (BroadcastChannel, mismo equipo,
 * offline). La vista pública es la única dueña del estado; el expositor solo envía comandos.
 */
import type { Accion, EstadoApp } from "./estado.ts";

export const CANAL = "sapi-defensa-presentacion";

export interface EstadoPublico {
  estado: EstadoApp;
  pantallaCompleta: boolean;
  /** Instante (ms) en que se emitió: el expositor calcula el reloj con su propio Date.now(). */
  emitido: number;
}

export type Mensaje =
  | { tipo: "estado"; datos: EstadoPublico }
  | { tipo: "accion"; accion: Accion }
  | { tipo: "hola" };

export function esMensaje(x: unknown): x is Mensaje {
  if (!x || typeof x !== "object") return false;
  const t = (x as { tipo?: unknown }).tipo;
  return t === "estado" || t === "accion" || t === "hola";
}

/** ¿Hay BroadcastChannel en este navegador? */
export function canalDisponible(g: { BroadcastChannel?: unknown } = globalThis as never): boolean {
  return typeof g.BroadcastChannel === "function";
}
