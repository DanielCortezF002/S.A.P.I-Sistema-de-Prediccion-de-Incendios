/**
 * Sonda: ¿funciona el export abriendo out/<ruta>/index.html con doble clic
 * (file://)? Abre cada página con Chromium (Playwright) SIN servidor y
 * comprueba CSS aplicado, hidratación (navegación por teclado / mapa
 * interactivo) y recursos fallidos. Informa; no forma parte de la suite.
 *
 *   npm run probe:file
 */
import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "../lib/util.ts";

const OUT = join(ROOT, "out");
if (!existsSync(join(OUT, "index.html"))) {
  console.error("Falta out/: ejecuta npm run build:offline");
  process.exit(1);
}

const browser = await chromium.launch();
const results: Record<string, unknown>[] = [];
for (const route of ["", "presentacion", "dashboard"]) {
  const page = await browser.newPage();
  const failed: string[] = [];
  page.on("requestfailed", (r) => failed.push(r.url().replace(pathToFileURL(OUT).href, "out")));
  const url = pathToFileURL(join(OUT, route, "index.html")).href;
  await page.goto(url);
  await page.waitForTimeout(1500);
  const cssApplied = await page.evaluate(() => getComputedStyle(document.body).backgroundColor === "rgb(27, 36, 48)");
  let interactive = false;
  if (route === "presentacion") {
    await page.keyboard.press("ArrowRight");
    interactive = (await page.locator("[data-testid='deck-position']").textContent())?.trim() === "2 / 4";
  } else if (route === "dashboard") {
    const rect = page.locator("rect[data-cell='VP-038']");
    if ((await rect.count()) > 0) {
      await rect.click({ force: true, timeout: 3000 }).catch(() => undefined);
      await page.waitForTimeout(300);
      interactive = page.url().endsWith("#celda/VP-038");
    }
  } else {
    interactive = true;
  }
  results.push({
    ruta: `/${route}`,
    css_aplicado: cssApplied,
    interactivo: interactive,
    recursos_fallidos: failed.length,
    ejemplo: failed[0] ?? null,
  });
  await page.close();
}
await browser.close();
console.table(results);
const ok = results.every((r) => r.css_aplicado && r.interactivo && r.recursos_fallidos === 0);
console.log(ok ? "file:// FUNCIONA" : "file:// NO FUNCIONA con el export de Next (usar tools/serve-offline.*)");
