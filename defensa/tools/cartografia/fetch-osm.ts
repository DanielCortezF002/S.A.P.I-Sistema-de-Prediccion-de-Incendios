/**
 * Cartografía base real de Valparaíso (OpenStreetMap, ODbL) para el centro de
 * operaciones. Se descarga UNA vez con este script y queda versionada en
 * public/cartografia/ junto a su sha256, de modo que el build y el respaldo
 * offline no hacen ninguna petición externa.
 *
 *   node tools/cartografia/fetch-osm.ts            # descarga y escribe
 *   node tools/cartografia/fetch-osm.ts --verify   # solo verifica el sha256
 *
 * Contenido: línea de costa, vías principales (motorway → tertiary), áreas
 * residenciales/urbanas, cuerpos de agua y nombres de localidades. Ningún
 * dato de incendios ni de modelos: es solo el fondo cartográfico.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = join(ROOT, "public", "cartografia");
const OUT = join(OUT_DIR, "valparaiso-osm.json");
const META = join(OUT_DIR, "valparaiso-osm.meta.json");

/** Encuadre: unión de las 50 celdas SAPI Risk (C6) con margen. S, W, N, E. */
export const BBOX = [-33.19, -71.68, -32.92, -71.1] as const;
const ENDPOINT = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";

const QUERY = `[out:json][timeout:120];
(
  way["natural"="coastline"](${BBOX.join(",")});
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"](${BBOX.join(",")});
  way["landuse"~"^(residential|industrial|commercial)$"](${BBOX.join(",")});
  way["natural"="water"](${BBOX.join(",")});
  node["place"~"^(city|town|village|suburb)$"](${BBOX.join(",")});
);
out geom tags;`;

type Pt = [number, number];
interface OsmEl {
  type: "node" | "way";
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
}

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

/** Douglas-Peucker en grados (tolerancia ~ 8 m). */
function simplify(pts: Pt[], tol = 0.00008): Pt[] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0]!, pts[pts.length - 1]!];
  let max = 0;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1e-12;
    const d = Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len;
    if (d > max) {
      max = d;
      idx = i;
    }
  }
  if (max <= tol) return [a, b];
  return [...simplify(pts.slice(0, idx + 1), tol).slice(0, -1), ...simplify(pts.slice(idx), tol)];
}

function toFeature(el: OsmEl) {
  const t = el.tags ?? {};
  if (el.type === "node") {
    return {
      type: "Feature",
      properties: { kind: "place", place: t.place, name: t.name ?? "", osm_id: `n${el.id}` },
      geometry: { type: "Point", coordinates: [r5(el.lon!), r5(el.lat!)] },
    };
  }
  const pts = simplify((el.geometry ?? []).map((g) => [r5(g.lon), r5(g.lat)] as Pt));
  const closed = pts.length > 3 && pts[0]![0] === pts[pts.length - 1]![0] && pts[0]![1] === pts[pts.length - 1]![1];
  let kind = "road";
  if (t.natural === "coastline") kind = "coastline";
  else if (t.natural === "water") kind = "water";
  else if (t.landuse) kind = "urban";
  const area = (kind === "urban" || kind === "water") && closed;
  return {
    type: "Feature",
    properties: { kind, ...(t.highway ? { highway: t.highway } : {}), ...(t.name ? { name: t.name } : {}), osm_id: `w${el.id}` },
    geometry: area ? { type: "Polygon", coordinates: [pts] } : { type: "LineString", coordinates: pts },
  };
}

function sha256(buf: Buffer | string) {
  return createHash("sha256").update(buf).digest("hex");
}

async function main() {
  if (process.argv.includes("--verify")) {
    const meta = JSON.parse(readFileSync(META, "utf8")) as { sha256: string };
    const got = sha256(readFileSync(OUT));
    if (got !== meta.sha256) {
      console.error(`sha256 distinto: ${got} != ${meta.sha256}`);
      process.exit(1);
    }
    console.log(`cartografía OK ${got}`);
    return;
  }
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "sapi-defensa-cartografia/1.0" },
    body: "data=" + encodeURIComponent(QUERY),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  const raw = (await res.json()) as { osm3s?: { timestamp_osm_base?: string }; elements: OsmEl[] };
  const features = raw.elements
    .filter((e) => (e.type === "node" ? e.tags?.name : (e.geometry?.length ?? 0) > 1))
    .sort((a, b) => (a.type + a.id).localeCompare(b.type + b.id))
    .map(toFeature);
  const fc = { type: "FeatureCollection", features };
  const body = JSON.stringify(fc);
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT, body);
  const counts: Record<string, number> = {};
  for (const f of features) counts[f.properties.kind] = (counts[f.properties.kind] ?? 0) + 1;
  const meta = {
    titulo: "Cartografía base Valparaíso — OpenStreetMap",
    licencia: "ODbL 1.0 — © colaboradores de OpenStreetMap (https://www.openstreetmap.org/copyright)",
    fuente: ENDPOINT,
    consulta: QUERY,
    osm_base: raw.osm3s?.timestamp_osm_base ?? null,
    descargado_utc: new Date().toISOString(),
    bbox_swne: BBOX,
    simplificacion: "Douglas-Peucker 0.00008° y coordenadas a 5 decimales",
    conteo: counts,
    bytes: Buffer.byteLength(body),
    sha256: sha256(body),
    uso: "Solo fondo cartográfico. No contiene detecciones, incendios ni resultados de modelos.",
  };
  writeFileSync(META, JSON.stringify(meta, null, 2) + "\n");
  console.log(JSON.stringify({ ...meta, consulta: undefined }, null, 2));
}

await main();
