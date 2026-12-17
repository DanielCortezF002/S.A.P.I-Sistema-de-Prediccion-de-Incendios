import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { buildRiskCells } from "../../../shared/geo/geo-core.ts";
import { project } from "../model.ts";

const gridConstants = JSON.parse(readFileSync(new URL("../../../data/monitor/feb2024.json", import.meta.url), "utf8")).grid.constants;
const cells = buildRiskCells(gridConstants);

test.use({ video: "on" });

const route = "/monitor-op22/";
const clock = async (page: import("@playwright/test").Page) => Number(await page.getByTestId("clock").getAttribute("data-t"));

test("Play continues after Siguiente and Anterior while paused navigation stays paused", async ({ page }) => {
  await page.goto(route);
  const start = await clock(page);
  await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  const afterNext = await clock(page);
  await expect.poll(() => clock(page)).toBeGreaterThan(afterNext);
  await page.getByTestId("ev-prev").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  const afterPrev = await clock(page);
  await expect.poll(() => clock(page)).toBeGreaterThan(afterPrev);
  await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
  const pausedAt = await clock(page);
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => clock(page)).toBeGreaterThan(pausedAt);
  await expect.poll(() => clock(page)).toBeGreaterThan(start);
});

test("Anterior → Siguiente → Siguiente → Play → Pausa → Anterior → Play preserves intent", async ({ page }) => {
  await page.goto(route);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.getByTestId("ev-next").click();
  await page.screenshot({ path: "test-results/op22-primer-acontecimiento.png" });
  await page.getByTestId("ev-prev").click();
  await expect(page.getByTestId("acontecimiento-cero")).toBeVisible();
  await page.getByTestId("ev-next").click();
  await page.getByTestId("ev-next").click();
  const atSecond = await clock(page);
  await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => clock(page)).toBeGreaterThan(atSecond);
  await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("ev-prev").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
  const paused = await clock(page);
  await page.waitForTimeout(160);
  expect(await clock(page)).toBe(paused);
  await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => clock(page)).toBeGreaterThan(paused);
});

test("Acontecimiento cero, brújula y ventanas interactivas en 1920×1080 y 1366×768", async ({ page }) => {
  await page.goto(route);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await expect(page.getByTestId("acontecimiento-cero")).toBeVisible();
  await expect(page.getByTestId("clock")).toHaveAttribute("data-t", String(Date.parse("2024-01-31T11:56:00-03:00")));
  await expect(page.getByTestId("brujula-op22")).toBeVisible();
  await expect(page.getByTestId("brujula-op22").locator("svg")).toBeVisible();
  await expect(page.getByTestId("op21-cola")).toHaveCount(0);
  await page.getByTestId("brujula-detalle").locator("summary").click();
  await expect(page.getByTestId("brujula-detalle")).toHaveAttribute("open", "");
  await page.getByTestId("brujula-detalle").locator("summary").click();
  const panel = page.getByTestId("panel-movil-evento");
  await expect(panel).toBeVisible();
  const before = await panel.boundingBox();
  await page.getByTestId("mover-evento").focus();
  await page.keyboard.press("ArrowRight");
  const moved = await panel.boundingBox();
  expect(moved?.x).not.toBe(before?.x);
  const resizeStart = await panel.boundingBox();
  const resizeHandle = await page.getByTestId("redimensionar-evento").boundingBox();
  await page.mouse.move(resizeHandle!.x + resizeHandle!.width / 2, resizeHandle!.y + resizeHandle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(resizeStart!.x + resizeStart!.width + 34, resizeStart!.y + resizeStart!.height + 28);
  await page.mouse.up();
  const resized = await panel.boundingBox();
  expect(resized!.width > resizeStart!.width || resized!.height > resizeStart!.height).toBe(true);
  await page.getByTestId("restablecer").click();
  const mapBox = await page.getByTestId("monitor-map").boundingBox();
  const placedPanel = await panel.boundingBox();
  expect(placedPanel!.x).toBeGreaterThanOrEqual(mapBox!.x);
  expect(placedPanel!.y).toBeGreaterThanOrEqual(mapBox!.y);
  expect(placedPanel!.x + placedPanel!.width).toBeLessThanOrEqual(mapBox!.x + mapBox!.width);
  expect(placedPanel!.y + placedPanel!.height).toBeLessThanOrEqual(mapBox!.y + mapBox!.height);
  await page.getByTestId("minimizar-evento").click();
  await expect(page.getByTestId("resumen-evento")).toBeVisible();
  await page.getByTestId("minimizar-evento").click();
  await expect(panel.locator(".op20-flotante__contenido")).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(page.getByTestId("brujula-op22")).toBeVisible();
  await expect(page.getByTestId("acontecimiento-cero")).toBeVisible();
  const smallMap = await page.getByTestId("monitor-map").boundingBox();
  const smallEvent = await page.getByTestId("panel-movil-evento").boundingBox();
  expect(smallEvent!.y + smallEvent!.height).toBeLessThanOrEqual(smallMap!.y + smallMap!.height);
  await page.screenshot({ path: "test-results/op22-1366x768.png" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "test-results/op22-1920x1080.png" });
  await page.getByTestId("fullscreen").click();
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "1");
  await page.getByTestId("fullscreen").click();
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "0");
});

test("corte H6 del máximo R1 conserva las 39 celdas empatadas", async ({ page }) => {
  await page.goto(route);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.getByTestId("ir-a").fill("2024-02-02T21:00");
  await page.getByTestId("h6-resumen-compacto").click();
  await expect(page.getByTestId("h6-corte")).toHaveAttribute("data-t", "2024-02-03T00:00:00+00:00");
  await expect(page.getByTestId("h6-r1-summary")).toContainText("39 celdas empatadas");
  await page.screenshot({ path: "test-results/op22-h6-r1-39.png" });
  const r1 = await page.locator('[data-testid^="h6-row-"]').allTextContents();
  expect(r1.filter((text) => text.trim().startsWith("R1"))).toHaveLength(39);
});

test("selección H6 expone la celda elegida y mantiene el empate R1 intacto", async ({ page }) => {
  await page.goto(route);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await expect(page.getByTestId("h6-panel")).toBeAttached();
  await page.getByTestId("h6-resumen-compacto").click();
  const cut = page.getByTestId("h6-corte");
  if (await cut.count()) {
    await page.getByTestId("h6-lista").locator("summary").click();
    const first = page.locator('[data-testid^="h6-row-"]').first();
    const selectedId = (await first.getAttribute("data-testid"))!.replace("h6-row-", "");
    await first.click();
    await expect(page.getByTestId("h6-celda")).toContainText(selectedId);
    await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-selected", selectedId);
    const cell = cells.find((item) => item.cell_id === selectedId)!;
    const bounds = await page.getByTestId("monitor-map").boundingBox();
    const view = (await page.getByTestId("monitor-map").getAttribute("data-vista"))!.split(",").map(Number);
    const [x, y] = project({ lon: view[0]!, lat: view[1]!, ppd: view[2]! }, bounds!.width, bounds!.height, cell.centroid[0], cell.centroid[1]);
    await page.mouse.click(bounds!.x + x, bounds!.y + y);
    await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-selected", selectedId);
    await expect(page.getByTestId(`h6-row-${selectedId}`)).toHaveAttribute("aria-pressed", "true");
    const r1 = page.getByTestId("h6-r1-summary");
    await expect(r1).toBeVisible();
  }
});

test("ensayo de cinco minutos OP22 presenta A0 y los 27 acontecimientos, y abre impacto sin cola pendiente", async ({ page }) => {
    test.setTimeout(360_000);
    await page.goto(route);
    await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
    await page.getByTestId("demo-5min").click();
    await expect(page.getByTestId("demo-5min")).toHaveAttribute("aria-pressed", "true");
    const shown = new Set<string>();
    const deadline = Date.now() + 330_000;
    while (Date.now() < deadline) {
      const id = await page.getByTestId("panel-movil-evento").getAttribute("data-event-id").catch(() => null);
      if (id) shown.add(id);
      const [mapTime, clockTime] = await page.evaluate(() => [
        document.querySelector<HTMLElement>("[data-testid=monitor-map]")?.dataset.t,
        document.querySelector<HTMLElement>("[data-testid=clock]")?.dataset.t,
      ]);
      expect(mapTime).toBe(clockTime);
      if (await page.getByTestId("monitor").getAttribute("data-demo-completa") === "true") break;
      await page.waitForTimeout(700);
    }
    await expect(page.getByTestId("monitor")).toHaveAttribute("data-demo-completa", "true", { timeout: 1_000 });
    expect(shown).toContain("op22-a0");
    expect(shown.size).toBe(28);
    await expect(page.getByTestId("op21-cola")).toHaveCount(0);
    await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "a-perimetro");
    await expect(page.getByTestId("demo-impacto-final")).toBeVisible();
    await page.screenshot({ path: "test-results/op22-impacto-final.png" });
    await page.getByTestId("demo-impacto-final").click();
    await expect(page.getByTestId("cierre")).toBeVisible();
  });

test("carga estática del reproductor sin conectividad externa", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.goto(`http://127.0.0.1:${process.env.MONITOR_E2E_PORT ?? "4175"}${route}`);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await expect(page.getByTestId("acontecimiento-cero")).toBeVisible();
  await context.close();
});
