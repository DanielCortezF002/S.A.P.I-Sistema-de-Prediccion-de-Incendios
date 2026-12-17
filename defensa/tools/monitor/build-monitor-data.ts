/**
 * Construye data/monitor/feb2024.json para el tercer monitor territorial.
 *
 * Solo lectura sobre las fuentes (rutas locales fuera del repo, con SHA-256).
 * No interpola ni rellena: lo que no existe queda en `null`.
 *
 *   node tools/monitor/build-monitor-data.ts
 *
 * Variables opcionales: SAPI_DMC_DIR, SAPI_FIRMS_CSV, SAPI_ERA5_JSON.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assign, buildRiskCells } from "../../shared/geo/geo-core.ts";
import type { GridConstants } from "../../shared/geo/geo-core.ts";
import { ROOT, sha256File, stableJson, writeFileEnsured } from "../lib/util.ts";

const DMC_DIR = process.env.SAPI_DMC_DIR ?? "D:/SAPI-operational-canonical/data/raw";
const FIRMS_CSV =
  process.env.SAPI_FIRMS_CSV ??
  "D:/SAPI-operational-canonical/data/processed/nasa_firms_2021-08-30_2026-08-30.csv";
const ERA5_JSON =
  process.env.SAPI_ERA5_JSON ??
  "C:/SAPI-EXPERIMENTAL/ML03-PILOTO-20261204/raw/era5land_openmeteo/era5_grid_20240131_20240206.json";

const START = Date.UTC(2024, 0, 31, 0, 0);
const END = Date.UTC(2024, 1, 6, 0, 0);
const STEP = 3_600_000;
const N = (END - START) / STEP + 1; // 145 pasos horarios

/** Constantes de la grilla (data/snapshots/risk/sapi-risk-cells.json). */
const GRID: GridConstants = { BASE_LON: -71.58, BASE_LAT: -33.14, COLS: 10, ROWS: 5, STEP_LON: 0.0411, STEP_LAT: 0.035 };
/** Encuadre de la cartografía OSM local: [oeste, sur, este, norte]. */
const FRAME = [-71.68, -33.19, -71.1, -32.92] as const;

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + "Z";
const num = (s: unknown): number | null => {
  if (typeof s !== "string") return null;
  const m = /-?\d+(\.\d+)?/.exec(s);
  return m ? Number(m[0]) : null;
};

// ---------------------------------------------------------------- DMC 330007
type DmcRow = Record<string, string | null>;
const dmcFiles = ["dmc_historico_330007_2024-01.json", "dmc_historico_330007_2024-02.json"];
const dmcRows: DmcRow[] = [];
let station: Record<string, string | number> = {};
for (const f of dmcFiles) {
  const j = JSON.parse(readFileSync(join(DMC_DIR, f), "utf8")) as { 330007: { datosEstaciones: { estacion: typeof station; datos: DmcRow[] } } };
  station = j["330007"].datosEstaciones.estacion;
  dmcRows.push(...j["330007"].datosEstaciones.datos);
}
const dmcByT = new Map<number, DmcRow>();
for (const r of dmcRows) dmcByT.set(Date.parse(`${String(r.momento).replace(" ", "T")}Z`), r);

const KT = 1.852;
const st = { tempC: [] as (number | null)[], rh: [] as (number | null)[], windKmh: [] as (number | null)[], windDirFrom: [] as (number | null)[] };
for (let i = 0; i < N; i++) {
  const r = dmcByT.get(START + i * STEP);
  const kt = num(r?.fuerzaDelVientoPromedio10Minutos ?? null);
  st.tempC.push(num(r?.temperatura ?? null));
  st.rh.push(num(r?.humedadRelativa ?? null));
  st.windKmh.push(kt === null ? null : Math.round(kt * KT * 10) / 10);
  st.windDirFrom.push(num(r?.direccionDelVientoPromedio10Minutos ?? null));
}
const miss = (a: (number | null)[]) => a.filter((x) => x === null).length;

// ------------------------------------------------------------------- ERA5
type EraPoint = { latitude: number; longitude: number; hourly: Record<string, (number | null)[]> };
const era = JSON.parse(readFileSync(ERA5_JSON, "utf8")) as EraPoint[];
const nodeMap = new Map<string, EraPoint>();
for (const p of era) {
  const k = `${p.latitude}|${p.longitude}`;
  const prev = nodeMap.get(k);
  // El viento y las ráfagas son idénticos entre las entradas de un mismo nodo (comprobado abajo).
  if (prev) {
    const a = prev.hourly.wind_speed_10m;
    const b = p.hourly.wind_speed_10m;
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`viento distinto dentro del nodo ${k}`);
  } else nodeMap.set(k, p);
}
const eraTimes = (era[0]!.hourly.time as unknown as string[]).map((s) => Date.parse(`${s}:00Z`));
const eraIdx = (ms: number) => eraTimes.indexOf(ms);
const nodes = [...nodeMap.values()]
  .sort((a, b) => b.latitude - a.latitude || a.longitude - b.longitude)
  .map((p, i) => {
    const pick = (v: string) => Array.from({ length: N }, (_, k) => { const ix = eraIdx(START + k * STEP); return ix < 0 ? null : (p.hourly[v]![ix] ?? null); });
    return { id: `E${i + 1}`, lat: p.latitude, lon: p.longitude, windKmh: pick("wind_speed_10m"), windDirFrom: pick("wind_direction_10m"), gustKmh: pick("wind_gusts_10m") };
  });

// Comprobación de la convención de dirección: DMC contra el nodo ERA5 más cercano a la estación.
const sLat = Number(station.latitud);
const sLon = Number(station.longitud);
const near = nodes.reduce((a, b) => (Math.hypot(a.lat - sLat, a.lon - sLon) <= Math.hypot(b.lat - sLat, b.lon - sLon) ? a : b));
const circ = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const diffs: number[] = [];
const diffsRev: number[] = [];
for (let i = 0; i < N; i++) {
  const a = st.windDirFrom[i]; const b = near.windDirFrom[i]; const w = st.windKmh[i];
  if (a != null && b != null && w != null && w >= 8) { diffs.push(circ(a, b)); diffsRev.push(circ((a + 180) % 360, b)); }
}
const mean = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);

// ------------------------------------------------------------------ FIRMS
const lines = readFileSync(FIRMS_CSV, "utf8").split(/\r?\n/);
const head = lines[0]!.split(",");
const col = (n: string) => head.indexOf(n);
const cells = buildRiskCells(GRID);
type Hit = { t: string; lat: number; lon: number; frp: number | null; conf: string; sat: string; dn: string; cell: string | null };
const firms: Hit[] = [];
let inWindow = 0;
const outside: { lat: number; lon: number }[] = [];
for (const ln of lines.slice(1)) {
  if (!ln) continue;
  const c = ln.split(",");
  const d = c[col("acq_date")]!;
  if (d < "2024-01-31" || d > "2024-02-06") continue;
  const tm = c[col("acq_time")]!.padStart(4, "0");
  const ms = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), +tm.slice(0, 2), +tm.slice(2, 4));
  if (ms < START || ms >= END) continue;
  inWindow++;
  const lat = Number(c[col("latitude")]); const lon = Number(c[col("longitude")]);
  if (lon < FRAME[0] || lon > FRAME[2] || lat < FRAME[1] || lat > FRAME[3]) {
    outside.push({ lat, lon });
    continue;
  }
  const frp = Number(c[col("frp")]);
  firms.push({ t: iso(ms), lat, lon, frp: Number.isFinite(frp) ? frp : null, conf: c[col("confidence")]!, sat: c[col("satellite")]!, dn: c[col("daynight")]!, cell: assign(cells, lat, lon) });
}
firms.sort((a, b) => a.t.localeCompare(b.t));

// Cobertura de los focos respecto de la grilla y del encuadre (conteos, sin juicio sobre el incendio).
const gridS = GRID.BASE_LAT;
const surGrilla = firms.filter((f) => f.lat < gridS).length;
const lado = (o: { lat: number; lon: number }) => {
  const ns = o.lat < FRAME[1] ? "sur" : o.lat > FRAME[3] ? "nor" : "";
  const ew = o.lon < FRAME[0] ? "oeste" : o.lon > FRAME[2] ? "este" : "";
  if (ns && ew) return `${ns}${ew}`; // noreste, noroeste, sureste, suroeste
  return ns ? (ns === "nor" ? "norte" : "sur") : ew;
};
const porLado: Record<string, number> = {};
for (const o of outside) porLado[lado(o)] = (porLado[lado(o)] ?? 0) + 1;
const dist = (o: { lat: number; lon: number }) => Math.max(FRAME[1] - o.lat, o.lat - FRAME[3], FRAME[0] - o.lon, o.lon - FRAME[2], 0);
const santiago = outside.filter((o) => o.lat >= -33.7 && o.lat <= -33.3 && o.lon >= -70.95 && o.lon <= -70.4).length;
const nodeBox = { oeste: Math.min(...nodes.map((n) => n.lon)), este: Math.max(...nodes.map((n) => n.lon)), sur: Math.min(...nodes.map((n) => n.lat)), norte: Math.max(...nodes.map((n) => n.lat)) };
const ML03 = "C:/SAPI-EXPERIMENTAL/ML03-PILOTO-20261204";

const out = {
  meta: {
    id: "monitor-feb2024",
    titulo: "Monitor territorial histórico · megaincendio de febrero de 2024 · Región de Valparaíso",
    ventana: { inicio: iso(START), fin: iso(END), pasoHoras: 1, pasos: N },
    zonaHoraria: { local: "America/Santiago", offsetHoras: -3, nota: "Horario de verano vigente en febrero de 2024 (UTC−3). Todos los datos del monitor están en UTC." },
    generado_por: "tools/monitor/build-monitor-data.ts",
    fuentes: [
      { id: "dmc", nombre: "DMC · estación 330007 Rodelillo", clase: "observado", archivos: dmcFiles.map((f) => ({ archivo: f, sha256: sha256File(join(DMC_DIR, f)) })),
        nota: "Datos de 2024 re-descargados en 2026 (fechaCreacion 2026-09); la publicación efectiva en 2024 no está acreditada. Se usa el valor de las HH:00 UTC; viento = promedio de 10 minutos en nudos convertido a km/h." },
      { id: "firms", nombre: "NASA FIRMS · VIIRS S-NPP (producto estándar SP)", clase: "observado", archivos: [{ archivo: "nasa_firms_2021-08-30_2026-08-30.csv", sha256: sha256File(FIRMS_CSV) }],
        nota: "Producto estándar reprocesado (SP), no tiempo casi real. Una detección térmica no es una ignición ni un perímetro." },
      { id: "era5", nombre: "ERA5 (Open-Meteo) · viento 10 m", clase: "reprocesado", archivos: [{ archivo: "era5_grid_20240131_20240206.json", sha256: sha256File(ERA5_JSON) }],
        nota: "Reanálisis en rejilla de 0,25° (≈28 km): solo 4 nodos distintos sobre la zona. Es resolución gruesa; no representa el viento local en laderas ni quebradas." },
      { id: "osm", nombre: "OpenStreetMap · cartografía base local", clase: "base", archivos: [{ archivo: "public/cartografia/valparaiso-osm.json", sha256: sha256File(join(ROOT, "public/cartografia/valparaiso-osm.json")) }], nota: "ODbL 1.0 · solo fondo cartográfico." },
    ],
    convenciones: {
      rafagas: {
        fuente: "ERA5 estándar 0,25° (Open-Meteo archive-api, models=era5), reprocesado; en el mapa y el panel se rotula «ERA5» y está interpolado dentro del recuadro de los 4 nodos y extendido al borde fuera de él.",
        dmc: `Sin ráfagas: los campos *MinutosMax de la estación están vacíos (${dmcRows.filter((r) => r.fuerzaDelViento10MinutosMax || r.fuerzaDelViento02MinutosMax).length} de ${dmcRows.length} filas con valor).`,
        era5Land: "Nulas en los 30 puntos del archivo ERA5-Land.",
        procedenciaEra5: [
          { archivo: `${ML03}/manifest_acquisition.json`, sha256: sha256File(`${ML03}/manifest_acquisition.json`) },
          { archivo: `${ML03}/FREEZE_MANIFEST.json`, sha256: sha256File(`${ML03}/FREEZE_MANIFEST.json`) },
        ],
      },
      recuadroNodosERA5: nodeBox,
      viento: "Dirección meteorológica «desde donde sopla» (FROM), grados desde el norte en sentido horario. Rapidez a 10 m en km/h.",
      verificacionDireccion: {
        descripcion: "Diferencia angular media entre la dirección DMC y la del nodo ERA5 más cercano, con viento DMC ≥ 8 km/h; y la misma diferencia invirtiendo 180° la dirección DMC.",
        nodoERA5: near.id, muestras: diffs.length, difMediaGrados: mean(diffs), difMediaInvertidaGrados: mean(diffsRev),
        estado: "consistencia entre dos fuentes; no es una verificación contra el manual de la DMC",
      },
    },
    cobertura: {
      dmcFaltantes: { tempC: miss(st.tempC), rh: miss(st.rh), windKmh: miss(st.windKmh), windDirFrom: miss(st.windDirFrom), de: N },
      era5Faltantes: nodes.map((n) => ({ nodo: n.id, viento: miss(n.windKmh) })),
      firms: {
        enVentana: inWindow, dentroDelEncuadre: firms.length, fueraDelEncuadre: inWindow - firms.length, dentroDeLaGrilla: firms.filter((f) => f.cell).length,
        alSurDeLaGrilla: surGrilla, fueraDeLaGrillaDentroDelEncuadre: firms.length - firms.filter((f) => f.cell).length,
        confianzaBaja: firms.filter((f) => f.conf === "l").length,
        fueraDelEncuadrePorLado: porLado,
        fueraDelEncuadreRango: { latMin: Math.min(...outside.map((o) => o.lat)), latMax: Math.max(...outside.map((o) => o.lat)), lonMin: Math.min(...outside.map((o) => o.lon)), lonMax: Math.max(...outside.map((o) => o.lon)) },
        fueraDelEncuadreADenosDe02Grados: outside.filter((o) => dist(o) < 0.2).length,
        fueraDelEncuadreCajaSantiagoAprox: santiago,
        nota: `Las ${outside.length} detecciones fuera del encuadre no se dibujan y no se evaluó si pertenecen al complejo de Valparaíso: ${outside.filter((o) => dist(o) < 0.2).length} están a menos de 0,2° del borde y el resto llega hasta lat ${Math.min(...outside.map((o) => o.lat)).toFixed(2)}..${Math.max(...outside.map((o) => o.lat)).toFixed(2)}, lon ${Math.min(...outside.map((o) => o.lon)).toFixed(2)}..${Math.max(...outside.map((o) => o.lon)).toFixed(2)} (${santiago} en la caja aproximada de Santiago: lat −33,7..−33,3, lon −70,95..−70,4).`,
      },
    },
  },
  grid: { constants: GRID, frame: FRAME },
  estacion: { codigo: String(station.codigoNacional), nombre: String(station.nombreEstacion), lat: sLat, lon: sLon, alturaM: Number(station.altura), serie: st },
  era5: { nodos: nodes },
  firms,
  eventos: [
    { id: "t0-banda", tipo: "reportado", desde: "2024-02-02T14:56Z", hasta: "2024-02-02T15:31Z", etiqueta: "Inicio reportado (banda 11:56–12:31 local)",
      fuente: "Informe de defensa v3.1 §7.3: horas de prensa por foco; la bitácora de CONAF tuvo puntos editados. No equivale a ignición ni a primera detección FIRMS." },
    { id: "t0-ref", tipo: "reportado", desde: "2024-02-02T15:05Z", hasta: "2024-02-02T15:05Z", etiqueta: "Referencia municipal 12:05 local",
      fuente: "Informe de defensa v3.1 §7.3: reportada por la Municipalidad de Viña del Mar ante la Comisión de la Cámara; la cita no pudo releerse (HTTP 403)." },
    { id: "goes-primera", tipo: "verificado", desde: "2024-02-02T15:10Z", hasta: "2024-02-02T15:10Z", etiqueta: "Primera detección GOES-16 (15:10:21 UTC)",
      fuente: "Recalculada en el dataset de reproducción de la Operación 06 (datos/detecciones_goes.csv, SHA-256 739e71d1…cded5a, clase V). Es una observación satelital, no la ignición; cae al sur del encuadre y el monitor no carga GOES." },
  ],
};

// Lugares OSM (solo referencia de orientación): se extraen de la cartografía local.
const osm = JSON.parse(readFileSync(join(ROOT, "public/cartografia/valparaiso-osm.json"), "utf8")) as { features: { properties: { kind: string; name?: string }; geometry: { coordinates: [number, number] } }[] };
const placesOut = osm.features.filter((f) => f.properties.kind === "place" && f.properties.name).map((f) => ({ name: f.properties.name!, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
writeFileEnsured(join(ROOT, "data/monitor/places.json"), stableJson(placesOut));

const path = join(ROOT, "data/monitor/feb2024.json");
writeFileEnsured(path, stableJson(out));
console.log(`escrito ${path}`);
console.log(JSON.stringify({ pasos: N, firms: out.meta.cobertura.firms, dmcFaltantes: out.meta.cobertura.dmcFaltantes, verificacionDireccion: out.meta.convenciones.verificacionDireccion, nodos: nodes.map((n) => [n.id, n.lat, n.lon]) }));
