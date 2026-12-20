/**
 * Genera data/monitor/experimental.json desde la entrega V3-01 de Reserve A (matriz experimental y cobertura).
 * Falla si algún archivo no coincide con su SHA256SUMS o el SHA256SUMS no es el comunicado.
 *   node tools/monitor/build-v301-data.ts
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");
const DIR = process.env.SAPI_V301_DIR ?? "C:/SAPI-COORDINACION/OPERACIONES/DEFENSA-FINAL/OPERACION-07/V301";
const SUMS_ESPERADO = "68f0a1113b9c9a4dd715c5e88af9f9b9f1611cd73d6d88ad14672d5405432efe";
const sha = (f: string) => createHash("sha256").update(readFileSync(join(DIR, f))).digest("hex");

if (sha("SHA256SUMS.txt") !== SUMS_ESPERADO) throw new Error("SHA256SUMS.txt de V3-01 no es el comunicado por Reserve A");
const sums = new Map<string, string>();
for (const l of readFileSync(join(DIR, "SHA256SUMS.txt"), "utf8").split(/\r?\n/)) {
  const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(l.trim());
  if (m) sums.set(m[2]!.split("\\").join("/").replace(/^\.\//, ""), m[1]!);
}
const usados = ["datos/matriz_experimental.geojson", "datos/cobertura_meteo_v301.csv", "datos/contrato_datos_v301.json"];
for (const f of usados) if (sums.get(f) !== sha(f)) throw new Error(`V3-01 no coincide con SHA256SUMS: ${f}`);

const geo = JSON.parse(readFileSync(join(DIR, usados[0]!), "utf8")) as {
  features: { properties: { cell_id: string; lat_center: number; lon_center: number; elev_mean_m: number; slope_mean_deg: number; aspect_mean_deg: number; firms_n: number; vp_cell: string | null }; geometry: { coordinates: [number, number][][] } }[];
};
const [head, ...rows] = readFileSync(join(DIR, usados[1]!), "utf8").replace(/^﻿/, "").trim().split(/\r?\n/);
const cols = head!.split(",");
const cov = new Map(rows.map((r) => { const v = r.split(","); const o = Object.fromEntries(cols.map((c, i) => [c, v[i]!])); return [o.cell_id!, o]; }));
const r = (x: number, k: number) => Number(x.toFixed(k));
const estado = (o: Record<string, string>) => ({ era5: o["ERA5_estado"] === "dentro_de_cobertura", noaa: o["NOAA-ISD_estado"] === "dentro_de_cobertura", era5land: o["ERA5-Land_estado"] !== "sin_cobertura" });

// V3-02: nodo asignado y distancia por fuente según la especificación de cobertura de Reserve A.
const DIR2 = join(DIR, "..", "V302");
const SUMS_V302 = "f700be5f649a1250127ff40bb1eda014b3ce87078844c3ff1cc96a4554b4dcca";
const sha2 = (f: string) => createHash("sha256").update(readFileSync(join(DIR2, f))).digest("hex");
if (sha2("SHA256SUMS.txt") !== SUMS_V302) throw new Error("SHA256SUMS.txt de V302 cambió");
const sums2 = readFileSync(join(DIR2, "SHA256SUMS.txt"), "utf8");
if (!sums2.includes(sha2("datos/cobertura_207.csv"))) throw new Error("cobertura_207.csv no coincide con SHA256SUMS");
const csv = (txt: string) => {
  const filas = txt.replace(/^﻿/, "").trim().split(/\r?\n/).map((l) => (l.match(/("[^"]*"|[^,]*)(,|$)/g) ?? []).map((x) => x.replace(/,$/, "").replace(/^"|"$/g, "")));
  return filas.slice(1).map((f) => Object.fromEntries(filas[0]!.map((k, i) => [k, f[i] ?? ""])));
};
const cob2 = new Map(csv(readFileSync(join(DIR2, "datos/cobertura_207.csv"), "utf8")).map((x) => [x.cell_id!, x]));

const celdas = geo.features.map((f) => {
  const p = f.properties;
  const c = cov.get(p.cell_id);
  if (!c) throw new Error(`Sin cobertura declarada para ${p.cell_id}`);
  const xs = f.geometry.coordinates[0]!.map((q) => q[0]);
  const ys = f.geometry.coordinates[0]!.map((q) => q[1]);
  return {
    id: p.cell_id, lat: r(p.lat_center, 5), lon: r(p.lon_center, 5),
    bbox: [r(Math.min(...xs), 5), r(Math.min(...ys), 5), r(Math.max(...xs), 5), r(Math.max(...ys), 5)],
    elevM: r(p.elev_mean_m, 0), pendienteDeg: r(p.slope_mean_deg, 1), orientacionDeg: r(p.aspect_mean_deg, 0),
    firms2021a2026: p.firms_n, vp: p.vp_cell, cobertura: estado(c),
    km: { dmc: Number(cob2.get(p.cell_id)!["DMC_km"]), era5: Number(cob2.get(p.cell_id)!["ERA5_km"]), era5land: Number(cob2.get(p.cell_id)!["ERA5-Land_km"]) },
    nodo: { era5: cob2.get(p.cell_id)!["ERA5_nodo"]!, era5land: cob2.get(p.cell_id)!["ERA5-Land_nodo"]! },
    categoria: cob2.get(p.cell_id)!["categoria"]!,
  };
});
const academica = Object.fromEntries([...cov.values()].filter((c) => c.tipo === "academica").map((c) => [c.cell_id!, estado(c)]));
const out = { meta: { version: "V3-01", sha256sums: SUMS_ESPERADO, sha256sumsV302: SUMS_V302, fuentes: usados.map((archivo) => ({ archivo, sha256: sums.get(archivo)! })) }, celdas, academica };
writeFileSync(join(ROOT, "data/monitor/experimental.json"), JSON.stringify(out));
console.log(`experimental: ${celdas.length} celdas, ${Object.keys(academica).length} académicas con cobertura declarada`);

// ---------------------------------------------------------------- Frente D: evolución
const DD = join(DIR, "D");
const SUMS_D = "7b2598edb5b1b341d51a9333a21eb16f61facf9ab7e1446d3219f87ed6f05dd6";
const shaD = (f: string) => createHash("sha256").update(readFileSync(join(DD, f))).digest("hex");
if (shaD("SHA256SUMS.txt") !== SUMS_D) throw new Error("SHA256SUMS.txt del Frente D cambió");
const sumsD = new Map<string, string>();
for (const l of readFileSync(join(DD, "SHA256SUMS.txt"), "utf8").split(/\r?\n/)) {
  const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(l.trim());
  if (m) sumsD.set(m[2]!.split("\\").join("/").replace(/^\.\//, ""), m[1]!);
}
const usadosD = ["datos/capa_detecciones_goes.geojson", "datos/capa_evolucion_envolventes.geojson", "datos/capa_hitos.geojson"];
for (const f of usadosD) if (sumsD.get(f) !== shaD(f)) throw new Error(`Frente D no coincide con SHA256SUMS: ${f}`);
const leer = <T>(f: string) => JSON.parse(readFileSync(join(DD, f), "utf8")) as { features: T[] };
const goesTodos = leer<{ properties: { time_utc: string; lon: number; lat: number; power_mw: number | null } }>(usadosD[0]!).features;
const goes = goesTodos.map((f) => [Date.parse(f.properties.time_utc), r(f.properties.lon, 4), r(f.properties.lat, 4), f.properties.power_mw === null ? -1 : r(f.properties.power_mw, 0)]).sort((a, b) => a[0]! - b[0]!);
const envTodas = leer<{ properties: { cluster_id: string; hora_utc: string; n_detecciones: number }; geometry: { coordinates: [number, number][][] } }>(usadosD[1]!).features;
const envolventes = envTodas.map((f) => ({ grupo: f.properties.cluster_id, t: Date.parse(f.properties.hora_utc), n: f.properties.n_detecciones, anillo: f.geometry.coordinates[0]!.flatMap(([lon, lat]) => [r(lon, 5), r(lat, 5)]) })).sort((a, b) => a.t - b.t);
const hito = leer<{ properties: { id: string; timestamp: string | null } }>(usadosD[2]!).features.find((f) => f.properties.id === "perimetro-final")!;
const evo = { meta: { version: "V3-01-D", sha256sums: SUMS_D, goesRegionales: goesTodos.length, goesImagenes: new Set(goes.map((x) => x[0])).size, envolventesRegionales: envTodas.length, perimetroDisponibleDesde: hito.properties.timestamp! }, goes, envolventes };
writeFileSync(join(ROOT, "data/monitor/evolucion.json"), JSON.stringify(evo));
console.log(`evolución: ${goes.length} píxeles GOES de ${evo.meta.goesImagenes} imágenes, ${envolventes.length} envolventes de ${new Set(envolventes.map((e) => e.grupo)).size} grupos; perímetro desde ${hito.properties.timestamp}`);
