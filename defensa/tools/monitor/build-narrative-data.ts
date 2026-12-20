/**
 * Construye los datos narrativos del monitor (Operación 07 · Bloque 01) a partir del
 * contrato de Reserve A: C:\SAPI-COORDINACION\OPERACIONES\DEFENSA-FINAL\OPERACION-07\RECONSTRUCCION-NARRATIVA-2024-02
 *
 *   node tools/monitor/build-narrative-data.ts
 *
 * Salidas: data/monitor/narrativa.json, data/monitor/perimetro.json, data/monitor/afectacion.json.
 * Solo lectura sobre el contrato. No se inventa resolución temporal: las series conservan su paso
 * original (DMC 15 min, ERA5/ERA5-Land horario). El perímetro EMSR715 es posterior al evento
 * y se dibuja tal cual (simplificado solo para visualización; las superficies salen del contrato).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildRiskCells, assign } from "../../shared/geo/geo-core.ts";
import type { GridConstants } from "../../shared/geo/geo-core.ts";
import { extId, extensionIndex, hourlyHistogram, nearestPlace, parseT, timebase } from "../../apps/monitor/model.ts";
import type { MonitorData } from "../../apps/monitor/model.ts";
import { ROOT, sha256File, stableJson, writeFileEnsured } from "../lib/util.ts";
import { utmToLonLat } from "./utm.ts";

const CONTRATO = process.env.SAPI_NARRATIVA_DIR ?? "C:/SAPI-COORDINACION/OPERACIONES/DEFENSA-FINAL/OPERACION-07/RECONSTRUCCION-NARRATIVA-2024-02";
const DATOS = join(CONTRATO, "datos");
const GRID: GridConstants = { BASE_LON: -71.58, BASE_LAT: -33.14, COLS: 10, ROWS: 5, STEP_LON: 0.0411, STEP_LAT: 0.035 };
const START = Date.UTC(2024, 0, 31, 0, 0);
const HOUR = 3_600_000;

// ------------------------------------------------------------------ CSV
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cur);
      cur = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else cur += c;
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    rows.push(row);
  }
  const head = rows.shift()!;
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}
const readCsv = (f: string) => parseCsv(readFileSync(join(DATOS, f), "utf8"));
const num = (s: string | undefined): number | null => (s === undefined || s.trim() === "" ? null : Number(s));
const r1 = (x: number | null, k = 1) => (x === null ? null : Number(x.toFixed(k)));
const ms = (s: string) => Date.parse(s.replace(" ", "T").replace("+00:00", "Z"));
const iso = (t: number) => new Date(t).toISOString().slice(0, 16) + "Z";

const feb = JSON.parse(readFileSync(join(ROOT, "data/monitor/feb2024.json"), "utf8")) as MonitorData;
const places = JSON.parse(readFileSync(join(ROOT, "data/monitor/places.json"), "utf8")) as { name: string; lon: number; lat: number }[];
const tb = timebase(feb);

// ------------------------------------------------------- Meteorología
const dmcRows = readCsv("meteo_dmc_15min.csv");
const dmc15 = {
  inicio: iso(START),
  pasoMin: 15,
  n: dmcRows.length,
  tempC: [] as (number | null)[],
  rh: [] as (number | null)[],
  windKmh: [] as (number | null)[],
  wind10Kmh: [] as (number | null)[],
  windDirFrom: [] as (number | null)[],
};
dmcRows.forEach((r, i) => {
  if (ms(r.time_utc!) !== START + i * 15 * 60_000) throw new Error(`DMC 15 min no contiguo en la fila ${i}`);
  dmc15.tempC.push(r1(num(r.temp_c)));
  dmc15.rh.push(r1(num(r.rh_pct), 0));
  dmc15.windKmh.push(r1(num(r.wind_kmh)));
  dmc15.wind10Kmh.push(r1(num(r.wind_10min_kmh), 4));
  dmc15.windDirFrom.push(r1(num(r.wind_dir_deg), 0));
});

// Consistencia con la serie horaria del monitor (misma estación, mismas HH:00).
const cmp = { tempC: { comparables: 0, difieren: 0 }, rh: { comparables: 0, difieren: 0 }, windKmh: { comparables: 0, difieren: 0 } };
for (let h = 0; h < Math.floor(dmc15.n / 4); h++) {
  const pares: [keyof typeof cmp, number | null | undefined, number | null | undefined][] = [
    ["tempC", dmc15.tempC[h * 4], feb.estacion.serie.tempC[h]],
    ["rh", dmc15.rh[h * 4], feb.estacion.serie.rh[h]],
    ["windKmh", dmc15.windKmh[h * 4], feb.estacion.serie.windKmh[h]],
  ];
  for (const [k, a, b] of pares) {
    if (a === null || a === undefined || b === null || b === undefined) continue;
    cmp[k].comparables++;
    if (Math.abs(a - b) > 0.11) cmp[k].difieren++;
  }
}

function hourlyNodes(file: string, withWind: boolean) {
  const rows = readCsv(file);
  const byNode = new Map<string, { id: string; lat: number; lon: number; tempC: (number | null)[]; rh: (number | null)[]; windKmh: (number | null)[]; windDirFrom: (number | null)[]; gustKmh: (number | null)[]; n: number }>();
  for (const r of rows) {
    const id = r.node!;
    let o = byNode.get(id);
    if (!o) {
      o = { id, lat: Number(r.lat), lon: Number(r.lon), tempC: [], rh: [], windKmh: [], windDirFrom: [], gustKmh: [], n: 0 };
      byNode.set(id, o);
    }
    const idx = (ms(r.time_utc!) - START) / HOUR;
    if (idx !== o.n) throw new Error(`${file}: serie no contigua en ${id} (${idx} ≠ ${o.n})`);
    o.n++;
    o.tempC.push(r1(num(r.temp_c)));
    o.rh.push(r1(num(r.rh_pct), 0));
    o.windKmh.push(withWind ? r1(num(r.wind_kmh)) : null);
    o.windDirFrom.push(withWind ? r1(num(r.wind_dir_deg), 0) : null);
    o.gustKmh.push(withWind ? r1(num(r.gust_kmh)) : null);
  }
  return [...byNode.values()].map(({ id, lat, lon, tempC, rh, windKmh, windDirFrom, gustKmh }) => ({
    id, lat, lon, tempC, rh, ...(withWind ? { windKmh, windDirFrom, gustKmh } : {}),
  }));
}
// Base temporal de cada reanálisis, leída de su propio CSV (no se hereda de la del DMC).
const inicioDe = (file: string) => iso(Math.min(...readCsv(file).map((r) => ms(r.time_utc!))));
const inicio = { era5: inicioDe("meteo_era5_horario.csv"), era5land: inicioDe("meteo_era5land_horario.csv") };
const era5 = hourlyNodes("meteo_era5_horario.csv", true);
const era5land = hourlyNodes("meteo_era5land_horario.csv", false);
const noaaRows = readCsv("meteo_noaa_isd.csv");
const noaa = [...new Set(noaaRows.map((r) => r.node))].map((id) => {
  const rs = noaaRows.filter((r) => r.node === id);
  return { id: id!, lat: Number(rs[0]!.lat), lon: Number(rs[0]!.lon), registros: rs.length, soloViento: true };
});

// ---------------------------------------------------- Celdas y superficies
const cov = new Map(readCsv("cobertura_nodos_por_celda_v2.1.csv").map((r) => [r.cell_id!, r]));
const LAND_KEYS = ["nat_24-Heterogeneous agricultural areas_ha", "nat_31-Forests_ha", "nat_311-Broad-leaved forest_ha", "nat_32-Shrub and/or herbaceous vegetation association_ha", "nat_411-Inland marshes_ha", "nat_998-Other_ha"] as const;
const LAND_NAME: Record<string, string> = {
  "nat_24-Heterogeneous agricultural areas_ha": "Áreas agrícolas heterogéneas",
  "nat_31-Forests_ha": "Bosques",
  "nat_311-Broad-leaved forest_ha": "Bosque de hoja ancha",
  "nat_32-Shrub and/or herbaceous vegetation association_ha": "Matorral y vegetación herbácea",
  "nat_411-Inland marshes_ha": "Humedales interiores",
  "nat_998-Other_ha": "Otros",
};
const WC_NAME: Record<string, string> = { tree_cover: "Arbolado", shrubland: "Matorral", grassland: "Pastizal", cropland: "Cultivos", built_up: "Edificado", bare_sparse: "Suelo desnudo o escaso", water: "Agua", wetland: "Humedal" };
// Los ids de nodo del CSV de cobertura («-33.00000,-71.25000») no coinciden en formato con los de las series («-33.0,-71.25»):
// se resuelven por coordenadas (tolerancia 1e-4°) para que cada celda lea de verdad su nodo.
const nodeRef = (r: Record<string, string> | undefined, k: string) => {
  if (!r || !r[`${k}_nodo`]) return null;
  const raw = r[`${k}_nodo`]!;
  const [la, lo] = raw.split(",").map(Number) as [number, number];
  const pool = k === "ERA5" ? era5 : k === "ERA5-Land" ? era5land : [];
  const hit = pool.find((n) => Math.abs(n.lat - la) < 1e-4 && Math.abs(n.lon - lo) < 1e-4);
  if (pool.length && !hit) throw new Error(`Nodo ${raw} (${k}) sin serie`);
  return { nodo: hit ? hit.id : raw, nodoContrato: raw, km: Number(r[`${k}_dist_km`]) };
};

const normId = (id: string): string => {
  const m = /^EXT-r(-?\d+)c(-?\d+)$/.exec(id);
  return m ? extId(Number(m[1]), Number(m[2])) : id;
};
// Semáforo por celda y fuente (V2.1 de Reserve A): resumen de la ventana con sus umbrales (> y <) y ambas series de viento; el semáforo V3 no los usa.
const semRows = readCsv("semaforo_por_celda_v2.1.csv");
const semaforoDe = (id: string) => {
  const o: Record<string, unknown> = {};
  for (const r of semRows.filter((x) => x.cell_id === id)) {
    const k = r.fuente === "DMC" ? "dmc" : r.fuente === "ERA5" ? "era5" : "era5land";
    o[k] = { nodo: r.nodo, distanciaKm: Number(r.distancia_km), evaluables: Number(r.criterios_evaluables), rojo: Number(r.n_rojo), ambarInst: Number(r.n_ambar_inst), ambar10min: r.n_ambar_10min === "" ? null : Number(r.n_ambar_10min), verde: Number(r.n_verde), gris: Number(r.n_gris), estado: r.estado_resumen, estacionFisica: r.celda_fisica_estacion === "True", nota: r.nota };
  }
  return o;
};
// Columnas nat_* por celda: adenda V2.3 (incluida en el sello V2.5 vigente); las tablas se comprueban además contra su manifiesto.
const adendaFuentes = ["datos/superficie_por_celda_v2.3.csv", "datos/superficie_ext_v2.3.csv", "MANIFIESTO-ADENDA-V2.3.json"].map((archivo) => {
  const sha = sha256File(join(CONTRATO, archivo));
  // Su SHA-256 se verifica abajo contra SHA256SUMS-V2.5 junto con el resto del conjunto.
  return { archivo, sha256: sha };
});
const adenda = JSON.parse(readFileSync(join(CONTRATO, "MANIFIESTO-ADENDA-V2.3.json"), "utf8")) as { schema: string; matriz_mas_ext: { capa_completa_ha: number; dentro_del_perimetro_ha: number; perimetro_ha: number }; celdas_con_diferencia: { cell_id: string; capa_completa_ha: number; dentro_ha: number; del_ha: number }[] };
const nat23 = new Map([...readCsv("superficie_por_celda_v2.3.csv"), ...readCsv("superficie_ext_v2.3.csv")].map((r) => [r.cell_id!, r]));
const sellado = [...readCsv("superficie_por_celda.csv"), ...readCsv("superficie_ext.csv")];
const colDentro = (k: string) => k.replace("nat_", "nat_dentro_");
const colCompleta = (k: string) => k.replace("nat_", "nat_capa_completa_");
{
  let dentro = 0;
  let completa = 0;
  const difieren: string[] = [];
  for (const r of sellado) {
    const n = nat23.get(r.cell_id!);
    if (!n) throw new Error(`Adenda V2.3 sin la celda ${r.cell_id}`);
    const del = num(r.emsr715_del_ha) ?? 0;
    const d = LAND_KEYS.reduce((a, k) => a + (num(n[colDentro(k)]) ?? 0), 0);
    const c = LAND_KEYS.reduce((a, k) => a + (num(n[colCompleta(k)]) ?? 0), 0);
    if (Math.abs((num(n.del_ha) ?? 0) - del) > 0.01) throw new Error(`Adenda V2.3: del_ha de ${r.cell_id} difiere del sello V2.2`);
    if (d > del + 0.1) throw new Error(`Adenda V2.3: ${r.cell_id} dentro del perímetro excede lo quemado`);
    if (Math.abs(c - LAND_KEYS.reduce((a, k) => a + (num(r[k]) ?? 0), 0)) > 0.1) throw new Error(`Adenda V2.3: capa completa de ${r.cell_id} ≠ V2.2`);
    dentro += d;
    completa += c;
    if (c - d > 0.5) difieren.push(r.cell_id!);
  }
  if (nat23.size !== sellado.length) throw new Error("Adenda V2.3: número de celdas distinto");
  const m = adenda.matriz_mas_ext;
  if (Math.abs(dentro - m.dentro_del_perimetro_ha) > 0.05 || Math.abs(dentro - m.perimetro_ha) > 0.05 || Math.abs(completa - m.capa_completa_ha) > 0.05) throw new Error(`Adenda V2.3: totales ${dentro.toFixed(2)}/${completa.toFixed(2)} ≠ manifiesto`);
  if ([...difieren].sort().join() !== adenda.celdas_con_diferencia.map((x) => x.cell_id).sort().join()) throw new Error("Adenda V2.3: las celdas con diferencia no son las del manifiesto");
}
const celdas = sellado.map((r) => {
  const natR = nat23.get(r.cell_id!)!;
  const id = normId(r.cell_id!);
  const c = cov.get(r.cell_id!);
  return {
    id,
    idContrato: r.cell_id!,
    tipo: r.tipo as "matriz" | "extension",
    row: Number(r.row),
    col: Number(r.col),
    lat: Number(r.lat),
    lon: Number(r.lon),
    ha: { emsr715Del: r1(num(r.emsr715_del_ha), 2), emsr715Gra: r1(num(r.emsr715_gra_ha), 2) },
    usoCapaCompletaHa: r1(num(natR.nat_capa_completa_total_ha), 2) ?? 0,
    usoNatural: Object.fromEntries(LAND_KEYS.map((k) => [LAND_NAME[k]!, r1(num(natR[colDentro(k)]), 2) ?? 0]).filter(([, v]) => (v as number) > 0)),
    edificado: { danado: r1(num(r["built_Damaged_ha"]), 2) ?? 0, destruido: r1(num(r["built_Destroyed_ha"]), 2) ?? 0, posiblementeDanado: r1(num(r["built_Possibly damaged_ha"]), 2) ?? 0 },
    worldcover: Object.fromEntries(Object.keys(WC_NAME).map((k) => [WC_NAME[k]!, r1(num(r[`wc_${k}_ha`]), 1) ?? 0]).filter(([, v]) => (v as number) > 0)),
    nodos: { dmc: nodeRef(c, "DMC-330007"), noaa: nodeRef(c, "NOAA-ISD"), era5: nodeRef(c, "ERA5"), era5land: nodeRef(c, "ERA5-Land") },
    semaforo: semaforoDe(r.cell_id!),
    dano: { posible: 0, danado: 0, destruido: 0 },
    asentamientos: { n: 0, areaHa: 0 },
  };
});
const cellById = new Map(celdas.map((c) => [c.id, c]));
const vp = buildRiskCells(GRID);
const cellOf = (lon: number, lat: number): string | null => {
  const a = assign(vp, lat, lon);
  if (a) return a;
  const row = Math.floor((lat - GRID.BASE_LAT) / GRID.STEP_LAT);
  const col = Math.floor((lon - GRID.BASE_LON) / GRID.STEP_LON);
  const id = extId(row, col);
  return cellById.has(id) ? id : null;
};

// EMSN188 (UTM 19 S → lon/lat): puntos de daño y asentamientos.
// Equivalencia documentada de damage_gra (P08): dominio damage_grade_list de la GDB (1 posible daño, 2 dañado, 3 destruido),
// coherente con el Informe Técnico EMSN188, Tabla 4-1 (AOI01): 1.011 posible daño, 570 dañadas, 5.694 destruidas.
const GRADO: Record<number, "posible" | "danado" | "destruido"> = { 1: "posible", 2: "danado", 3: "destruido" };
const TABLA_4_1 = { posible: 1011, danado: 570, destruido: 5694 };
const eqContrato = (JSON.parse(readFileSync(join(DATOS, "emsn188_equivalencia_damage_gra.json"), "utf8")) as { equivalencia_verificada: Record<string, string> }).equivalencia_verificada;
const INGLES = { posible: "possible damage", danado: "damaged", destruido: "destroyed" } as const;
for (const [g, k] of Object.entries(GRADO)) if (eqContrato[g] !== INGLES[k]) throw new Error(`Equivalencia damage_gra ${g}: contrato «${eqContrato[g]}» ≠ monitor «${INGLES[k]}»`);
const pts = readCsv("emsn188_puntos_dano.csv");
for (const [g, k] of Object.entries(GRADO)) {
  const n = pts.filter((r) => Number(r.damage_gra) === Number(g)).length;
  if (n !== TABLA_4_1[k]) throw new Error(`damage_gra ${g}: ${n} puntos ≠ ${TABLA_4_1[k]} de la Tabla 4-1 (${k})`);
}
const puntos: number[] = [];
let ptsFuera = 0;
for (const r of pts) {
  const m = /POINT \(([-\d.]+) ([-\d.]+)\)/.exec(r.geometry_wkt!);
  if (!m) throw new Error("WKT de punto no reconocido");
  const [lon, lat] = utmToLonLat(Number(m[1]), Number(m[2]));
  const id = cellOf(lon, lat);
  const g = Number(r.damage_gra);
  if (!id) {
    ptsFuera++;
    continue;
  }
  cellById.get(id)!.dano[GRADO[g]!] += 1;
  puntos.push(Number(lon.toFixed(5)), Number(lat.toFixed(5)), g);
}
const asent = readCsv("emsn188_asentamientos.csv");
let asentFuera = 0;
for (const r of asent) {
  const nums = [...r.geometry_wkt!.matchAll(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g)];
  if (nums.length === 0) throw new Error("WKT de asentamiento vacío");
  let sx = 0;
  let sy = 0;
  for (const m of nums) {
    sx += Number(m[1]);
    sy += Number(m[2]);
  }
  const [lon, lat] = utmToLonLat(sx / nums.length, sy / nums.length);
  const id = cellOf(lon, lat);
  if (!id) {
    asentFuera++;
    continue;
  }
  const c = cellById.get(id)!;
  c.asentamientos.n += 1;
  c.asentamientos.areaHa += Number(r.SHAPE_Area) / 10_000;
}
for (const c of celdas) c.asentamientos.areaHa = Number(c.asentamientos.areaHa.toFixed(2));

// ------------------------------------------------------------ 30-30-30
const resumen = readCsv("resumen_30_30_30.csv").map((r) => ({
  fuente: r.source!, nodo: r.node || null, registros: Number(r.n_registros), tempOk: Number(r.n_temp_ok), rhOk: Number(r.n_rh_ok), windOk: Number(r.n_wind_ok), todosOk: Number(r.n_all_ok),
  tempMax: r1(num(r.temp_max)), rhMin: r1(num(r.rh_min), 0), windMax: r1(num(r.wind_max)),
}));
const soloTodos = resumen.filter((r) => r.todosOk > 0).length;
// Recuento propio con la definición inclusiva (T ≥ 30, HR ≤ 30, viento ≥ 30). Un 3/3 es un resultado legítimo:
// los textos se adaptan a él. Que el dataset histórico conserve sus resultados lo verifican las pruebas de regresión.
const triple = (t: number | null, h: number | null, v: number | null) => t !== null && h !== null && v !== null && t >= 30 && h <= 30 && v >= 30;
const triplesInclusivos =
  dmcRows.filter((r) => triple(num(r.temp_c), num(r.rh_pct), num(r.wind_10min_kmh))).length +
  readCsv("meteo_era5_horario.csv").filter((r) => triple(num(r.temp_c), num(r.rh_pct), num(r.wind_kmh))).length +
  readCsv("meteo_noaa_isd.csv").filter((r) => triple(num(r.temp_c), num(r.rh_pct), num(r.wind_kmh))).length;

const crit = (i: number) => {
  const t = dmc15.tempC[i] ?? null;
  const h = dmc15.rh[i] ?? null;
  const v = dmc15.wind10Kmh[i] ?? null;
  // Definición V3-01 de dirección: T ≥ 30, HR ≤ 30, viento (promedio 10 min) ≥ 30.
  return { t: t !== null && t >= 30, h: h !== null && h <= 30, v: v !== null && v >= 30 };
};
const firstIdx = (pred: (i: number) => boolean) => {
  for (let i = 0; i < dmc15.n; i++) if (pred(i)) return i;
  return -1;
};
const at15 = (i: number) => START + i * 15 * 60_000;
const iT = firstIdx((i) => crit(i).t);
const iH = firstIdx((i) => crit(i).h);
const iV = firstIdx((i) => crit(i).v);
const i2 = firstIdx((i) => Object.values(crit(i)).filter(Boolean).length >= 2);
const i3 = firstIdx((i) => Object.values(crit(i)).filter(Boolean).length === 3);
const n2 = Array.from({ length: dmc15.n }, (_, i) => i).filter((i) => Object.values(crit(i)).filter(Boolean).length >= 2).length;

// ------------------------------------------------------------ Fuentes
type EvC = { id: string; timestamp: string | null; descripcion?: string; geometria?: { coordinates: [number, number] } | null; fuente?: string; limitaciones?: string; clasificacion?: string; mostrar_en_interfaz?: boolean; n_detecciones_regionales?: number; n_detecciones_en_encuadre?: number; n_detecciones_en_perimetro?: number; conteo_por_celda_regional?: Record<string, number>; conteo_por_celda_encuadre?: Record<string, number>; conteo_por_celda_perimetro?: Record<string, number> };
const evContrato = JSON.parse(readFileSync(join(DATOS, "narrativa_eventos_v2.5.json"), "utf8")) as {
  eventos: EvC[];
  capas_finales: { registro_conaf: { nombre: string; superficie_ha: number; causa_general: string; fuente: string; limitaciones: string; geometria: { coordinates: [number, number] } }; perimetro_emsr715: { hectareas: number; adquisicion: string }; dano_emsn188: { equivalencia_codigo_etiqueta: Record<string, string>; equivalencia_fuente: string; dominio_4_niveles: string } };
  notas_territoriales: { celda_21: { rotulo: string; que_es: string; no_es: string } };
  CONFIRMADOS: { id: string; que: string; evidencia: string }[];
};
const evC = (id: string) => evContrato.eventos.find((e) => e.id === id)!;

// Sello del dataset: cada archivo V2.1 usado debe coincidir con SHA256SUMS-V2.5.txt de Reserve A. Si no, el build falla
// (SAPI_PERMITIR_SIN_SELLAR=1 lo permite y lo deja escrito en meta.sello como NO SELLADO).
const sums = new Map<string, string>();
for (const l of readFileSync(join(CONTRATO, "SHA256SUMS-V2.5.txt"), "utf8").split(/\r?\n/)) {
  const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(l.trim());
  if (m) sums.set(m[2]!.split("\\").join("/"), m[1]!);
}
const sello: { archivo: string; esperado: string | null; real: string; ok: boolean }[] = [];
const archivosContrato = ["meteo_dmc_15min.csv", "meteo_era5_horario.csv", "meteo_era5land_horario.csv", "meteo_noaa_isd.csv", "resumen_30_30_30.csv", "cobertura_nodos_por_celda_v2.1.csv", "superficie_por_celda.csv", "superficie_ext.csv", "emsn188_puntos_dano.csv", "emsn188_asentamientos.csv", "narrativa_eventos_v2.5.json", "semaforo_por_celda_v2.1.csv", "serie_evolucion_detecciones_v2.1.csv", "declaraciones_ausencia_v2.1.json"].map((f) => ({ archivo: `datos/${f}`, sha256: sha256File(join(DATOS, f)) }));
// V2.2: el sello debe citar el SHA256SUMS vigente; además se verifican los manifiestos y la evidencia de ERA5 que se muestran.
const selloTxt = readFileSync(join(CONTRATO, "SELLO-V2.5-FINAL.json"), "utf8");
const sumsSha = sha256File(join(CONTRATO, "SHA256SUMS-V2.5.txt"));
if (!selloTxt.includes(sumsSha)) throw new Error("SELLO-V2.5-FINAL.json no cita el SHA256SUMS-V2.5.txt actual");
const extraSello = ["datos/emsn188_equivalencia_damage_gra.json", "datos/superficie_por_celda_v2.3.csv", "datos/superficie_ext_v2.3.csv", "MANIFIESTO-ADENDA-V2.3.json", "MANIFIESTO-GEOESPACIAL.json", "MANIFIESTO-PARTE-A.json", "MANIFIESTO-CORRECCIONES-V2.2.json", "datos/era5_incertidumbre_por_nodo.csv"].map((f) => ({ archivo: f, sha256: sha256File(join(CONTRATO, f)) }));
for (const a of [...archivosContrato, ...extraSello]) {
  const esperado = sums.get(a.archivo) ?? null;
  sello.push({ archivo: a.archivo, esperado, real: a.sha256, ok: esperado === a.sha256 });
}
// Además se verifica el conjunto completo del sello (todos los archivos listados), no solo los que usa el monitor.
for (const [archivo, esperado] of sums) {
  if (sello.some((x) => x.archivo === archivo)) continue;
  let real = "(no existe)";
  try {
    real = sha256File(join(CONTRATO, archivo));
  } catch {
    // se informa como no coincidente
  }
  if (real !== esperado) sello.push({ archivo, esperado, real, ok: false });
}
const sinSellar = sello.filter((x) => !x.ok);
if (sinSellar.length && process.env.SAPI_PERMITIR_SIN_SELLAR !== "1") {
  throw new Error(`Dataset NO sellado: ${sinSellar.length} archivo(s) no coinciden con SHA256SUMS-V2.5.txt (${sinSellar.map((x) => x.archivo).join(", ")}). Espera la revisión final de Reserve A.`);
}
const manifA = JSON.parse(readFileSync(join(CONTRATO, "MANIFIESTO-PARTE-A.json"), "utf8")) as Record<string, unknown>;
const manifG = JSON.parse(readFileSync(join(CONTRATO, "MANIFIESTO-GEOESPACIAL.json"), "utf8")) as {
  perimetro_emsr715_del_v2: { poligonos: number; hectareas: number; sha256_fuente_zip: string };
  perimetro_emsr715_gra_v3: { poligonos: number; hectareas: number; sha256_fuente_zip: string };
  matriz_50_celdas: Record<string, number>;
  extension_7_celdas: Record<string, number>;
  built_up_total_ha: Record<string, number>;
  natural_land_use_total_ha: Record<string, number>;
  nota: string;
};
// Los manifiestos se identifican por su esquema (no por el nombre del archivo):
// «sapi-superficie-narrativa-v1» (geoespacial) y «sapi-30-30-30-v1» (parte A).
const manifSurf = (manifG as unknown as { schema?: string }).schema === "sapi-superficie-narrativa-v1" ? manifG : (manifA as unknown as typeof manifG);
const manif3030 = (manifG as unknown as { schema?: string }).schema === "sapi-30-30-30-v1" ? manifG : manifA;

// ----------------------------------------------------------- Perímetro
const DEL_JSON = join(CONTRATO, "fuentes/EMSR715/EMSR715_AOI01_DEL_PRODUCT_v2/EMSR715_AOI01_DEL_PRODUCT_observedEventA_v2.json");
type Ring = [number, number][];
const delGeo = JSON.parse(readFileSync(DEL_JSON, "utf8")) as { features: { geometry: { type: string; coordinates: unknown } }[] };
function dpOpen(pts: Ring, tol: number): Ring {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a]!;
    const [bx, by] = pts[b]!;
    const dx = bx - ax;
    const dy = by - ay;
    const L = Math.hypot(dx, dy) || 1e-12;
    let dm = 0;
    let im = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i]![0] - dx * pts[i]![1] + bx * ay - by * ax) / L;
      if (d > dm) {
        dm = d;
        im = i;
      }
    }
    if (dm > tol && im > 0) {
      keep[im] = 1;
      stack.push([a, im], [im, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
/** Anillo cerrado: se parte en el vértice más lejano del primero y se simplifica cada mitad. */
function dp(pts: Ring, tol: number): Ring {
  if (pts.length < 5) return pts;
  let far = 1;
  let best = -1;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i]![0] - pts[0]![0], pts[i]![1] - pts[0]![1]);
    if (d > best) {
      best = d;
      far = i;
    }
  }
  const a = dpOpen(pts.slice(0, far + 1), tol);
  const b = dpOpen(pts.slice(far), tol);
  return [...a, ...b.slice(1)];
}
const TOL_DEG = 0.00009; // ≈ 10 m
const anillos: number[][] = [];
let poligonosFuente = 0;
let descartados = 0;
const outer = (g: { type: string; coordinates: unknown }): Ring[] =>
  g.type === "Polygon" ? [(g.coordinates as Ring[])[0]!] : g.type === "MultiPolygon" ? (g.coordinates as Ring[][]).map((p) => p[0]!) : [];
for (const f of delGeo.features) {
  for (const ring of outer(f.geometry)) {
    poligonosFuente++;
    const s = dp(ring, TOL_DEG);
    if (s.length < 4) {
      descartados++;
      continue;
    }
    const flat: number[] = [];
    for (const [x, y] of s) flat.push(Number(x.toFixed(5)), Number(y.toFixed(5)));
    anillos.push(flat);
  }
}

// ------------------------------------------------------------- Eventos
const hits = feb.firms;
const ext = extensionIndex(feb);
const sectorDe = (lon: number, lat: number): string => {
  const id = cellOf(lon, lat);
  const np = nearestPlace(places, lon, lat);
  return `${id ?? "fuera de la grilla"}${np ? ` · ref. OSM: ${np.name} (a ${np.km.toFixed(1)} km)` : ""}`;
};
const srcDmc = { id: "dmc15", nombre: "DMC 330007 · 15 min (contrato Reserve A)", archivo: "datos/meteo_dmc_15min.csv", sha256: archivosContrato[0]!.sha256 };
const srcFirms = { id: "firms", nombre: "NASA FIRMS VIIRS S-NPP (SP)", archivo: feb.meta.fuentes.find((s) => s.id === "firms")!.archivos[0]!.archivo, sha256: feb.meta.fuentes.find((s) => s.id === "firms")!.archivos[0]!.sha256 };
const srcRes = { id: "res303030", nombre: "Resumen 30-30-30 por fuente", archivo: "datos/resumen_30_30_30.csv", sha256: archivosContrato[4]!.sha256 };
const srcDel = { id: "emsr715", nombre: "Copernicus EMSR715 · DEL v2 / GRA v3 (posterior al evento)", archivo: "MANIFIESTO (superficie)", sha256: manifSurf.perimetro_emsr715_del_v2.sha256_fuente_zip };
const srcDmg = { id: "emsn188", nombre: "Copernicus EMSN188 · puntos de daño y asentamientos", archivo: "datos/emsn188_puntos_dano.csv", sha256: archivosContrato[8]!.sha256 };

type Ev = {
  id: string;
  categoria: string;
  etapa: "previo" | "inicio" | "evolucion" | "impacto" | "respuesta";
  t: string | null;
  tHasta?: string;
  titulo: string;
  texto: string;
  sector: string | null;
  ancla: [number, number] | null;
  evidencia: "dato-sellado" | "reportado" | "reportado-prensa" | "pendiente-investigador";
  fuente: { id: string; nombre: string; archivo: string; sha256: string } | null;
  importante: boolean;
  /** Clasificación del contrato V2.1 (observado, derivado, documentado) o null si el monitor la lee de los datos. */
  clase: string | null;
};
const eventos: Ev[] = [];
const st = { lon: feb.estacion.lon, lat: feb.estacion.lat };
const stSector = `Estación meteorológica DMC 330007 Rodelillo, ubicada en ${cellOf(st.lon, st.lat)} (no es un foco, una ignición ni una celda afectada)`;
const EST = evContrato.notas_territoriales.celda_21.rotulo; // «Estación meteorológica (no es foco)»
const f1 = (x: number | null | undefined) => (x === null || x === undefined ? "sin dato" : x.toFixed(1));

if (iT >= 0) eventos.push({ id: "m-temp-30", categoria: "meteo", etapa: "previo", t: iso(at15(iT)), titulo: `${EST}: primera temperatura ≥ 30 °C`, texto: `El DMC registra ${f1(dmc15.tempC[iT])} °C a las ${iso(at15(iT)).slice(11, 16)} UTC, primera vez en la ventana con T ≥ 30 °C (muestras de 15 min).`, sector: stSector, ancla: [st.lon, st.lat], evidencia: "dato-sellado", fuente: srcDmc, importante: true, clase: null });
if (iH >= 0) eventos.push({ id: "m-hr-30", categoria: "meteo", etapa: "previo", t: iso(at15(iH)), titulo: `${EST}: primera humedad relativa ≤ 30 %`, texto: `El DMC registra ${f1(dmc15.rh[iH])} % de humedad relativa a las ${iso(at15(iH)).slice(11, 16)} UTC, primera vez con HR ≤ 30 %.`, sector: stSector, ancla: [st.lon, st.lat], evidencia: "dato-sellado", fuente: srcDmc, importante: false, clase: null });
if (iV >= 0) eventos.push({ id: "m-viento-30", categoria: "meteo", etapa: "evolucion", t: iso(at15(iV)), titulo: `${EST}: primer viento ≥ 30 km/h`, texto: `El DMC registra ${f1(dmc15.wind10Kmh[iV])} km/h a las ${iso(at15(iV)).slice(11, 16)} UTC (promedio de 10 min), primera vez con viento ≥ 30 km/h.`, sector: stSector, ancla: [st.lon, st.lat], evidencia: "dato-sellado", fuente: srcDmc, importante: false, clase: null });
eventos.push({
  id: "m-303030",
  categoria: "meteo-303030",
  etapa: "previo",
  t: i2 >= 0 ? iso(at15(i2)) : null,
  titulo: i3 >= 0 ? `${EST}: primer cumplimiento de 30-30-30` : triplesInclusivos > 0 ? "30-30-30: coincidencia de los tres criterios en el reanálisis, no en la estación" : "30-30-30: los tres criterios nunca coinciden (DMC, ERA5, NOAA)",
  texto: i3 >= 0
    ? `Los tres criterios se cumplen a la vez a las ${iso(at15(i3))}.`
    : triplesInclusivos > 0 ? `La estación no cumple los tres criterios a la vez; otras fuentes sí en ${triplesInclusivos} muestras (recuento con umbrales inclusivos).` : `En ninguna fuente (DMC, ERA5, ERA5-Land y NOAA; 33 series) se cumplen los tres criterios a la vez (resumen_30_30_30.csv: ${soloTodos} fuentes con cumplimiento; recuento propio con umbrales inclusivos en DMC, ERA5 y NOAA: ${triplesInclusivos}). ERA5-Land no trae viento y no es evaluable. ${i2 >= 0 ? `Con el promedio de 10 min del DMC, dos de tres se cumplen por primera vez a las ${iso(at15(i2)).slice(11, 16)} UTC del ${iso(at15(i2)).slice(8, 10)}/02 en la estación (${n2} muestras de 15 min con dos criterios; ninguna con tres). Una sola estación: no hay variación por celda.` : "Tampoco hay muestras con dos criterios."}`,
  sector: stSector,
  ancla: [st.lon, st.lat],
  evidencia: "dato-sellado",
  fuente: srcRes,
  importante: true,
  clase: null,
});
const t0 = feb.eventos.find((e) => e.id === "t0-banda")!;
eventos.push({ id: "i-t0", categoria: "inicio", etapa: "inicio", t: t0.desde, tHasta: t0.hasta, titulo: "Inicio reportado del incendio (banda de horas de prensa)", texto: `Banda reportada ${t0.desde.slice(11, 16)}–${t0.hasta.slice(11, 16)} UTC (11:56–12:31 hora local). Es una hora reportada: no es ignición ni primera detección satelital.`, sector: "Sector sur de la grilla (Peñuelas, Las Tablas) según el informe v3.1 §7.3", ancla: null, evidencia: "reportado", fuente: { id: "informe", nombre: "Informe de defensa v3.1 §7.3", archivo: "(documento; no se cargó en el monitor)", sha256: "" }, importante: true, clase: null });
const goes = feb.eventos.find((e) => e.id === "goes-primera")!;
const goesC = evC("crono-06");
eventos.push({ id: "d-goes", categoria: "deteccion", etapa: "inicio", t: goes.desde, titulo: "Primera detección satelital GOES-16 (15:10:21 UTC)", texto: "Primera detección GOES-16 recalculada en el dataset de la Operación 06 (clase V; píxel de ~2 km). Es una observación térmica satelital, no la ignición. Cae en EXT r-2 c1, al sur de la matriz. El monitor dibuja los píxeles GOES de la última hora (capa «Píxeles térmicos GOES-16»).", sector: `EXT r-2 c1, al sur de la matriz · ${sectorDe(goesC.geometria!.coordinates[0], goesC.geometria!.coordinates[1]).split(" · ").slice(1).join(" · ")}`, ancla: goesC.geometria!.coordinates, evidencia: "dato-sellado", fuente: { id: "goes", nombre: "Dataset Operación 06 · detecciones_goes.csv", archivo: "datos/detecciones_goes.csv", sha256: "739e71d1…cded5a" }, importante: true, clase: "observado" });
// Primer paso S-NPP: varias detecciones comparten la misma marca de tiempo. No se elige una «primera» ni una celda «primera».
const t1 = feb.firms[0]!.t;
const paso1 = feb.firms.map((h, i) => ({ h, i })).filter(({ h }) => h.t === t1);
const porCelda = new Map<string, number>();
for (const { h, i } of paso1) {
  const id = h.cell ?? ext.hitExt[i]!;
  porCelda.set(id, (porCelda.get(id) ?? 0) + 1);
}
const cuentaCeldas = [...porCelda.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const pasoC = evC("firms-paso-1838");
// Verificación cruzada: el conteo por celda del monitor (encuadre) debe coincidir con el del contrato V2.1.
const encC = Object.fromEntries(Object.entries(pasoC.conteo_por_celda_encuadre!).map(([k, v]) => [normId(k), v]));
for (const [id, n] of cuentaCeldas) if (encC[id] !== n) throw new Error(`Conteo del primer paso en ${id}: monitor ${n} ≠ contrato ${encC[id]}`);
if (cuentaCeldas.length !== Object.keys(encC).length || paso1.length !== pasoC.n_detecciones_en_encuadre) throw new Error("El primer paso del monitor no coincide con el contrato V2.1");
const regC = Object.fromEntries(Object.entries(pasoC.conteo_por_celda_regional!).map(([k, v]) => [normId(k), v]));
const perC = Object.fromEntries(Object.entries(pasoC.conteo_por_celda_perimetro!).map(([k, v]) => [normId(k), v]));
const regionalPaso1 = pasoC.n_detecciones_regionales!;
const vpPaso = cuentaCeldas.filter(([id]) => id.startsWith("VP-"));
eventos.push({
  id: "d-firms-paso1",
  categoria: "deteccion",
  etapa: "inicio",
  t: t1,
  titulo: `Primer paso S-NPP disponible: ${regionalPaso1} detecciones simultáneas (${paso1.length} en el encuadre)`,
  texto: `A las ${t1.slice(11, 16)}:00 UTC el satélite S-NPP entrega ${regionalPaso1} detecciones regionales con la misma marca de tiempo: ${paso1.length} en el encuadre del monitor y ${pasoC.n_detecciones_en_perimetro} dentro del perímetro final. Conteo por celda (regional / encuadre / perímetro final): ${cuentaCeldas.map(([id, n]) => `${id}: ${regC[id]} / ${n} / ${perC[id] ?? 0}`).join(" · ")}. No hay una «primera» detección ni una «primera» celda: las detecciones empatan en el tiempo. ${vpPaso.length > 1 ? `Dentro de la matriz coinciden ${vpPaso.map(([id, n]) => `${id} (${n})`).join(", ")}: cuál aparece «primera» solo depende del orden de la lista. ` : ""}${cuentaCeldas.filter(([, n]) => n === 1).length > 1 ? `${cuentaCeldas.filter(([, n]) => n === 1).map(([id]) => id).join(", ")} empatan con una sola detección. ` : ""}${pasoC.limitaciones} Nota sobre EXT r-2 c1: el perímetro final se extiende al sur del encuadre, por eso su conteo de perímetro (26) puede superar al del encuadre (19).`,
  sector: `${porCelda.size} celdas (la de más detecciones en el encuadre: ${cuentaCeldas[0]![0]} con ${cuentaCeldas[0]![1]}); varias caen fuera de la matriz`,
  ancla: null,
  evidencia: "dato-sellado",
  fuente: { ...srcFirms, nombre: "NASA FIRMS S-NPP (SP) · agrupación por acq_time (contrato V2.1)" },
  importante: true,
  clase: "derivado",
});
// Nuevos sectores: celdas EXT cuyo primer paso es posterior al primero (las demás ya figuran en el conteo del primer paso).
for (const c of ext.cells) {
  const idxs = hits.map((h, k) => ({ h, k })).filter(({ k }) => ext.hitExt[k] === c.id);
  if (idxs[0]!.h.t === t1) continue;
  const tc = idxs[0]!.h.t;
  const simult = idxs.filter(({ h }) => h.t === tc).length;
  eventos.push({ id: `s-${c.id.replace(/\s+/g, "")}`, categoria: "sector", etapa: "evolucion", t: tc, titulo: `${simult === 1 ? "Primera detección" : `Primeras ${simult} detecciones simultáneas`} en ${c.id} (extensión descriptiva)`, texto: `Primer paso con detecciones en esta casilla: ${simult} a las ${tc.slice(11, 16)} UTC (${idxs.length} en toda la ventana). Una casilla es espacial, no un incendio.`, sector: `${c.id} · ${sectorDe(c.centroid[0], c.centroid[1]).split(" · ").slice(1).join(" · ")}`, ancla: c.centroid, evidencia: "dato-sellado", fuente: srcFirms, importante: idxs.length >= 30, clase: null });
}
const bins = hourlyHistogram(feb);
const peak = bins.reduce((a, b) => (b.n > a.n ? b : a), bins[0]!);
eventos.push({ id: "d-pico", categoria: "deteccion", etapa: "evolucion", t: iso(tb.startMs + peak.step * HOUR), titulo: "Hora con más detecciones FIRMS", texto: `${peak.n} detecciones en una misma hora. Las detecciones activas suben y bajan según los pasos del satélite; no crecen de forma monótona.`, sector: null, ancla: null, evidencia: "dato-sellado", fuente: srcFirms, importante: true, clase: null });
const m = manifSurf;
eventos.push({ id: "a-perimetro", categoria: "afectacion", etapa: "impacto", t: null, titulo: "Perímetro final y superficie afectada (posterior al evento)", texto: `EMSR715 DEL v2: ${m.perimetro_emsr715_del_v2.poligonos} polígonos, ${m.perimetro_emsr715_del_v2.hectareas.toLocaleString("es-CL")} ha (GRA v3: ${m.perimetro_emsr715_gra_v3.poligonos} polígonos, ${m.perimetro_emsr715_gra_v3.hectareas.toLocaleString("es-CL")} ha). Resultado final retrospectivo: imagen post-evento ${evContrato.capas_finales.perimetro_emsr715.adquisicion}. No es evidencia horaria ni muestra el avance. Cobertura natural dentro del perímetro (V2.2): matorral y herbácea 4.893,05 ha, bosque 2.947,92 ha (31 + 311), agrícola heterogénea 749,23 ha, otros 124,58 ha, humedales 3,40 ha.`, sector: `Matriz: ${m.matriz_50_celdas.del_ha_dentro} ha en ${m.matriz_50_celdas.celdas_con_del} celdas; extensión: ${m.extension_7_celdas.del_ha_dentro} ha en ${m.extension_7_celdas.celdas_con_del} casillas`, ancla: null, evidencia: "dato-sellado", fuente: srcDel, importante: true, clase: "derivado" });
const dg = { posible: 0, danado: 0, destruido: 0 };
for (const c of celdas) {
  dg.posible += c.dano.posible;
  dg.danado += c.dano.danado;
  dg.destruido += c.dano.destruido;
}
eventos.push({ id: "a-danos", categoria: "afectacion", etapa: "impacto", t: null, titulo: "Puntos de daño y asentamientos (EMSN188)", texto: `${pts.length.toLocaleString("es-CL")} edificaciones afectadas evaluadas (EMSN188, puntos de daño): ${dg.destruido.toLocaleString("es-CL")} destruidas, ${dg.danado.toLocaleString("es-CL")} dañadas y ${dg.posible.toLocaleString("es-CL")} con posible daño (Informe Técnico, Tabla 4-1), dentro de la matriz; además ${asent.length.toLocaleString("es-CL")} polígonos de asentamiento humano. Evaluación posterior al evento`, sector: "Matriz de 50 celdas", ancla: null, evidencia: "dato-sellado", fuente: srcDmg, importante: false, clase: "derivado" });
const conaf = evContrato.capas_finales.registro_conaf;
eventos.push({ id: "a-conaf", categoria: "afectacion", etapa: "impacto", t: null, titulo: "Registro CONAF «Complejo Las Tablas» (sin hora)", texto: `${conaf.nombre}: registro institucional CONAF (IDE Minagri, temporada 2023-24), fecha local 2024-02-02 y hora desconocida. Superficie final ${conaf.superficie_ha.toLocaleString("es-CL")} ha y causa registrada «${conaf.causa_general}» (dato de CONAF, no verificado por SAPI). ${conaf.limitaciones} No pertenece a ningún instante de la línea temporal y no lleva meteorología. Su punto cae en EXT r-2 c1, al sur de la matriz.`, sector: "EXT r-2 c1 (al sur de la matriz) · Complejo Las Tablas / Reserva Lago Peñuelas", ancla: conaf.geometria.coordinates, evidencia: "dato-sellado", fuente: { id: "conaf", nombre: conaf.fuente, archivo: "datos/narrativa_eventos_v2.5.json (capas_finales.registro_conaf)", sha256: archivosContrato[10]!.sha256 }, importante: false, clase: "documentado" });
// Prensa (fuente secundaria): todos los hitos del contrato V2.1 que la interfaz debe mostrar; ninguno se confirma.
for (const c of evContrato.eventos.filter((e) => e.id.startsWith("crono-") && e.id !== "crono-06" && e.mostrar_en_interfaz !== false)) {
  const desc = (c.descripcion ?? "").replace(/\s*\[reportado por prensa; fuente secundaria\]\s*$/, "");
  eventos.push({ id: c.id, categoria: "respuesta", etapa: "inicio", t: c.timestamp!.slice(0, 16) + "Z", titulo: `Reportado por prensa (fuente secundaria): ${desc}`, texto: `${desc}. Transcripción de una fuente secundaria (prensa, CONAF citada, PDI/CIPER) sin URL ni copia archivada con hash por evento: se muestra como reportado por prensa, no como hecho confirmado. ${c.limitaciones ?? ""} Sin geometría.`, sector: "Las Tablas / sector urbano (sin geometría)", ancla: null, evidencia: "reportado-prensa", fuente: { id: "cronologia", nombre: "Cronología secundaria (prensa, CONAF, PDI/CIPER, Municipalidad citada)", archivo: `datos/narrativa_eventos_v2.5.json (${c.id})`, sha256: archivosContrato[10]!.sha256 }, importante: false, clase: "documentado" });
}
eventos.push({ id: "r-hito", categoria: "respuesta", etapa: "respuesta", t: null, titulo: "Hitos de respuesta documentados", texto: "El contrato de Reserve A no incluye hitos de respuesta con fecha y fuente. Pendiente de evidencia del investigador; no se muestra como hecho.", sector: null, ancla: null, evidencia: "pendiente-investigador", fuente: null, importante: true, clase: null });
eventos.push({ id: "r-control", categoria: "control", etapa: "respuesta", t: null, titulo: "Estado de control del incendio", texto: "No hay datos acreditados sobre el estado de control (contención, control, extinción). Pendiente de evidencia del investigador; no se muestra como hecho.", sector: null, ancla: null, evidencia: "pendiente-investigador", fuente: null, importante: true, clase: null });
// Etapa por hora: previo (antes del inicio reportado), inicio (hasta la primera detección FIRMS) y evolución.
const tIni = parseT(t0.desde);
const tFirms = parseT(hits[0]!.t);
for (const e of eventos) {
  if (e.t === null || e.id === "i-t0" || e.categoria === "afectacion") continue;
  const t = parseT(e.t);
  e.etapa = t < tIni ? "previo" : t < tFirms || e.id === "d-firms-grilla" || e.id === "d-firms-primera" ? "inicio" : "evolucion";
}
eventos.sort((a, b) => (a.t === null ? 1 : b.t === null ? -1 : parseT(a.t) - parseT(b.t)));

// --------------------------------------------------------------- Salida
const serieRows = readCsv("serie_evolucion_detecciones_v2.1.csv");
const serieTot = { regional_todas: 0, encuadre: 0, perimetro_final: 0 } as Record<string, number>;
for (const r of serieRows) if (r.filtro! in serieTot) serieTot[r.filtro!]! += Number(r.valor);
if (serieTot.encuadre !== feb.firms.length) throw new Error(`Serie V2.1 encuadre ${serieTot.encuadre} ≠ monitor ${feb.firms.length}`);
const incEra5 = Object.fromEntries(
  readCsv("era5_incertidumbre_por_nodo.csv").map((r) => [r.nodo!, { series: Number(r.n_series), rangoMaxC: Number(r.rango_max_entre_series), horasCambianT30: Number(r.horas_con_cambio_en_T_gt_30) }]),
);
for (const n of era5) if (!incEra5[n.id]) throw new Error(`Sin incertidumbre ERA5 para el nodo ${n.id}`);
const usoDentro = (manifSurf as unknown as { natural_land_use_total_ha: Record<string, number>; natural_land_use_suma_dentro_ha: number; natural_land_use_capa_entera_ha: number; natural_land_use_fuera_del_perimetro_ha: number; natural_land_use_bosque_31_mas_311_ha: number });
const narrativa = {
  meta: {
    id: "SAPI-OP07-NARRATIVA-V2.5-FINAL",
    schema: "sapi-monitor-narrativa-v1",
    generado_por: "tools/monitor/build-narrative-data.ts",
    contrato: "RECONSTRUCCION-NARRATIVA-2024-02 (Reserve A, Operación 07)",
    fuentes: [...archivosContrato, ...extraSello],
    sello: { sha256sums: "SHA256SUMS-V2.5.txt", archivosListados: sums.size, sellado: sinSellar.length === 0, noCoinciden: sinSellar.map((x) => x.archivo) },
    manifiestos: {
      superficie: { schema: "sapi-superficie-narrativa-v1", sha256: sha256File(join(CONTRATO, (manifG as unknown as { schema?: string }).schema === "sapi-superficie-narrativa-v1" ? "MANIFIESTO-GEOESPACIAL.json" : "MANIFIESTO-PARTE-A.json")) },
      c303030: { schema: "sapi-30-30-30-v1", cobertura_nodos: (manif3030 as unknown as { cobertura_nodos: unknown }).cobertura_nodos, sha256: sha256File(join(CONTRATO, (manifG as unknown as { schema?: string }).schema === "sapi-30-30-30-v1" ? "MANIFIESTO-GEOESPACIAL.json" : "MANIFIESTO-PARTE-A.json")) },
    },
    superficie: manifSurf,
    usoDentroDelPerimetro: { porClaseHa: usoDentro.natural_land_use_total_ha, sumaHa: adenda.matriz_mas_ext.dentro_del_perimetro_ha, bosqueHa: usoDentro.natural_land_use_bosque_31_mas_311_ha, capaEnteraHa: usoDentro.natural_land_use_capa_entera_ha, fueraDelPerimetroHa: usoDentro.natural_land_use_fuera_del_perimetro_ha },
    era5Incertidumbre: incEra5,
    adendaUsos: { schema: adenda.schema, fuentes: adendaFuentes, celdasCorregidas: adenda.celdas_con_diferencia.length, excesoCorregidoHa: Number((adenda.matriz_mas_ext.capa_completa_ha - adenda.matriz_mas_ext.dentro_del_perimetro_ha).toFixed(2)), nota: "Cobertura natural por celda = columnas nat_dentro_* de la adenda V2.3 (sello SAPI-OP07-NARRATIVA-V2.3-FINAL), recortadas al perímetro DEL v2. El resto sigue anclado a V2.2." },
    estacionCelda: cellOf(st.lon, st.lat),
    firms: {
      regionalEnVentana: serieTot.regional_todas,
      enEncuadre: serieTot.encuadre,
      dentroDelPerimetroFinal: serieTot.perimetro_final,
      primerPasoRegional: regionalPaso1,
      primerPasoEnEncuadre: paso1.length,
      primerPasoEnPerimetro: pasoC.n_detecciones_en_perimetro,
      fuenteSerie: "datos/serie_evolucion_detecciones_v2.1.csv (Reserve A, V2.1)",
      nota: "La serie del monitor es la filtrada al encuadre (460). La regional (519) incluye Santiago y detecciones previas al incendio y no es la evolución del evento; la de perímetro final (271) es un subconjunto de la del encuadre.",
    },
    confirmados: Object.fromEntries(evContrato.CONFIRMADOS.map((c) => [c.id, c.evidencia])),
    notasTerritoriales: { celda21: evContrato.notas_territoriales.celda_21 },
    danoEmsn188: {
      equivalencia: { "1": "posible daño", "2": "dañado", "3": "destruido" },
      total: pts.length,
      porGrado: dg,
      fuente: { archivo: "fuentes/EMSN188_Reporting/Reporting/EMSN188_Technical_Report_r02_v01.pdf (Tabla 4-1)", sha256: sha256File(join(CONTRATO, "fuentes/EMSN188_Reporting/Reporting/EMSN188_Technical_Report_r02_v01.pdf")) },
      notaDataset: `Contrato V2.5: equivalencia verificada (${evContrato.capas_finales.dano_emsn188.equivalencia_fuente}). ${evContrato.capas_finales.dano_emsn188.dominio_4_niveles}`,
    },
    manifiestoSello: { sha256: sha256File(join(CONTRATO, "MANIFIESTO-V2.5.json")), sha256sums: sha256File(join(CONTRATO, "SHA256SUMS-V2.5.txt")) },
    consistencia: { dmc15VsHorario: cmp, notaViento: "La temperatura y la humedad del DMC coinciden con la serie horaria del monitor. El semáforo V3 usa el promedio de 10 min del DMC (muestras de 15 min) y umbrales inclusivos (T ≥ 30, HR ≤ 30, viento ≥ 30). El contrato sellado de Reserve A usó la lectura instantánea y umbrales estrictos (> y <): sus conteos no son comparables con los del semáforo V3.", puntosEmsn188: { total: pts.length, fueraDeLasCeldas: ptsFuera }, asentamientos: { total: asent.length, fueraDeLasCeldas: asentFuera }, celdasContrato: celdas.length },
    notas: [
      "El perímetro EMSR715 es posterior al evento (imágenes post-evento): resultado final retrospectivo, no evidencia horaria. No hay serie temporal de área quemada.",
      "Una estación o nodo cubre todas las celdas a su distancia; no se inventa variación por celda.",
      "DMC: muestras de 15 min; ERA5/ERA5-Land: horarias. No se interpola entre muestras.",
      "ERA5-Land no trae viento en el archivo del contrato (solo temperatura y humedad).",
      "Daño EMSN188 (damage_gra): 1 = posible daño, 2 = dañado, 3 = destruido (dominio damage_grade_list e Informe Técnico, Tabla 4-1).",
    ],
  },
  meteo: { dmc15, inicio, era5, era5land, noaa },
  resumen303030: resumen,
  celdas,
  eventos,
};
const perimetro = {
  meta: { fuente: "EMSR715 AOI01 DEL v2 · observedEventA", sha256_json_fuente: sha256File(DEL_JSON), sha256_zip: manifSurf.perimetro_emsr715_del_v2.sha256_fuente_zip, poligonosFuente, anillosDibujados: anillos.length, anillosDescartados: descartados, toleranciaSimplificacionM: 10, hectareasContrato: manifSurf.perimetro_emsr715_del_v2.hectareas, nota: "Solo anillos exteriores, simplificados (≈10 m) para visualizar; las hectáreas mostradas salen del manifiesto, no de esta geometría. Posterior al evento." },
  anillos,
};
const afectacion = { meta: { fuente: "EMSN188 P08 puntos de daño", sha256: archivosContrato[8]!.sha256, grados: "1 = posible daño, 2 = dañado, 3 = destruido" }, puntos };

if (feb.meta.ventana.inicio !== iso(START)) throw new Error("La ventana del monitor no coincide con el inicio de las series");
writeFileEnsured(join(ROOT, "data/monitor/narrativa.json"), JSON.stringify(narrativa) + "\n");
writeFileEnsured(join(ROOT, "data/monitor/perimetro.json"), JSON.stringify(perimetro) + "\n");
writeFileEnsured(join(ROOT, "data/monitor/afectacion.json"), JSON.stringify(afectacion) + "\n");
void stableJson;
console.log(
  `narrativa: ${eventos.length} eventos, ${celdas.length} celdas; DMC 15 min ${dmc15.n}; coincidencia horaria T ${cmp.tempC.comparables - cmp.tempC.difieren}/${cmp.tempC.comparables}, HR ${cmp.rh.comparables - cmp.rh.difieren}/${cmp.rh.comparables}, viento ${cmp.windKmh.comparables - cmp.windKmh.difieren}/${cmp.windKmh.comparables}; ` +
    `puntos ${puntos.length / 3}/${pts.length} (fuera ${ptsFuera}); asentamientos fuera ${asentFuera}; perímetro ${anillos.length}/${poligonosFuente} anillos (descartados ${descartados})`,
);
