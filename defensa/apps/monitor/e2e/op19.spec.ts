import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { activeCut } from "../op19.ts";
import type { RankingOP19 } from "../op19.ts";
import { riskCells } from "../model.ts";
import type { MonitorData } from "../model.ts";

const ranking = JSON.parse(readFileSync("data/op19/ranking.json", "utf8")) as RankingOP19;
const data = JSON.parse(readFileSync("data/monitor/feb2024.json", "utf8")) as MonitorData;

const shots = process.env.OP19_CAPTURAS;
const clock = async (page: Page) => Number(await page.getByTestId("clock").getAttribute("data-t"));
const urlAt = (t: string) => "/monitor-op19/?t=" + encodeURIComponent(t);
const limit = (t: string) => Date.parse(t);

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await expect(page.getByTestId("h6-panel")).toBeVisible();
}

async function shot(page: Page, file: string) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, file), animations: "disabled" });
}

test("las 50 celdas académicas y los 24 intervalos [T,T+6h) coinciden", () => {
  const cuts = ranking.cuts;
  const ids = riskCells(data).map((cell) => cell.cell_id).sort();
  expect(cuts).toHaveLength(24);
  expect(activeCut(cuts, limit("2024-01-31T23:59:59.999Z"))).toBeNull();
  expect(activeCut(cuts, limit("2024-02-07T00:00:00Z"))).toBeNull();
  expect(activeCut(cuts, NaN)).toBeNull();
  for (const [index, cut] of cuts.entries()) {
    const start = limit(cut.t_utc);
    expect(start).toBe(limit("2024-02-01T00:00Z") + index * 6 * 3_600_000);
    expect(limit(cut.end_utc) - start).toBe(6 * 3_600_000);
    expect(activeCut(cuts, start)).toBe(cut);
    expect(activeCut(cuts, limit(cut.end_utc) - 1)).toBe(cut);
    expect(activeCut(cuts, limit(cut.end_utc))).toBe(cuts[index + 1] ?? null);
    expect(cut.rows.map((cell) => cell.cell_id).sort()).toEqual(ids);
    expect(new Set(cut.rows.map((row) => row.score)).size).toBe(cut.score_levels);
    for (const row of cut.rows) {
      const tie = cut.rows.filter((item) => item.score === row.score);
      expect(row.display_rank).toBe(tie[0]?.rank);
      expect(row.tie_group_size).toBe(tie.length);
    }
  }
});

test("reloj histórico, leyenda y capa H6 offline", async ({ page, context, baseURL }) => {
  const remote: string[] = [];
  const errors: string[] = [];
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === new URL(baseURL!).origin) return route.continue();
    remote.push(route.request().url());
    return route.abort();
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.status() >= 400) errors.push(response.url()); });
  await open(page, urlAt("2024-01-31T23:59:59Z"));
  await expect(page.getByTestId("h6-sin-corte")).toBeVisible();
  await expect(page.getByTestId("h6-corte")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Límites del ejercicio" }).getByRole("listitem")).toHaveCount(6);
  await open(page, urlAt("2024-02-01T00:00:00Z"));
  await expect(page.getByTestId("h6-corte")).toHaveAttribute("data-t", "2024-02-01T00:00:00+00:00");
  await expect(page.getByTestId("h6-grupo").first()).toContainText("8 empatadas");
  await shot(page, "01-primer-corte-h6.png");
  await page.getByTestId("h6-toggle").uncheck();
  await expect(page.getByTestId("h6-corte")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Límites del ejercicio" }).getByRole("listitem")).toHaveCount(6);
  await page.getByTestId("h6-toggle").check();
  await expect(page.getByTestId("h6-corte")).toBeVisible();
  await page.getByTestId("ir-a").fill("2024-02-01T03:00");
  await expect(page.getByTestId("h6-corte")).toHaveAttribute("data-t", "2024-02-01T06:00:00+00:00");
  await page.getByTestId("ir-a").fill("2024-01-31T20:59");
  await expect(page.getByTestId("h6-sin-corte")).toBeVisible();
  await open(page, urlAt("2024-02-06T23:00:00Z"));
  await expect(page.getByTestId("h6-corte")).toHaveAttribute("data-t", "2024-02-06T18:00:00+00:00");
  await expect(page.getByTestId("h6-corte")).toContainText("2024-02-07 00:00 UTC");

  await page.getByTestId("buscar").fill("VP-021");
  await page.getByTestId("buscar-ir").click();
  await expect(page.getByTestId("h6-celda")).toContainText("VP-021 · R");
  await page.getByTestId("buscar").fill("V3-r3c8");
  await page.getByTestId("buscar-ir").click();
  await expect(page.getByTestId("h6-celda")).toContainText("fuera de la cobertura H6");
  expect(remote).toEqual([]);
  expect(errors).toEqual([]);
});

test("Siguiente recorre las pausas y sus eventos en orden, con Cierre automático al final", async ({ page }) => {
  await open(page, "/monitor-op19/");
  await page.getByTestId("guia-iniciar").click();
  await page.getByTestId("siguiente-inicio").click();
  const visited = [];
  const eventTimes = [];
  let last = 0;

  for (let i = 0; i < 40; i++) {
    const panel = page.getByTestId("pausa");
    if (await page.getByTestId("cierre").isVisible()) break;
    await expect(panel).toBeVisible();
    const item = page.getByTestId("pausa-evento");
    const id = await item.getAttribute("data-evento");
    const group = await panel.getAttribute("data-pausa");
    const time = await clock(page);
    expect(time).toBeGreaterThanOrEqual(last);
    expect(limit((await item.getAttribute("data-utc"))!)).toBeLessThanOrEqual(time);
    expect(await item.locator(".mon-pausa__cuando").innerText()).toContain("·");
    await expect(item.locator(".mon-pausa__fuente").first()).toContainText("Fuente:");
    await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
    if (id === "op19-aviso-3") await shot(page, "02-alerta-meteorologica.png");
    if (id === "i-t0") {
      await expect(page.getByTestId("op19-ignicion")).toBeVisible();
      await shot(page, "03-inicio-reportado.png");
    }
    if (id === "d-goes") {
      expect(time).toBe(limit("2024-02-02T15:10:21Z"));
      await shot(page, "04-primera-deteccion-goes.png");
    }
    if (group === "critico") await expect(page.getByTestId("posterior")).toHaveCount(0);
    if (id === "d-pico") await shot(page, "05-pasada-critica.png");
    visited.push({ id, group });
    eventTimes.push(limit((await item.getAttribute("data-utc"))!));
    last = time;
    await page.getByTestId("continuar").click();
  }
  expect([...new Set(visited.map((event) => event.group))]).toEqual([
    "avisos", "calor", "inicio", "goes", "respuesta", "pasada", "viento", "critico",
  ]);
  expect(new Set(visited.map((event) => event.id)).size).toBe(visited.length);
  expect(eventTimes).toEqual([...eventTimes].sort((a, b) => a - b));
  await expect(page.getByTestId("cierre")).toBeVisible();
  await expect(page.getByTestId("h6-corte")).toHaveCount(0);
});

test("botón Cierre carga geometría oficial visible en rojo sobre base oscura", async ({ page }) => {
  await open(page, "/monitor-op19/");
  const map = page.getByTestId("monitor-map");
  await expect(map).toHaveAttribute("data-posterior", "0");
  const redPixels = () => page.getByTestId("monitor-vectores").evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i]! >= 224 && pixels[i + 1]! >= 47 && pixels[i + 1]! <= 105 && pixels[i + 2]! <= 110 && pixels[i + 3]! > 200) count++;
    }
    return count;
  });
  expect(await redPixels()).toBe(0);
  await page.getByTestId("cierre-ver").click();
  await expect(page.getByTestId("cierre")).toBeVisible();
  await expect(map).toHaveAttribute("data-posterior", "1");
  await expect(page.getByTestId("monitor-vectores")).toHaveAccessibleName(/Perímetro oficial Copernicus EMSR715/);
  await expect.poll(redPixels).toBeGreaterThan(100);
  await expect(page.getByTestId("cierre-T-SUPERFICIE")).toBeVisible();
  await shot(page, "06-cierre-perimetro-oficial.png");
  await page.getByTestId("tab-aporte").click();
  await expect(page.getByTestId("aporte")).toContainText("Inferencia descriptiva dentro de muestra");
  await shot(page, "07-cierre-aporte.png");
  await page.getByTestId("cierre-cerrar").click();
  await expect(page.getByTestId("cierre")).toHaveCount(0);
  await expect(page.getByTestId("h6-corte")).toBeVisible();
});

test("pausa legible y siguiente accesible a 1366 × 768", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, "/monitor-op19/");
  await page.getByTestId("guia-iniciar").click();
  await page.getByTestId("siguiente-inicio").click();
  const pause = page.getByTestId("pausa");
  await expect(pause).toHaveAttribute("data-pausa", "avisos");
  await expect(pause.getByTestId("continuar")).toBeInViewport();
  await expect(page.getByTestId("h6-panel")).toBeInViewport();
  await pause.getByTestId("continuar").click();
  await expect(pause.getByTestId("pausa-evento")).toHaveAttribute("data-evento", "op19-aviso-1");
});

test("cronometraje automático real con presupuesto de 300 s", async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, "/monitor-op19/");
  await page.getByTestId("guia-iniciar").click();
  const start = Date.now();
  await page.getByTestId("avance").selectOption("cinco");
  await expect(page.getByTestId("cierre")).toBeVisible({ timeout: 285_000 });
  const elapsed = (Date.now() - start) / 1000;
  console.log("Automático OP19, segundos hasta Cierre", elapsed);
  expect(elapsed).toBeGreaterThan(263);
  expect(elapsed).toBeLessThan(278);
});
