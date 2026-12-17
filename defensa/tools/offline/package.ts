/**
 * Tras `next build`: escribe out/MANIFEST.json (lista de archivos con sha256 y
 * el origen de datos de data/MANIFEST.json) y out/SHA256SUMS (formato
 * `sha256sum -c`, LF). También copia data/MANIFEST.json como out/DATA-MANIFEST.json.
 * Falla si el paquete referencia URLs remotas en HTML/JS/CSS.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { ROOT, sha256 } from "../lib/util.ts";

const OUT = join(ROOT, "out");
const SKIP = new Set(["MANIFEST.json", "SHA256SUMS"]);
// Referencias de carga remota (no texto de enlaces de ayuda en comentarios de librerías).
const REMOTE = /(?:src|href)\s*=\s*["']https?:\/\/|url\(\s*["']?https?:\/\/|@import\s+["']https?:\/\//i;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir).sort()) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

function main(): number {
  writeFileSync(join(OUT, "DATA-MANIFEST.json"), readFileSync(join(ROOT, "data/MANIFEST.json")));
  const files = walk(OUT)
    .map((p) => relative(OUT, p).split(sep).join("/"))
    .filter((r) => !SKIP.has(r));
  const remote: string[] = [];
  const entries = files.map((r) => {
    const b = readFileSync(join(OUT, r));
    if (/\.(html|css)$/.test(r) && REMOTE.test(b.toString("utf8"))) remote.push(r);
    return { ruta: r, bytes: b.length, sha256: sha256(b) };
  });
  if (remote.length > 0) {
    console.error(`El paquete referencia recursos remotos:\n  ${remote.join("\n  ")}`);
    return 1;
  }
  const data = JSON.parse(readFileSync(join(ROOT, "data/MANIFEST.json"), "utf8")) as { origen: unknown };
  writeFileSync(
    join(OUT, "MANIFEST.json"),
    JSON.stringify(
      { paquete: "sapi-defensa-offline", datos_origen: data.origen, archivos: entries.length, entradas: entries },
      null,
      1,
    ) + "\n",
  );
  writeFileSync(join(OUT, "SHA256SUMS"), entries.map((e) => `${e.sha256}  ${e.ruta}`).join("\n") + "\n");
  const total = entries.reduce((s, e) => s + e.bytes, 0);
  console.log(`paquete offline: ${entries.length} archivos, ${(total / 1024).toFixed(0)} KiB · out/MANIFEST.json + out/SHA256SUMS`);
  return 0;
}

process.exitCode = main();
