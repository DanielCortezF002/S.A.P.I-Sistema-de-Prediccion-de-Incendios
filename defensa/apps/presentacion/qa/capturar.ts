/**
 * Capturas reales (PNG) de cada diapositiva sobre el export estático servido en local.
 * Uso: npm run build:offline && node apps/presentacion/qa/capturar.ts [--solo-1920]
 * Salida: apps/presentacion/qa/capturas/{1920x1080,390x844}/NN-<sección>-<diapositiva>.png
 * Red externa bloqueada: cualquier petición fuera de 127.0.0.1 aborta la captura.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { deck } from "../contenido/deck.ts";
import { diapositivaDe, indicePlano, numBeats, posAHash } from "../motor/motor.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, "..", "..", "..");
const PUERTO = 4179;
const BASE = `http://127.0.0.1:${PUERTO}`;

/** Diapositivas que también se capturan en 390 × 844 (teléfono). */
const MOVIL = new Set(["portada", "pregunta", "objetivos-especificos", "celda", "viabilidad", "plano", "cronologia", "terreno", "d1-risk", "cumplimiento"]);

async function esperarServidor(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/`);
      if (r.ok) return;
    } catch {
      /* aún no */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("el servidor local no respondió");
}

const servidor = spawn(process.execPath, [join(RAIZ, "tools/serve-offline.ts"), join(RAIZ, "out"), String(PUERTO)], { stdio: "ignore" });
try {
  await esperarServidor();
  const navegador = await chromium.launch();
  const externas: string[] = [];
  const tamanos: Array<[number, number]> = process.argv.includes("--solo-1920") ? [[1920, 1080]] : [[1920, 1080], [390, 844]];
  for (const [w, h] of tamanos) {
    const ctx = await navegador.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await ctx.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === "127.0.0.1" || u.protocol === "data:" || u.protocol === "blob:") return route.continue();
      externas.push(u.href);
      return route.abort("blockedbyclient");
    });
    const page = await ctx.newPage();
    const dir = join(AQUI, "capturas", `${w}x${h}`);
    mkdirSync(dir, { recursive: true });
    const lista = indicePlano(deck);
    let n = 0;
    for (const e of lista) {
      n++;
      const dia = diapositivaDe(deck, e.pos);
      if (w < 1000 && !MOVIL.has(dia.id)) continue;
      // Último beat (todo visible), salvo si es un beat «play» que abriría la demo.
      const ultimo = numBeats(dia) - 1 - (dia.accion && dia.accion.beat === numBeats(dia) - 1 ? 1 : 0);
      const pos = { ...e.pos, b: Math.max(0, ultimo) };
      await page.goto(`${BASE}/presentacion/${posAHash(deck, pos)}`);
      await page.waitForSelector(`[data-testid="presentacion"][data-pos="${pos.s}/${pos.d}/${pos.b}"]`);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(150);
      const nombre = `${String(n).padStart(2, "0")}-${e.anexo ? "A" : e.clave.padStart(2, "0")}-${dia.id}.png`;
      await page.screenshot({ path: join(dir, nombre), fullPage: w < 1000 });
    }
    await ctx.close();
  }
  await navegador.close();
  if (externas.length) throw new Error(`peticiones externas: ${externas.join(", ")}`);
  console.log("capturas listas en", join(AQUI, "capturas"));
} finally {
  servidor.kill();
}
