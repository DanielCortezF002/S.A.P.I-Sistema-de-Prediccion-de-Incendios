import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOTS = join(process.cwd(), "evidence", "monitor", "capturas-op14", "base");
mkdirSync(SHOTS, { recursive: true });

async function open(page: Page) {
  const errors: string[] = [];
  const external: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!["127.0.0.1", "localhost"].includes(u.hostname) && u.protocol.startsWith("http")) external.push(r.url());
  });
  await page.goto("/monitor/");
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.waitForTimeout(1200);
  return { errors, external };
}

const clockT = async (page: Page) => Number(await page.getByTestId("clock").getAttribute("data-t"));

/** Píxeles opacos del canvas vectorial: evita aceptar un mapa en blanco. */
async function paintedPixels(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = document.querySelectorAll<HTMLCanvasElement>("[data-testid=monitor-map] canvas")[2]!;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 40) n++;
    return n;
  });
}

test.describe("Tercer monitor territorial histórico", () => {
  test("identifica de forma visible lo histórico, lo reprocesado y lo no simulado", async ({ page }) => {
    const { errors, external } = await open(page);
    await expect(page.getByText("REPRODUCCIÓN HISTÓRICA")).toBeVisible();
    await expect(page.getByText("No es tiempo real · no es una predicción")).toBeVisible();
    const prov = page.getByTestId("provenance");
    await expect(prov).toContainText("OBSERVADO");
    await expect(prov).toContainText("REPROCESADO");
    await expect(prov).toContainText("VISUALIZACIÓN");
    await expect(prov).toContainText("Ninguno");
    await expect(page.getByTestId("disclaimer")).toContainText("No muestra probabilidades ni predicciones");
    await expect(page.getByTestId("disclaimer")).toContainText("no son una simulación de propagación");
    expect(await page.getByText(/riesgo actual/i).count()).toBe(0);
    // «Probabilidad de incendio» solo puede aparecer negada.
    for (const t of await page.getByText(/probabilidad de incendio/i).allInnerTexts()) expect(t).toMatch(/no (es )?probabilidad de incendio/i);
    expect(external, "sin peticiones externas (respaldo offline)").toEqual([]);
    expect(errors).toEqual([]);
  });

  test("rotula cobertura, viento extendido, ráfagas ERA5 y confianza baja (condiciones P2 del auditor)", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("coverage-note")).toContainText("no cubre el foco principal");
    await expect(page.getByTestId("coverage-note")).toContainText("136 de las 460");
    await expect(page.getByTestId("coverage")).toContainText("59 fuera del encuadre");
    await expect(page.getByTestId("coverage")).toContainText("no se evaluó si pertenecen al complejo de Valparaíso");
    await expect(page.getByTestId("provenance")).toContainText("solo dentro de su recuadro");
    await expect(page.getByTestId("era-station")).toContainText("sin interpolar");
    await expect(page.getByTestId("era-station")).toContainText("El DMC no registra ráfagas");
    await page.getByTestId("jump-pico").click();
    await expect(page.getByTestId("era-station")).toContainText("ráfaga ERA5");
    await page.getByTestId("fold-leyenda").locator("> summary").click();
    await expect(page.getByText("confianza baja", { exact: false }).first()).toBeVisible();
    await expect(page.getByText("VERIFICADO EN DATASET")).toBeVisible();
  });

  test("el mapa se dibuja: matriz, estación y viento", async ({ page }) => {
    await open(page);
    expect(await paintedPixels(page)).toBeGreaterThan(5000);
    await page.screenshot({ path: join(SHOTS, "01-previo-1920x1080.png") });
  });

  test("condiciones previas y durante el evento", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("monitor")).toHaveAttribute("data-fase", "previo");
    await expect(page.getByTestId("phase")).toHaveText("CONDICIONES PREVIAS");
    await page.getByTestId("jump-t0").click();
    await expect(page.getByTestId("monitor")).toHaveAttribute("data-fase", "evento");
    await expect(page.getByTestId("phase")).toHaveText("DURANTE EL EVENTO");
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SHOTS, "02-inicio-reportado.png") });
    await page.getByTestId("jump-pico").click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(SHOTS, "03-pico-detecciones.png") });
    await page.getByTestId("jump-fin").click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SHOTS, "04-fin-ventana.png") });
  });

  test("el indicador 30-30-30 se muestra en la estación como regla práctica, con el mayor cumplimiento observado", async ({ page }) => {
    await open(page);
    await page.getByTestId("jump-c303030").click();
    await page.waitForTimeout(600);
    await expect(page.getByTestId("station")).toContainText("OBSERVADO");
    await expect(page.getByTestId("station")).toContainText("regla práctica, no probabilidad");
    await expect(page.getByTestId("crit")).toContainText("T ≥ 30 °C: cumple");
    await expect(page.getByTestId("crit")).toContainText("Viento ≥ 30 km/h: no cumple");
    await page.screenshot({ path: join(SHOTS, "08-indicador-30-30-30.png") });
  });

  test("reproducir, pausar y cambiar velocidad", async ({ page }) => {
    await open(page);
    await page.getByTestId("speed").selectOption("8");
    const t0 = await clockT(page);
    await page.getByTestId("play").click();
    await page.waitForTimeout(1500);
    const t1 = await clockT(page);
    expect(t1).toBeGreaterThan(t0 + 3_600_000 * 4);
    await page.getByTestId("play").click();
    const tp = await clockT(page);
    await page.waitForTimeout(700);
    expect(await clockT(page)).toBe(tp);
    await page.keyboard.press("ArrowRight");
    expect(await clockT(page)).toBe(tp + 3_600_000);
  });

  test("línea temporal accesible por teclado", async ({ page }) => {
    await open(page);
    const scrub = page.getByTestId("scrub");
    await scrub.focus();
    const a = await clockT(page);
    await page.keyboard.press("ArrowRight");
    expect(await clockT(page)).toBeGreaterThan(a);
    await expect(scrub).toHaveAttribute("aria-valuetext", /UTC/);
  });

  test("seleccionar una celda por clic y por lista", async ({ page }) => {
    await open(page);
    await page.getByTestId("jump-pico").click();
    await page.getByTestId("cellselect").selectOption("VP-017");
    await expect(page.getByTestId("cell")).toContainText("VP-017");
    await expect(page.getByTestId("cell")).toContainText("Detecciones hasta ahora");
    await page.getByTestId("cellselect").selectOption("");
    const box = (await page.getByTestId("monitor-map").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.45);
    await expect(page.getByTestId("cell").locator("h2")).toContainText(/VP-0\d\d/);
    await page.screenshot({ path: join(SHOTS, "05-celda-seleccionada.png") });
  });

  test("capas y ventana de la matriz", async ({ page }) => {
    await open(page);
    await page.getByTestId("jump-pico").click();
    await page.waitForTimeout(500);
    const withAll = await paintedPixels(page);
    for (const k of ["semaforo", "goes", "matriz", "extension", "focos", "flechas", "particulas", "estacion"]) await page.getByTestId(`layer-${k}`).uncheck();
    await page.waitForTimeout(500);
    expect(await paintedPixels(page)).toBeLessThan(withAll / 4);
    await page.getByTestId("layer-matriz").check();
    await page.getByTestId("cellwindow").selectOption("0");
    await page.waitForTimeout(400);
    expect(await paintedPixels(page)).toBeGreaterThan(500);
  });

  test("extensión descriptiva: distingue la matriz académica y permite ver Peñuelas", async ({ page }) => {
    await open(page);
    await page.getByTestId("jump-pico").click();
    await page.waitForTimeout(500);
    const ext = page.getByTestId("extension");
    await ext.locator("> summary").click();
    await expect(ext).toContainText("No modifica ni forma parte");
    await expect(ext).toContainText("no agrupa focos por incendio");
    await expect(ext).toContainText("Las Tablas no figura en la cartografía OSM local");
    await expect(page.getByTestId("extension-list").locator("li")).toHaveCount(7);
    await expect(page.getByTestId("layer-extension")).toBeChecked();
    await page.getByTestId("focus-sur").click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(SHOTS, "09-extension-sector-sur.png") });
    await page.getByTestId("ext--1-1").click();
    await expect(page.getByTestId("cell")).toContainText("EXTENSIÓN DESCRIPTIVA");
    await expect(page.getByTestId("cell")).toContainText("No pertenece a la matriz académica");
    await expect(page.getByTestId("cell")).toContainText("no se atribuyen a un mismo incendio");
    await expect(page.getByTestId("cell").locator("h2")).toContainText("EXT r-1 c1");
    await page.getByTestId("focus-matriz").click();
    await page.getByTestId("focus-todo").click();
    await page.getByTestId("layer-extension").uncheck();
    await page.getByTestId("cellselect").selectOption("VP-017");
    await expect(page.getByTestId("cell").locator("h2")).toContainText("VP-017");
  });

  test("inicio guiado por parámetros: salto, velocidad, reproducción y pantalla completa", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto("/monitor/?t=pico&speed=2&play=1&fs=1");
    await expect(page.getByTestId("start")).toBeVisible();
    await page.screenshot({ path: join(SHOTS, "10-inicio-guiado.png") });
    const t0 = Date.UTC(2024, 1, 3, 5, 0);
    await expect(page.getByTestId("clock")).toHaveAttribute("data-t", String(t0));
    await expect(page.getByTestId("speed")).toHaveValue("2");
    await page.getByTestId("start-fs").click();
    await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "1");
    await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(1200);
    expect(await clockT(page)).toBeGreaterThan(t0);
    await page.getByTestId("play").click();
    expect(errors).toEqual([]);
  });

  test("pantalla completa", async ({ page }) => {
    await open(page);
    await page.getByTestId("fullscreen").click();
    await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "1");
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(SHOTS, "06-pantalla-completa.png") });
    await page.keyboard.press("f");
    await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "0");
  });

  test("funciona sin red externa y sin errores en 1366×768", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const { errors, external } = await open(page);
    await page.getByTestId("jump-pico").click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(SHOTS, "07-1366x768.png") });
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("la reproducción llega al final de la ventana y se detiene", async ({ page }) => {
    // 288 h: desde el pico quedan unos 90 h de reloj; con cuadros lentos tarda más que a velocidad nominal.
    test.setTimeout(75_000);
    await open(page);
    await page.getByTestId("jump-pico").click();
    await page.getByTestId("speed").selectOption("8");
    await page.getByTestId("play").click();
    await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false", { timeout: 45_000 });
    const fin = Date.UTC(2024, 1, 6, 23, 0);
    expect(await clockT(page)).toBe(fin);
  });
});
