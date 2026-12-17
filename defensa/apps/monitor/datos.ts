/**
 * Datos que consume la aplicación: 288 h de meteorología (26-ene 00:00Z a 6-feb 23:00Z). Los archivos sellados
 * (31-ene a 5-feb) no se modifican; se anteponen y añaden tramos de las mismas series. Las detecciones y los
 * acontecimientos siguen siendo solo los del dataset sellado.
 */
import febRaw from "../../data/monitor/feb2024.json";
import narrRaw from "../../data/monitor/narrativa.json";
import previaRaw from "../../data/monitor/previa.json";
import { parseT } from "./model.ts";
import type { MonitorData } from "./model.ts";
import type { NarrData, NarrNode } from "./narrative.ts";

type Serie = (number | null)[];
export interface Previa {
  meta: { inicio: string; hasta: string; horas: number; finSellado: string; fin: string; horasPost: number };
  post: { dmc15: Previa["dmc15"]; era5: NarrNode[]; era5land: NarrNode[] };
  dmc15: { tempC: Serie; rh: Serie; windKmh: Serie; wind10Kmh: Serie; windDirFrom: Serie };
  era5: NarrNode[];
  era5land: NarrNode[];
  /** Dirección DMC promedio de 10 min cada 15 min en las 288 h. */
  dir10: Serie;
  grupos: { id: string; desde: number; hasta: number; n: number; enEncuadre: number; enPerimetro: number; lon: number; lat: number }[];
}
export const PREVIA = previaRaw as unknown as Previa;

const unir = (...a: (Serie | undefined)[]) => a.flatMap((x) => x ?? []);
const porId = (l: NarrNode[], id: string) => l.find((x) => x.id === id)!;

export function extenderNarr(n: NarrData, p: Previa): NarrData {
  const nodos = (base: NarrNode[], pre: NarrNode[], post: NarrNode[]) =>
    base.map((b) => {
      const a = porId(pre, b.id);
      const z = porId(post, b.id);
      return { ...b, tempC: unir(a.tempC, b.tempC, z.tempC), rh: unir(a.rh, b.rh, z.rh), ...(b.windKmh ? { windKmh: unir(a.windKmh, b.windKmh, z.windKmh), windDirFrom: unir(a.windDirFrom, b.windDirFrom, z.windDirFrom), gustKmh: unir(a.gustKmh, b.gustKmh, z.gustKmh) } : {}) };
    });
  const d = n.meteo.dmc15;
  const q = (k: keyof Previa["dmc15"]) => unir(p.dmc15[k], d[k], p.post.dmc15[k]);
  return {
    ...n,
    meteo: {
      ...n.meteo,
      dmc15: { ...d, inicio: p.meta.inicio, n: p.dmc15.tempC.length + d.n + p.post.dmc15.tempC.length, tempC: q("tempC"), rh: q("rh"), windKmh: q("windKmh"), wind10Kmh: q("wind10Kmh"), windDirFrom: p.dir10 },
      inicio: { era5: p.meta.inicio, era5land: p.meta.inicio },
      era5: nodos(n.meteo.era5, p.era5, p.post.era5),
      era5land: nodos(n.meteo.era5land, p.era5land, p.post.era5land),
    },
  };
}

/** Extiende la serie horaria de la estación y los nodos de viento del mapa a las 288 h. */
export function extenderBase(d: MonitorData, p: Previa): MonitorData {
  const hora = (s: Serie) => s.filter((_, i) => i % 4 === 0);
  // La serie horaria sellada incluye la muestra del 6-feb 00:00: se reemplaza por el tramo posterior.
  const sellado = d.meta.ventana.pasos - 1;
  const une = (a: Serie | undefined, b: Serie | undefined, z: Serie | undefined) => unir(a, (b ?? []).slice(0, sellado), z);
  const st = d.estacion.serie;
  const horas = p.meta.horas + sellado + p.meta.horasPost;
  return {
    ...d,
    meta: { ...d.meta, ventana: { ...d.meta.ventana, inicio: p.meta.inicio, fin: p.meta.fin, pasos: horas } },
    estacion: {
      ...d.estacion,
      serie: {
        tempC: une(hora(p.dmc15.tempC), st.tempC, hora(p.post.dmc15.tempC)), rh: une(hora(p.dmc15.rh), st.rh, hora(p.post.dmc15.rh)),
        windKmh: une(hora(p.dmc15.wind10Kmh), st.windKmh, hora(p.post.dmc15.wind10Kmh)), windDirFrom: hora(p.dir10),
      },
    },
    era5: {
      nodos: d.era5.nodos.map((x) => {
        const mismo = (q: NarrNode) => {
          const [la, lo] = q.id.split(",").map(Number);
          return Math.abs(la! - x.lat) < 0.01 && Math.abs(lo! - x.lon) < 0.01;
        };
        const a = p.era5.find(mismo)!;
        const z = p.post.era5.find(mismo)!;
        return { ...x, windKmh: une(a.windKmh, x.windKmh, z.windKmh), windDirFrom: une(a.windDirFrom, x.windDirFrom, z.windDirFrom), gustKmh: une(a.gustKmh, x.gustKmh, z.gustKmh) };
      }),
    },
  };
}

export const NARR: NarrData = extenderNarr(narrRaw as unknown as NarrData, PREVIA);
export const DATA: MonitorData = extenderBase(febRaw as unknown as MonitorData, PREVIA);
/** Fin de la serie de detecciones y acontecimientos del dataset sellado: después no hay dato (no es cero). */
export const FIN_DETECCIONES = parseT(PREVIA.meta.finSellado);
