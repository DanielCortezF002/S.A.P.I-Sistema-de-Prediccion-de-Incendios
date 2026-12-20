/**
 * Lógica pura de la interacción territorial (OP09): rosa de los vientos, descripción de una celda para su
 * tooltip, búsqueda por identificador o lugar y cifras de cobertura.
 */
import { EXPERIMENTAL, comoCeldas } from "./experimental.ts";
import type { BBox } from "../../shared/geo/geo-core.ts";
import { compass, nearestPlace } from "./model.ts";
import type { NarrCell, NarrData } from "./narrative.ts";
import { ESTADO_TXT, FUENTES, indiceEn, serieCelda } from "./semaforo.ts";
import type { Estado, Fuente } from "./semaforo.ts";

type Lugar = { name: string; lon: number; lat: number };

export const celdaPorId = (narr: NarrData, id: string): NarrCell | null => narr.celdas.find((c) => c.id === id) ?? comoCeldas(narr).find((c) => c.id === id) ?? null;

export interface Viento {
  /** Referencia territorial de la lectura, siempre explícita. */
  referencia: string;
  fuente: string;
  sampleMs: number | null;
  /** Dirección meteorológica: de dónde VIENE (grados desde el norte). */
  desdeDeg: number | null;
  /** Hacia dónde se desplaza el aire (desde + 180°). */
  haciaDeg: number | null;
  kmh: number | null;
  /** Ráfaga cuando la fuente la trae; null si no la mide. */
  rafagaKmh: number | null;
  /** Qué cubre la lectura. */
  cobertura: string;
  /** Motivo por el que no hay lectura admisible. */
  insuficiente: string | null;
}

export const haciaDe = (desdeDeg: number) => (desdeDeg + 180) % 360;

/**
 * Viento para la rosa. Sin celda seleccionada, la referencia es la estación DMC. Con celda, la fuente del semáforo:
 * nunca se presenta como medición local un valor fuera de la cobertura de su fuente.
 */
export function vientoEn(narr: NarrData, cellId: string | null, fuente: Fuente, tMs: number): Viento {
  const t0 = Date.parse(`${narr.meteo.dmc15.inicio.slice(0, 16)}:00Z`);
  const base = { sampleMs: null, desdeDeg: null, haciaDeg: null, kmh: null, rafagaKmh: null, cobertura: "sin cobertura" };
  const dmc = (referencia: string): Viento => {
    const d = narr.meteo.dmc15;
    const i = Math.floor((tMs - t0) / (d.pasoMin * 60_000));
    const desde = d.windDirFrom[i] ?? null;
    const kmh = d.wind10Kmh[i] ?? null;
    const fuenteTxt = "DMC 330007 · observado, promedio 10 min";
    return desde === null || kmh === null || i < 0
      ? { ...base, referencia, fuente: fuenteTxt, insuficiente: "sin dato de la estación en este instante" }
      : { referencia, fuente: fuenteTxt, sampleMs: t0 + i * d.pasoMin * 60_000, desdeDeg: desde, haciaDeg: haciaDe(desde), kmh, rafagaKmh: null, cobertura: "un punto: la estación", insuficiente: null };
  };
  if (!cellId) return dmc("Estación Rodelillo (sin celda elegida)");
  if (fuente === "dmc") return dmc(`${cellId} · referencia regional de la estación, no medida en la celda`);
  const cell = celdaPorId(narr, cellId);
  if (fuente === "era5land") return { ...base, referencia: cellId, fuente: "ERA5-Land", insuficiente: "ERA5-Land no trae viento en el dataset adquirido" };
  const s = cell ? serieCelda(narr, cell, "era5") : null;
  const fuenteTxt = "ERA5 · reanálisis horario, nodo de 0,25°";
  if (!cell || !s) return { ...base, referencia: cellId, fuente: fuenteTxt, insuficiente: "la celda no tiene nodo ERA5" };
  if (s.sinCobertura) return { ...base, referencia: cellId, fuente: fuenteTxt, insuficiente: "celda fuera de la cobertura ERA5: no se asigna viento" };
  const i = indiceEn(s, tMs);
  const nodo = narr.meteo.era5.find((n) => n.id === s.nodo);
  const desde = i >= 0 ? nodo?.windDirFrom?.[i] ?? null : null;
  const kmh = i >= 0 ? nodo?.windKmh?.[i] ?? null : null;
  return desde === null || kmh === null
    ? { ...base, referencia: cellId, fuente: fuenteTxt, insuficiente: "sin dato en este instante" }
    : { referencia: `${cellId} · nodo ${s.nodo}`, fuente: fuenteTxt, sampleMs: s.muestras[i]!.ms, desdeDeg: desde, haciaDeg: haciaDe(desde), kmh, rafagaKmh: nodo?.gustKmh?.[i] ?? null, cobertura: "celda dentro de los 4 nodos (valor del nodo, no de la celda)", insuficiente: null };
}

/** Ángulo acumulado más cercano a `previo` que apunta a `destino`: la flecha nunca da la vuelta larga. */
export const anguloCorto = (previo: number, destino: number): number => previo + ((((destino - previo) % 360) + 540) % 360) - 180;

export const puntos = (deg: number) => compass(deg);

export interface DescripcionCelda {
  id: string;
  sector: string;
  estado: Estado;
  estadoTxt: string;
  criterios: { txt: string; ok: boolean | null }[];
  fuente: string;
  cobertura: string;
}

/** Lo que dice el tooltip de una celda en el instante dado. */
export function describirCelda(narr: NarrData, places: readonly Lugar[], id: string, fuente: Fuente, tMs: number): DescripcionCelda | null {
  const c = celdaPorId(narr, id);
  if (!c) return null;
  const np = nearestPlace(places, c.lon, c.lat);
  const s = serieCelda(narr, c, fuente);
  const i = s ? indiceEn(s, tMs) : -1;
  const m = s && i >= 0 ? s.muestras[i]! : null;
  const val = (v: number | null, u: string) => (v === null ? "sin dato" : `${v.toLocaleString("es-CL", { maximumFractionDigits: 1 })} ${u}`);
  const def = FUENTES.find((f) => f.id === fuente)!;
  const cobertura =
    fuente === "dmc"
      ? "estación puntual aplicada como referencia regional"
      : s?.sinCobertura
        ? "fuera de cobertura: sin valores"
        : fuente === "era5land"
          ? "con temperatura y humedad; sin viento"
          : `dentro de cobertura; comparte el nodo ${s?.nodo ?? "—"}`;
  return {
    id,
    sector: np && np.km <= 3 ? `cerca de ${np.name} (${np.km.toFixed(1)} km, referencia OSM)` : "sin sector documentado",
    estado: m?.estado ?? "gris",
    estadoTxt: ESTADO_TXT[m?.estado ?? "gris"],
    criterios: [
      { txt: `T ≥ 30 °C: ${val(m?.tempC ?? null, "°C")}`, ok: m?.t ?? null },
      { txt: `HR del aire ≤ 30 %: ${val(m?.rhPct ?? null, "%")}`, ok: m?.rh ?? null },
      { txt: `Viento ≥ 30 km/h: ${val(m?.windKmh ?? null, "km/h")}`, ok: m?.v ?? null },
    ],
    fuente: def.label,
    cobertura,
  };
}

export interface Destino {
  id: string | null;
  etiqueta: string;
  box: BBox;
}

const plano = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Busca por identificador de celda (VP, EXT, V3) o por nombre de lugar OSM. */
export function buscar(narr: NarrData, places: readonly Lugar[], texto: string, bboxDe: (id: string) => BBox | null): Destino | null {
  const q = plano(texto);
  if (!q) return null;
  const compacto = q.replace(/[\s-]/g, "");
  const ids = [...narr.celdas.map((c) => c.id), ...EXPERIMENTAL.celdas.map((c) => c.id)];
  const id = ids.find((x) => plano(x) === q) ?? ids.find((x) => plano(x).replace(/[\s-]/g, "") === compacto) ?? (/^\d{1,3}$/.test(q) ? ids.find((x) => x === `VP-${q.padStart(3, "0")}`) : undefined);
  if (id) {
    const box = bboxDe(id);
    return box ? { id, etiqueta: id, box } : null;
  }
  const p = places.find((x) => plano(x.name) === q) ?? places.find((x) => plano(x.name).startsWith(q));
  if (!p) return null;
  const celda = narr.celdas.find((c) => Math.abs(c.lon - p.lon) <= 0.0411 / 2 && Math.abs(c.lat - p.lat) <= 0.035 / 2);
  return { id: celda?.id ?? null, etiqueta: p.name, box: [p.lon - 0.04, p.lat - 0.03, p.lon + 0.04, p.lat + 0.03] };
}

/** Cifras de cobertura territorial de la matriz experimental (especificación de Reserve A). */
export function cifrasCobertura() {
  const c = EXPERIMENTAL.celdas;
  return {
    total: c.length,
    temperatura: c.filter((x) => x.cobertura.era5 || x.cobertura.era5land).length,
    humedad: c.filter((x) => x.cobertura.era5 || x.cobertura.era5land).length,
    viento: c.filter((x) => x.cobertura.era5 || x.cobertura.noaa).length,
    tresEra5: c.filter((x) => x.cobertura.era5).length,
    soloNoaa: c.filter((x) => x.cobertura.noaa && !x.cobertura.era5).length,
    parcial: c.filter((x) => x.categoria === "parcial").length,
    sinInformacion: c.filter((x) => x.categoria === "sin_informacion").length,
  };
}
