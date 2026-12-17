/**
 * postbuild: Next 16 con `output: 'export'` escribe los payloads de segmento
 * RSC como carpetas (`dashboard/__next.dashboard/__PAGE__.txt`), pero el
 * cliente los pide con nombre plano (`dashboard/__next.dashboard.__PAGE__.txt`).
 * Un servidor estático sin reescrituras responde 404 a esos prefetch.
 * Este paso crea la copia con nombre plano junto a cada carpeta `__next.*`,
 * para que el export funcione en cualquier servidor estático (offline,
 * python http.server, Vercel) sin configuración.
 */
import { copyFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { ROOT } from "../lib/util.ts";

const OUT = join(ROOT, "out");

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else out.push(p);
  }
  return out;
}

function walkDirs(dir: string, visit: (d: string) => void): void {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (!statSync(p).isDirectory()) continue;
    if (n === "_next") continue;
    visit(p);
    walkDirs(p, visit);
  }
}

if (!existsSync(OUT)) {
  console.error("flatten-segments: no existe out/ (¿falló next build?)");
  process.exitCode = 1;
} else {
  let n = 0;
  walkDirs(OUT, (d) => {
    const name = d.split(sep).pop() as string;
    if (!name.startsWith("__next.")) return;
    const parent = join(d, "..");
    for (const f of filesUnder(d)) {
      const flat = name + "." + relative(d, f).split(sep).join(".");
      const target = join(parent, flat);
      if (!existsSync(target)) {
        copyFileSync(f, target);
        n++;
      }
    }
  });
  console.log(`flatten-segments: ${n} payloads de segmento con nombre plano`);
}
