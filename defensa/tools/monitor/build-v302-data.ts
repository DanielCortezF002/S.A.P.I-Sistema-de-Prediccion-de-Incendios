/**
 * Genera data/monitor/previa.json: la meteorología del 26 al 30 de enero y del 6 de febrero (V3-01, Frente B) con la
 * que el monitor completa las 288 h, y los grupos temporales FIRMS (Frente D).
 *
 * No mezcla series: para cada nodo ERA5 / ERA5-Land usa la realización de elevación que coincide EXACTAMENTE con la
 * serie sellada V2.5 en el solape; si ninguna coincide, falla. El DMC debe coincidir igual con la serie sellada.
 * Nota: V302/datos/meteo_nodos_horario_v302.csv promedia las realizaciones de elevación de cada nodo (difiere hasta
 * 1,9 °C de la serie sellada y cambia el estado en 20 h). Para no empalmar dos derivaciones se usa la misma
 * realización que la serie sellada, tomada de los mismos archivos ya adquiridos.
 *   node tools/monitor/build-v302-data.ts
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");
const DIR = process.env.SAPI_V301_DIR ?? "C:/SAPI-COORDINACION/OPERACIONES/DEFENSA-FINAL/OPERACION-07/V301";
const HOUR = 3_600_000;
const INICIO = Date.UTC(2024, 0, 26);
const SELLADO = Date.UTC(2024, 0, 31);
const HORAS = (SELLADO - INICIO) / HOUR;
const SELLADO_FIN = Date.UTC(2024, 1, 6);
const FIN = Date.UTC(2024, 1, 7);
const HORAS_POST = (FIN - SELLADO_FIN) / HOUR;
const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

function sumas(base: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of readFileSync(join(base, "SHA256SUMS.txt"), "utf8").split(/\r?\n/)) {
    const x = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(l.trim());
    if (x) m.set(x[2]!.split("\\").join("/").replace(/^\.\//, ""), x[1]!);
  }
  return m;
}
const S = sumas(DIR);
const SD = sumas(join(DIR, "D"));
const verificado: { archivo: string; sha256: string }[] = [];
const abrir = (rel: string, base = DIR, m = S) => {
  const h = sha(join(base, rel));
  if (m.get(rel) !== h) throw new Error(`No coincide con SHA256SUMS: ${rel}`);
  verificado.push({ archivo: base === DIR ? rel : `D/${rel}`, sha256: h });
  return readFileSync(join(base, rel), "utf8");
};

const narr = JSON.parse(readFileSync(join(ROOT, "data/monitor/narrativa.json"), "utf8")) as {
  meteo: {
    dmc15: { tempC: (number | null)[]; rh: (number | null)[]; windKmh: (number | null)[]; wind10Kmh: (number | null)[]; windDirFrom: (number | null)[] };
    era5: Nodo[];
    era5land: Nodo[];
  };
};
interface Nodo {
  id: string;
  tempC: (number | null)[];
  rh: (number | null)[];
  windKmh?: (number | null)[];
  windDirFrom?: (number | null)[];
  gustKmh?: (number | null)[];
}
const r = (x: number | null | undefined, k: number) => (x === null || x === undefined ? null : Number(x.toFixed(k)));
const igual = (a: number | null | undefined, b: number | null | undefined, tol = 0.051) => (a ?? null) === null || (b ?? null) === null ? (a ?? null) === (b ?? null) : Math.abs(a! - b!) <= tol;

// ---------------------------------------------------------------- DMC 15 min
const [cab, ...filas] = abrir("datos/meteo_v301_larga.csv").replace(/^﻿/, "").trim().split(/\r?\n/);
const col = Object.fromEntries(cab!.split(",").map((c, i) => [c, i]));
const dmcMap = new Map<number, Record<string, number>>();
for (const l of filas) {
  if (!l.includes(",DMC,")) continue;
  const v = l.split(",");
  if (v[col.source!] !== "DMC" || v[col.value!] === "") continue;
  const t = Date.parse(v[col.time_utc!]!.replace(" ", "T"));
  const o = dmcMap.get(t) ?? {};
  o[v[col.variable!]!] = Number(v[col.value!]);
  dmcMap.set(t, o);
}
const dmcEn = (t: number) => {
  const o = dmcMap.get(t) ?? {};
  const kmh = (x: number | undefined, k: number) => (x === undefined ? null : r(x * 3.6, k));
  return { tempC: r(o.temperature_c, 1), rh: r(o.humidity_pct, 0), windKmh: kmh(o.wind_ms, 1), wind10Kmh: kmh(o.wind_10min_ms, 4), windDirFrom: r(o.wind_dir_deg, 0) };
};
const sellado = narr.meteo.dmc15;
let difDmc = 0;
sellado.tempC.forEach((_, i) => {
  const x = dmcEn(SELLADO + i * 900_000);
  if (!igual(x.tempC, sellado.tempC[i]) || !igual(x.rh, sellado.rh[i], 0.51) || !igual(x.wind10Kmh, sellado.wind10Kmh[i])) difDmc++;
});
if (difDmc) throw new Error(`DMC V3-01 difiere de la serie sellada en ${difDmc} muestras`);
function dmcTramo(desde: number, hasta: number) {
  const o = { tempC: [] as (number | null)[], rh: [] as (number | null)[], windKmh: [] as (number | null)[], wind10Kmh: [] as (number | null)[], windDirFrom: [] as (number | null)[] };
  for (let t = desde; t < hasta; t += 900_000) {
    const x = dmcEn(t);
    for (const k of Object.keys(o) as (keyof typeof o)[]) o[k].push(x[k]);
  }
  return o;
}
const dmc15 = dmcTramo(INICIO, SELLADO);
const dmc15Post = dmcTramo(SELLADO_FIN, FIN);

// ---------------------------------------------------------------- Dirección DMC, promedio de 10 min
// La flecha de la estación y la rosa usan la misma serie: la dirección promedio de 10 min de los archivos DMC ya
// verificados del monitor (mismo SHA-256 que feb2024.json), cada 15 min en las 288 h.
const DMC_DIR = process.env.SAPI_DMC_DIR ?? "D:/SAPI-operational-canonical/data/raw";
const feb = JSON.parse(readFileSync(join(ROOT, "data/monitor/feb2024.json"), "utf8")) as { meta: { fuentes: { id: string; archivos: { archivo: string; sha256: string }[] }[] }; estacion: { serie: { windDirFrom: (number | null)[] } } };
const porT = new Map<number, number | null>();
for (const a of feb.meta.fuentes.find((x) => x.id === "dmc")!.archivos) {
  const p = join(DMC_DIR, a.archivo);
  if (sha(p) !== a.sha256) throw new Error(`DMC: ${a.archivo} no coincide con el SHA-256 del monitor`);
  verificado.push({ archivo: `dmc/${a.archivo}`, sha256: a.sha256 });
  const j = JSON.parse(readFileSync(p, "utf8")) as { 330007: { datosEstaciones: { datos: { momento: string; direccionDelVientoPromedio10Minutos?: string | number | null }[] } } };
  for (const x of j["330007"].datosEstaciones.datos) {
    const v = Number.parseFloat(String(x.direccionDelVientoPromedio10Minutos ?? ""));
    porT.set(Date.parse(`${String(x.momento).replace(" ", "T")}Z`), Number.isFinite(v) ? v : null);
  }
}
const dir10: (number | null)[] = [];
for (let t = INICIO; t < FIN; t += 900_000) dir10.push(porT.get(t) ?? null);
const difDir = feb.estacion.serie.windDirFrom.slice(0, (SELLADO_FIN - SELLADO) / HOUR).filter((v, h) => (v ?? null) !== dir10[(SELLADO - INICIO) / 900_000 + h * 4]).length;
if (difDir) throw new Error(`La dirección DMC de 10 min difiere de la serie horaria del monitor en ${difDir} horas`);

// ---------------------------------------------------------------- ERA5 / ERA5-Land
type Json = { latitude: number; longitude: number; elevation: number; hourly: { time: string[]; temperature_2m: (number | null)[]; relative_humidity_2m: (number | null)[]; wind_speed_10m?: (number | null)[]; wind_direction_10m?: (number | null)[]; wind_gusts_10m?: (number | null)[] } };
const elevaciones: Record<string, number> = {};
function extender(nodes: Nodo[], rel: string, viento: boolean): { antes: Nodo[]; despues: Nodo[] } {
  const data = JSON.parse(abrir(rel)) as Json[];
  const ini = data[0]!.hourly.time.indexOf("2024-01-26T00:00");
  const off = data[0]!.hourly.time.indexOf("2024-01-31T00:00");
  if (ini < 0 || off - ini !== HORAS) throw new Error(`${rel}: ventana inesperada`);
  const post = data[0]!.hourly.time.indexOf("2024-02-06T00:00");
  if (post < 0 || data[0]!.hourly.time.length - post < HORAS_POST) throw new Error(`${rel}: falta el 6 de febrero`);
  const pares = nodes.map((n) => {
    const [la, lo] = n.id.split(",").map(Number) as [number, number];
    const hit = data.find(
      (x) =>
        Math.abs(x.latitude - la) < 0.05 && Math.abs(x.longitude - lo) < 0.05 &&
        n.tempC.every((v, i) => igual(v, x.hourly.temperature_2m[off + i]) && igual(n.rh[i], x.hourly.relative_humidity_2m[off + i], 0.51) && (!viento || igual(n.windKmh?.[i], x.hourly.wind_speed_10m?.[off + i]))),
    );
    if (!hit) throw new Error(`${rel}: ninguna realización coincide con la serie sellada del nodo ${n.id}`);
    elevaciones[`${viento ? "era5" : "era5land"}:${n.id}`] = hit.elevation;
    const nodo = (desde: number, len: number): Nodo => {
      const tramo = (a: (number | null)[] | undefined, k: number) => Array.from({ length: len }, (_, i) => r(a?.[desde + i], k));
      const out: Nodo = { id: n.id, tempC: tramo(hit.hourly.temperature_2m, 1), rh: tramo(hit.hourly.relative_humidity_2m, 0) };
      if (viento) {
        out.windKmh = tramo(hit.hourly.wind_speed_10m, 1);
        out.windDirFrom = tramo(hit.hourly.wind_direction_10m, 0);
        out.gustKmh = tramo(hit.hourly.wind_gusts_10m, 1);
      }
      return out;
    };
    return [nodo(ini, HORAS), nodo(post, HORAS_POST)] as const;
  });
  return { antes: pares.map((p) => p[0]), despues: pares.map((p) => p[1]) };
}
const era5 = extender(narr.meteo.era5, "fuentes/era5_v301_20240126_20240206.json", true);
const era5land = extender(narr.meteo.era5land, "fuentes/era5land_v301_20240126_20240206.json", false);

// ---------------------------------------------------------------- Grupos temporales FIRMS
const firms = JSON.parse(abrir("datos/capa_detecciones_firms.geojson", join(DIR, "D"), SD)) as { features: { properties: { cluster_id: string; time_utc: string; longitude: number; latitude: number; en_perimetro_final: boolean } }[] };
const frame = (JSON.parse(readFileSync(join(ROOT, "data/monitor/feb2024.json"), "utf8")) as { grid: { frame: [number, number, number, number] } }).grid.frame;
const g = new Map<string, { id: string; desde: number; hasta: number; n: number; enEncuadre: number; enPerimetro: number; lon: number; lat: number }>();
for (const f of firms.features) {
  const p = f.properties;
  const t = Date.parse(p.time_utc);
  const x = g.get(p.cluster_id) ?? { id: p.cluster_id, desde: t, hasta: t, n: 0, enEncuadre: 0, enPerimetro: 0, lon: 0, lat: 0 };
  x.desde = Math.min(x.desde, t);
  x.hasta = Math.max(x.hasta, t);
  x.n++;
  if (p.longitude >= frame[0] && p.longitude <= frame[2] && p.latitude >= frame[1] && p.latitude <= frame[3]) x.enEncuadre++;
  if (p.en_perimetro_final) x.enPerimetro++;
  x.lon += p.longitude;
  x.lat += p.latitude;
  g.set(p.cluster_id, x);
}
const grupos = [...g.values()].map((x) => ({ ...x, lon: r(x.lon / x.n, 4)!, lat: r(x.lat / x.n, 4)! })).sort((a, b) => a.desde - b.desde || a.id.localeCompare(b.id));
if (firms.features.length !== 519 || grupos.length !== 54) throw new Error(`FIRMS: ${firms.features.length} detecciones y ${grupos.length} grupos (se esperaban 519 y 54)`);

const out = {
  meta: { inicio: "2024-01-26T00:00Z", hasta: "2024-01-31T00:00Z", horas: HORAS, finSellado: "2024-02-06T00:00Z", fin: "2024-02-06T23:00Z", horasPost: HORAS_POST, elevaciones, fuentes: verificado },
  dmc15, dir10, era5: era5.antes, era5land: era5land.antes, post: { dmc15: dmc15Post, era5: era5.despues, era5land: era5land.despues }, grupos,
};
writeFileSync(join(ROOT, "data/monitor/previa.json"), JSON.stringify(out));
console.log(`previa: ${dmc15.tempC.length}+${dmc15Post.tempC.length} muestras DMC, ${era5.antes.length} nodos ERA5, ${era5land.antes.length} ERA5-Land, ${grupos.length} grupos FIRMS`);
