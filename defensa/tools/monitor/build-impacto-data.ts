/**
 * Genera data/monitor/impacto.json desde el contrato del Frente E (panel de impacto).
 * Verifica contrato, manifiesto e imágenes por SHA-256. No copia las exclusiones ni la temporalidad:
 * el panel no depende del reproductor. Las imágenes de public/impacto son reducciones de los originales verificados.
 *   node tools/monitor/build-impacto-data.ts
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");
const DIR = process.env.SAPI_V301E_DIR ?? "C:/SAPI-COORDINACION/OPERACIONES/DEFENSA-FINAL/OPERACION-07/V301/E";
const sha = (f: string) => createHash("sha256").update(readFileSync(join(DIR, f))).digest("hex");
const exigir = (f: string, esperado: string) => {
  if (sha(f) !== esperado) throw new Error(`Frente E: ${f} no coincide con el SHA-256 esperado`);
};
exigir("datos/contrato_panel_impacto_v301e.json", "dadf8d860b22f87af25a1b2b414390d85921a7c76a9c9fb21b96ccd4f20b7791");
exigir("MANIFIESTO-FUENTES-FRENTE-E.json", "ccbc00b3a27b690945fce6c6b9f8cb109fa437c44b04bb4ba08e11f6e6bd6935");

const c = JSON.parse(readFileSync(join(DIR, "datos/contrato_panel_impacto_v301e.json"), "utf8")) as {
  schema: string;
  regla_de_oro: string;
  certeza: Record<string, string>;
  indicadores: Record<string, unknown>[];
  imagenes: { id: string; archivo: string; sha256: string }[];
  fuentes: { id: string; titulo: string; tipo: string; url: string; sha256: string; fecha_publicacion: string | null }[];
};
if (c.schema !== "sapi-v301-frente-e-impacto-v1" || c.indicadores.length !== 16 || c.imagenes.length !== 2) throw new Error("Contrato del panel de impacto inesperado");
const WEB: Record<string, string> = { IMG01: "/impacto/img01-modis-20240203.jpg", IMG02: "/impacto/img02-sentinel2-swir-20240207.jpg" };
for (const i of c.imagenes) exigir(i.archivo, i.sha256);
// Las reducidas se generan con tools/monitor/impacto-imagenes.py; aquí se exige que coincidan byte a byte.
const REDUCIDAS = JSON.parse(readFileSync(join(ROOT, "tools/monitor/impacto-imagenes.json"), "utf8")) as { imagenes: { id: string; original_sha256: string; salida: string; sha256: string; ancho: number; alto: number }[] };
const reducidas = new Map(
  c.imagenes.map((i) => {
    const x = REDUCIDAS.imagenes.find((q) => q.id === i.id);
    if (!x || x.original_sha256 !== i.sha256) throw new Error(`Sin registro de reducción para ${i.id}`);
    if (createHash("sha256").update(readFileSync(join(ROOT, x.salida))).digest("hex") !== x.sha256) throw new Error(`La imagen reducida ${x.salida} no coincide con su hash`);
    return [i.id, x] as const;
  }),
);

const out = {
  meta: { schema: c.schema, contrato: "dadf8d860b22f87af25a1b2b414390d85921a7c76a9c9fb21b96ccd4f20b7791", reglaDeOro: c.regla_de_oro, certeza: c.certeza },
  indicadores: c.indicadores,
  imagenes: c.imagenes.map((i) => ({ ...i, web: WEB[i.id]!, reducida_sha256: reducidas.get(i.id)!.sha256 })),
  fuentes: c.fuentes.map((f) => ({ id: f.id, titulo: f.titulo, tipo: f.tipo, url: f.url, sha256: f.sha256, publicada: f.fecha_publicacion })),
};
const txt = JSON.stringify(out);
if (/desaparecid/i.test(txt)) throw new Error("El panel no puede incluir cifras de personas desaparecidas");
writeFileSync(join(ROOT, "data/monitor/impacto.json"), txt);
console.log(`impacto: ${out.indicadores.length} indicadores, ${out.imagenes.length} imágenes, ${out.fuentes.length} fuentes`);
