import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { RankingOP19 } from "../op19.ts";

const ranking = JSON.parse(readFileSync(new URL("../../../data/op19/ranking.json", import.meta.url), "utf8")) as RankingOP19;

const route = "/monitor-op20/";
const clock = async (page: Page) => Number(await page.getByTestId("clock").getAttribute("data-t"));
const ids = (page: Page) => (id: string) => page.getByTestId(id);

test("Siguiente → Siguiente → Play → Pausa → Anterior → Play comparte el reloj", async ({ page }) => {
  await page.goto(route);
  const id = ids(page);
  const inicio = await clock(page);
  await id("guia-iniciar").click();
  await id("siguiente-inicio").click();
  await expect(id("pausa")).toHaveAttribute("data-pausa", "avisos");
  const primero = await clock(page);
  expect(primero).toBeGreaterThan(inicio);
  await id("ev-next").click();
  await expect(id("pausa")).toHaveAttribute("data-pausa", "calor");
  const segundo = await clock(page);
  expect(segundo).toBeGreaterThan(primero);
  await expect(id("ev-next")).toBeFocused();
  await id("play").click();
  await expect.poll(() => clock(page)).toBeGreaterThan(segundo);
  await id("play").click();
  const pausado = await clock(page);
  await page.waitForTimeout(260);
  expect(await clock(page)).toBe(pausado);
  await id("ev-prev").click();
  await expect(id("pausa")).toHaveAttribute("data-pausa", "calor");
  expect(await clock(page)).toBe(segundo);
  await id("play").click();
  await expect.poll(() => clock(page)).toBeGreaterThan(segundo);
  await expect(id("play")).toHaveAttribute("aria-pressed", "true");
});

test("doble evento y teclado respetan foco, saltos y ritmo", async ({ page }) => {
  await page.goto(route);
  const id = ids(page);
  await id("guia-iniciar").click();
  await id("siguiente-inicio").focus();
  await page.keyboard.press("Space");
  await expect(id("pausa")).toHaveAttribute("data-pausa", "avisos");
  const aviso = await clock(page);
  await expect(id("continuar")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(id("pausa-evento")).toHaveAttribute("data-evento", "op19-aviso-1");
  expect(await clock(page)).toBe(aviso);
  await id("ev-next").evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
  await expect(id("pausa")).toHaveAttribute("data-pausa", "inicio");
  await id("play").evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
  await expect(id("play")).toHaveAttribute("aria-pressed", "false");
  const previo = await clock(page);
  await id("speed").selectOption("4");
  await page.keyboard.press("ArrowUp");
  expect(await clock(page)).toBe(previo);
  await id("play").focus();
  await page.keyboard.press("Space");
  await expect(id("play")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => clock(page)).toBeGreaterThan(previo);
  const salto = page.locator("[data-testid^=jump-]").first();
  await salto.click();
  const destino = await clock(page);
  await expect(id("play")).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(260);
  expect(await clock(page)).toBe(destino);
  await id("guia-iniciar").click();
  expect(await clock(page)).toBe(destino);
});

test("paneles acotados y persistentes, foco, responsive y pantalla completa", async ({ page }) => {
  await page.goto(route);
  const id = ids(page);
  await id("guia-iniciar").click();
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(viewport);
    const label = (await id("reconstruccion-op20").boundingBox())!;
    const legend = (await id("marcas-btn").boundingBox())!;
    expect(label.y).toBeGreaterThanOrEqual(legend.y + legend.height);
    for (const name of ["h6", "viento"]) {
      const panel = id(`panel-movil-${name}`);
      const asa = id(`mover-${name}`);
      await expect(panel).toBeVisible();
      await asa.focus();
      await page.keyboard.press("Home");
      const start = (await asa.boundingBox())!;
      await page.mouse.move(start.x + 20, start.y + start.height / 2);
      await page.mouse.down();
      await page.mouse.move(start.x - 40, start.y + (name === "h6" ? 100 : -100), { steps: 6 });
      await page.mouse.up();
      const moved = (await panel.boundingBox())!;
      expect(moved.x).toBeLessThan(start.x);
      const map = (await id("monitor-map").boundingBox())!;
      const guide = (await id("guia").boundingBox())!;
      expect(moved.x).toBeGreaterThanOrEqual(guide.x + guide.width);
      expect(moved.x + moved.width).toBeLessThanOrEqual(map.x + map.width);
      expect(moved.y).toBeGreaterThanOrEqual(map.y);
      expect(moved.y + moved.height).toBeLessThanOrEqual(map.y + map.height);
      await id(`minimizar-${name}`).click();
      await expect(id(`resumen-${name}`)).toBeVisible();
      await id(`minimizar-${name}`).press("Enter");
      await expect(id(`resumen-${name}`)).toHaveCount(0);
      await asa.focus();
      await page.keyboard.press("ArrowLeft");
      const saved = await panel.getAttribute("style");
      await page.reload();
      await expect(panel).toHaveAttribute("style", saved!);
      await id("guia-iniciar").click();
    }
  }
  await page.keyboard.press("f");
  await expect(id("monitor")).toHaveAttribute("data-fs", "1");
  await expect(id("guia")).toBeVisible();
  await expect(id("panel-movil-viento")).toBeVisible();
  await page.keyboard.press("f");
  await expect(id("monitor")).toHaveAttribute("data-fs", "0");
  await id("ev-next").evaluate((el: HTMLButtonElement) => {
    for (let i = 0; i < 8; i++) el.click();
  });
  await expect(id("pausa")).toHaveAttribute("data-pausa", "critico");
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(viewport);
    const pause = (await id("pausa").boundingBox())!;
    const label = (await id("reconstruccion-op20").boundingBox())!;
    const legend = (await id("marcas-btn").boundingBox())!;
    expect(label.y).toBeGreaterThanOrEqual(pause.y + pause.height);
    expect(legend.x).toBeGreaterThanOrEqual(pause.x + pause.width);
  }
});

test("offline desde carga fría, H6 intacto en los 24 cortes y resultado oficial posterior", async ({ page, baseURL }) => {
  const externos: string[] = [];
  await page.route("**/*", (r) => {
    if (new URL(r.request().url()).origin === baseURL) return r.continue();
    externos.push(r.request().url());
    return r.abort();
  });
  expect(ranking.cuts).toHaveLength(24);
  for (const corte of ranking.cuts) {
    expect(corte.rows).toHaveLength(50);
    await page.goto(`${route}?t=${encodeURIComponent(corte.t_utc)}`);
    await expect(page.getByTestId("h6-corte")).toHaveAttribute("data-t", corte.t_utc);
  }
  await expect(page.getByLabel("Límites del ejercicio")).toContainText("dentro de muestra");
  await expect(page.getByTestId("reconstruccion-op20")).toContainText("posición observada");
  await page.getByRole("button", { name: "Cierre", exact: true }).click();
  await expect(page.getByTestId("cierre")).toBeVisible();
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-posterior", "1");
  expect(externos).toEqual([]);
});
