/**
 * Verifica el respaldo offline del monitor: out/ completo, SHA256SUMS íntegro,
 * recursos locales presentes y ninguna referencia remota de carga.
 *
 *   npm run monitor:verify-offline
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { ROOT, sha256 } from "../lib/util.ts";

const OUT = join(ROOT, "out");
const problems: string[] = [];
const need = ["monitor/index.html", "cartografia/valparaiso-osm.json", "SHA256SUMS", "MANIFEST.json"];
for (const f of need) if (!existsSync(join(OUT, f))) problems.push(`falta out/${f}`);

if (existsSync(join(OUT, "SHA256SUMS"))) {
  let n = 0;
  for (const ln of readFileSync(join(OUT, "SHA256SUMS"), "utf8").split("\n")) {
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(ln.trim());
    if (!m) continue;
    n++;
    const p = join(OUT, m[2]!);
    if (!existsSync(p)) problems.push(`falta ${m[2]}`);
    else if (sha256(readFileSync(p)) !== m[1]) problems.push(`hash distinto: ${m[2]}`);
  }
  console.log(`SHA256SUMS: ${n} archivos comprobados`);
}

// HTML/CSS: cargas remotas. JS: fetch/import dinámico remotos (los enlaces de atribución de MapLibre en el bundle son texto, no cargas).
const REMOTE_MARKUP = /(?:src|href)\s*=\s*["']https?:\/\/|url\(\s*["']?https?:\/\/|@import\s+["']https?:\/\//i;
const REMOTE_JS = /fetch\(\s*["'`]https?:\/\/|import\(\s*["'`]https?:\/\/|importScripts\(\s*["'`]https?:\/\//i;
const walk = (d: string): string[] => readdirSync(d).flatMap((x) => (statSync(join(d, x)).isDirectory() ? walk(join(d, x)) : [join(d, x)]));
if (existsSync(OUT)) {
  for (const f of walk(OUT)) {
    const r = relative(OUT, f).split(sep).join("/");
    const txt = /\.(html|css|js)$/.test(r) ? readFileSync(f, "utf8") : "";
    if (/\.(html|css)$/.test(r) && REMOTE_MARKUP.test(txt)) problems.push(`referencia remota de carga en ${r}`);
    if (/\.js$/.test(r) && REMOTE_JS.test(txt)) problems.push(`carga remota (fetch/import) en ${r}`);
  }
}
if (problems.length > 0) {
  console.error(`Respaldo offline NO verificado:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("Respaldo offline verificado: out/ íntegro, recursos locales presentes y sin referencias remotas de carga.");
