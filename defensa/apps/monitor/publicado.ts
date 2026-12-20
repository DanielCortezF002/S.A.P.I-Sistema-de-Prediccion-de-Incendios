/**
 * «Publicado hasta este momento»: solo balances cuya fuente tiene fecha de publicación acreditada anterior al instante.
 * Responde qué se sabía, no qué pasaba: la hora es la de publicación, nunca la del daño.
 */
import { IMPACTO, UNIDAD } from "./impacto.ts";
import type { Certeza, Indicador } from "./impacto.ts";

export interface Balance {
  indicador: string;
  /** Título propio de la cifra: nunca atribuye a un emisor lo que publicó otro. */
  titulo: string;
  valor: string;
  unidad: string;
  emisor: string;
  fuente: string;
  publicadoMs: number;
  certeza: Certeza;
}

/**
 * Instante desde el que una publicación es admisible. Con hora y zona, ese instante; con solo el día, el final del
 * día en Chile; con solo el mes, el final del mes (criterio conservador). Sin fecha: nunca.
 */
export function publicadaEn(s: string | null): number | null {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return Date.parse(s);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return Date.parse(`${s}T23:59:59-03:00`);
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  return m ? Date.UTC(Number(m[1]), Number(m[2]), 1, 3) - 1 : null;
}

const nf = (v: number | string) => (typeof v === "number" ? v.toLocaleString("es-CL") : v);
const fuente = (id: string) => IMPACTO.fuentes.find((f) => f.id === id);
/** La publicación de una entrada con varias fuentes es la de la primera que apareció. */
const primeraPublicacion = (ids: string): { ms: number; id: string } | null =>
  ids.split(";").map((id) => ({ id, ms: publicadaEn(fuente(id)?.publicada ?? null) })).filter((x): x is { id: string; ms: number } => x.ms !== null).sort((a, b) => a.ms - b.ms)[0] ?? null;

/**
 * Cifra que el texto de una fuente concreta sostiene por sí sola cuando el indicador la agrega con otras
 * (la banda 90–98 % no existía el 4 de febrero; el titular de la fuente S23 sí).
 */
const TITULARES: { indicador: string; valor: string; unidad: string; emisor: string; fuente: string }[] = [
  { indicador: "A-JARDIN-BOTANICO", valor: "más del 90 %", unidad: "de la superficie quemada (estimación preliminar)", emisor: "Director del Jardín Botánico Nacional, vía La Tercera", fuente: "S23" },
];

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Etiqueta del indicador sin los detalles que nombran la fuente de la cifra vigente («(catastro MINVU, Ficha 2)»). */
const neutra = (i: Indicador) => i.etiqueta.split(" (")[0]!.split(",")[0]!;

/**
 * Certeza: solo la propia. La cifra vigente del indicador (mismo valor y misma fuente) y las alternativas conservan la
 * que el contrato les asigna; una revisión sin certeza propia es REPORTED y nunca hereda la del indicador.
 */
function entradas(i: Indicador): Balance[] {
  const out: Balance[] = [];
  const add = (titulo: string, valor: string, unidad: string, emisor: string, ids: string, certeza: Certeza) => {
    const p = primeraPublicacion(ids);
    if (p) out.push({ indicador: i.id, titulo, valor, unidad: UNIDAD[i.id] ?? unidad, emisor, fuente: p.id, publicadoMs: p.ms, certeza });
  };
  for (const r of i.revisiones ?? []) {
    const emisor = r.emisor ?? fuente(r.fuente.split(";")[0]!)?.titulo.split(":")[0] ?? "emisor no identificado";
    const vigente = r.valor === i.valor && r.fuente === i.fuente;
    add(vigente ? i.etiqueta : `${r.unidad ? mayuscula(r.unidad) : neutra(i)} · ${emisor}`, nf(r.valor), r.unidad ?? i.unidad, emisor, r.fuente, vigente ? i.certeza : "REPORTED");
  }
  for (const a of i.alternativas ?? []) if (!a.no_comparable) add(`${neutra(i)} · ${a.emisor}`, nf(a.valor), i.unidad, a.emisor, a.fuente, a.certeza);
  for (const t of TITULARES) if (t.indicador === i.id) add(`${neutra(i)} · ${t.emisor}`, t.valor, t.unidad, t.emisor, t.fuente, "REPORTED");
  // La cifra vigente sin revisiones solo entra si TODAS sus fuentes ya estaban publicadas.
  if (typeof i.valor === "number" && !i.revisiones?.length) {
    const ps = i.fuente.split(";").map((id) => publicadaEn(fuente(id)?.publicada ?? null));
    if (ps.length && ps.every((x) => x !== null)) out.push({ indicador: i.id, titulo: i.etiqueta, valor: nf(i.valor), unidad: UNIDAD[i.id] ?? i.unidad, emisor: fuente(i.fuente.split(";")[0]!)!.titulo, fuente: i.fuente.split(";")[0]!, publicadoMs: Math.max(...(ps as number[])), certeza: i.certeza });
  }
  return out;
}

/** El balance más reciente ya publicado de cada indicador visible; `null` si no había ninguno. */
export function publicadoHasta(tMs: number): { indicador: Indicador; balance: Balance | null }[] {
  return IMPACTO.indicadores
    .filter((i) => i.mostrar_en_panel)
    .map((i) => ({ indicador: i, balance: entradas(i).filter((b) => b.publicadoMs <= tMs).sort((a, b) => b.publicadoMs - a.publicadoMs)[0] ?? null }));
}
