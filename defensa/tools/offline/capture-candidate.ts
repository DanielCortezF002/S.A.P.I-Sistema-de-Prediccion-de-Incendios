import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect, type Browser, type Page } from "@playwright/test";

const destination = process.argv[2] ?? "";
if (!destination) throw new Error("Indica la carpeta de capturas.");
const origin = `http://127.0.0.1:${Number(process.argv[3] ?? 4191)}`;
await mkdir(destination, { recursive: true });
const hashes: string[] = [];
const external: string[] = [];

async function capture(page: Page, name: string) {
  const file = `${name}.png`;
  const path = join(destination, file);
  await page.screenshot({ path, animations: "disabled" });
  const bytes = await readFile(path);
  hashes.push(`${createHash("sha256").update(bytes).digest("hex")}  ${file}`);
}

async function pageFor(browser: Browser, width: number, height: number, mobile = false) {
  const page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile,
    locale: "es-CL", reducedMotion: "reduce", serviceWorkers: "block",
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin || url.protocol === "blob:" || url.protocol === "data:") return route.continue();
    external.push(url.href);
    return route.abort();
  });
  return page;
}

const browser = await chromium.launch();
try {
  const desktop = await pageFor(browser, 1920, 1080);
  await desktop.goto(`${origin}/presentacion/#s/11/1/1`);
  await expect(desktop.getByTestId("presentacion")).toHaveAttribute("data-diapositiva", "d1-risk");
  await capture(desktop, "01-escritorio-deck-risk");
  await desktop.getByTestId("abrir-demo-risk").click();
  const dashboard = desktop.frameLocator(".demo__frame");
  await expect(dashboard.getByTestId("cell-panel").getByRole("heading")).toHaveText("VP-038");
  await expect(dashboard.getByTestId("grid-map").locator("rect[data-cell]")).toHaveCount(50);
  await expect(dashboard.locator("[data-visual='estacion']")).toContainText("Selección provisional para T");
  await capture(desktop, "02-escritorio-mapa-y-retorno");
  await dashboard.locator("[data-visual='estacion']").evaluate((section) => section.scrollIntoView({ block: "center" }));
  await capture(desktop, "08-escritorio-matriz-y-dmc");

  await desktop.goto(`${origin}/dashboard/#celda/VP-038`);
  await expect(desktop.locator("[data-rank-row]")).toHaveCount(50);
  await desktop.locator("[data-visual='ranking']").evaluate((section) => {
    section.scrollIntoView({ block: "start" });
    window.scrollBy(0, -80);
  });
  await capture(desktop, "03-escritorio-ranking-h6");

  await desktop.goto(`${origin}/operaciones/#reconstruccion`);
  await expect(desktop.getByTestId("kpi-detecciones")).toHaveText("355");
  await expect(desktop.getByTestId("ops-reconstruction-ranking-pending")).toBeVisible();
  await expect(desktop.getByTestId("ops-map")).toHaveAttribute("data-map-state", "listo");
  // Las teselas de GeoJSON se pintan en un trabajador después del estado «listo».
  await desktop.waitForTimeout(900);
  await capture(desktop, "04-escritorio-reconstruccion-pendiente");

  const mobile = await pageFor(browser, 390, 844, true);
  await mobile.goto(`${origin}/presentacion/#s/11/1/1`);
  await expect(mobile.getByTestId("presentacion")).toHaveAttribute("data-zoom", "Z3");
  await capture(mobile, "05-movil-deck-risk");
  await mobile.getByTestId("abrir-demo-risk").tap();
  const mobileDashboard = mobile.frameLocator(".demo__frame");
  await expect(mobileDashboard.getByTestId("grid-map").locator("rect[data-cell]")).toHaveCount(50);
  await mobileDashboard.locator("[data-visual='mapa']").evaluate((section) => {
    section.scrollIntoView({ block: "start" });
    window.scrollBy(0, -205);
  });
  await capture(mobile, "06-movil-mapa-y-retorno");
  await mobile.getByTestId("volver-demo").tap();
  await expect(mobile.getByTestId("presentacion")).toHaveAttribute("data-pos", "10/0/0");

  await mobile.goto(`${origin}/dashboard/`);
  await mobile.getByRole("button", { name: "3 feb 2024 · día legado" }).tap();
  await expect(mobile.getByTestId("legacy-observation")).toContainText("355");
  await expect(mobile.getByTestId("ranking-cut-pending")).toBeVisible();
  await expect(mobile.locator("[data-rank-row]")).toHaveCount(0);
  await mobile.locator("[data-visual='observacion-legada']").evaluate((section) => section.scrollIntoView({ block: "center" }));
  await capture(mobile, "07-movil-observacion-y-ranking-pendiente");

  assert.deepEqual(external, []);
  await writeFile(join(destination, "SHA256SUMS"), hashes.join("\n") + "\n");
  console.log(hashes.join("\n"));
} finally {
  await browser.close();
}
