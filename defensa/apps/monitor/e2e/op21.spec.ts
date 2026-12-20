import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { RankingOP19 } from "../op19.ts";

const captureDir = process.env.OP21_CAPTURE_DIR;
test.use({ video: "on" });
const ranking = JSON.parse(readFileSync("data/op19/ranking.json", "utf8")) as RankingOP19;

const route = "/monitor-op21/";
const clock = async (page: import("@playwright/test").Page) => Number(await page.getByTestId("clock").getAttribute("data-t"));

test("reproductor Ãºnico: navegaciÃ³n manual, pausa, reproducciÃ³n y reloj reversible", async ({ page }) => {
  await page.goto(route);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-01-reproductor-inicial.png`, fullPage: false });
  await expect(page.getByTestId("version")).toContainText("OP21");
  await expect(page.getByTestId("guia-iniciar")).toHaveCount(0);
  await expect(page.getByTestId("guia-volver")).toHaveCount(0);
  await expect(page.getByTestId("guia")).toHaveCount(0);
  await expect(page.getByTestId("pausa")).toHaveCount(0);

  const inicio = await clock(page);
  await page.getByTestId("ev-next").click();
  const primero = await clock(page);
  expect(primero).toBeGreaterThan(inicio);
  await expect(page.getByTestId("panel-movil-evento")).toBeVisible();
  await expect(page.getByTestId("evento-relojes")).toContainText("Reloj del reproductor");
  await expect(page.getByTestId("evento-relojes")).toContainText("hora de la fuente");
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-02-acontecimiento-abierto.png`, fullPage: false });

  await page.getByTestId("ev-next").click();
  const segundo = await clock(page);
  expect(segundo).toBeGreaterThan(primero);
  await page.getByTestId("play").click();
  await expect.poll(() => clock(page)).toBeGreaterThan(segundo);
  await page.getByTestId("play").click();
  const pausado = await clock(page);
  await page.waitForTimeout(250);
  expect(await clock(page)).toBe(pausado);

  const antesDeVolver = await clock(page);
  await page.getByTestId("ev-prev").click();
  const vuelto = await clock(page);
  expect(vuelto).toBeLessThan(antesDeVolver);
  await page.getByTestId("play").click();
  await expect.poll(() => clock(page)).toBeGreaterThan(vuelto);
  await expect(page.getByTestId("panel-movil-evento")).toBeVisible();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
});

test("simultaneous events are individually navigable at one historical time", async ({ page }) => {
  await page.goto(`${route}?t=${encodeURIComponent("2024-02-02T14:55:00Z")}`);
  await page.getByTestId("ev-next").click();
  const sameTime = await clock(page);
  await page.getByTestId("ev-next").click();
  expect(await clock(page)).toBe(sameTime);
  await expect(page.getByTestId("op21-progreso")).toContainText("mismo instante");
  await page.getByTestId("op21-registro").click();
  await expect(page.getByTestId("op21-registro-lista").locator("li")).toHaveCount(27);
  await expect(page.getByTestId("registro-metric-frp-snp-max")).toContainText("Máxima potencia");
  await expect(page.getByTestId("registro-metric-count-snp-max-pass")).toContainText("Pasada con mayor número");
  await expect(page.getByTestId("registro-a-perimetro")).toContainText("sin hora");
});

test("five narrative stages render and export authentic monitor captures", async ({ page }) => {
  const stages = [
    ["A", "2024-02-02T14:30:00Z"],
    ["B", "2024-02-02T14:56:00Z"],
    ["C", "2024-02-02T18:38:00Z"],
    ["D", "2024-02-03T05:56:00Z"],
    ["E", "2024-02-04T05:37:00Z"],
  ] as const;
  for (const [stage, instant] of stages) {
    await page.goto(`${route}?t=${encodeURIComponent(instant)}`);
    await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
    await expect(page.getByTestId("op21-etapa")).toContainText(`Etapa ${stage} / 5`);
    if (captureDir) await page.screenshot({ path: `${captureDir}/op21-etapa-${stage}.png`, fullPage: false });
  }
});

test("play resumes current time and fast playback keeps crossed events in a review queue", async ({ page }) => {
  await page.goto(route);
  await page.getByTestId("ev-next").click();
  await page.getByTestId("ev-next").click();
  const beforePlay = await clock(page);
  await page.getByTestId("play").click();
  await expect.poll(() => clock(page)).toBeGreaterThan(beforePlay);
  await page.getByTestId("play").click();
  const stopped = await clock(page);
  await page.getByTestId("ev-prev").click();
  const rewound = await clock(page);
  expect(rewound).toBeLessThan(stopped);
  await page.getByTestId("play").click();
  await expect.poll(() => clock(page)).toBeGreaterThan(rewound);
  await page.getByTestId("play").click();
  await page.getByTestId("speed").selectOption("16");
  await page.getByTestId("play").click();
  await expect(page.getByTestId("op21-cola")).toBeVisible();
  await page.getByTestId("play").click();
  const atQueue = await clock(page);
  await page.getByTestId("op21-cola").click();
  expect(await clock(page)).toBe(atQueue);
  await expect(page.getByTestId("panel-movil-evento")).toBeVisible();
});
test("manual event selection cancels the five minute schedule and Play resumes at that time", async ({ page }) => {
  await page.goto(route);
  const initial = await clock(page);
  await page.getByTestId("demo-5min").click();
  await expect(page.getByTestId("demo-5min")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => clock(page)).toBeGreaterThan(initial);
  await page.getByTestId("ev-next").click();
  const selectedTime = await clock(page);
  await expect(page.getByTestId("demo-5min")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(100);
  expect(await clock(page)).toBe(selectedTime);
  await page.getByTestId("play").click();
  await expect.poll(() => clock(page)).toBeGreaterThan(selectedTime);
});

test("panel de acontecimientos se arrastra, restablece, minimiza, restaura y cierra", async ({ page }) => {
  await page.goto(route);
  await page.getByTestId("ev-next").click();
  const event = page.getByTestId("panel-movil-evento");
  await expect(event).toBeVisible();
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(viewport);
    const handle = page.getByTestId("mover-evento");
    const before = (await event.boundingBox())!;
    const hb = (await handle.boundingBox())!;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + 80, hb.y + hb.height / 2 + 50, { steps: 5 });
    await page.mouse.up();
    const moved = (await event.boundingBox())!;
    expect(Math.abs(moved.x - before.x) + Math.abs(moved.y - before.y)).toBeGreaterThan(10);
    await page.getByTestId("restablecer").click();
    await expect.poll(async () => Math.abs((await event.boundingBox())!.x - before.x)).toBeLessThan(5);
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByTestId("minimizar-evento").click();
  await expect(page.getByTestId("resumen-evento")).toContainText("/27");
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-03-acontecimiento-minimizado.png`, fullPage: false });
  await page.getByTestId("minimizar-evento").click();
  await expect(event.locator(".op20-flotante__contenido")).toBeVisible();
  await page.getByTestId("cerrar-evento").click();
  await expect(event).toHaveCount(0);
  await page.getByTestId("seguimiento-eventos").click();
  await expect(page.getByTestId("seguimiento-eventos")).toHaveAttribute("aria-pressed", "false");
});

test("brújula compacta conserva fuente, dirección y velocidad; amplía y restaura detalles", async ({ page }) => {
  await page.goto(route);
  const panel = page.getByTestId("panel-movil-viento");
  await expect(panel).toBeVisible();
  await page.getByTestId("minimizar-viento").click();
  await expect(page.getByTestId("rosa-compacta")).toBeVisible();
  await expect(page.getByTestId("rosa-compacta")).toContainText("DMC");
  await expect(page.getByTestId("rosa-compacta")).toContainText("km/h");
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-rosa-brujula-compacta.png`, fullPage: false });
  await page.getByTestId("rosa-detalles").click();
  await expect(panel.locator(".op20-flotante__contenido")).toBeVisible();
  await expect(page.getByTestId("rosa")).toBeVisible();
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-rosa-detalle-ampliado.png`, fullPage: false });
});

test("ficha de intervalo horario explica que las 224 detecciones se conocen al cierre", async ({ page }) => {
  await page.goto(`${route}?t=${encodeURIComponent("2024-02-03T05:00:00Z")}`);
  await page.getByTestId("op21-registro").click();
  await page.getByTestId("registro-d-pico").click();
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-tono", "maximo");
  await expect(page.getByTestId("panel-movil-evento")).toContainText("05:00 UTC");
  await expect(page.getByTestId("panel-movil-evento")).toContainText("solo se conoce al cerrar el intervalo");
  await expect(page.getByTestId("clock")).toHaveAttribute("data-t", String(Date.parse("2024-02-03T05:00:00Z")));
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-t", String(Date.parse("2024-02-03T05:00:00Z")));
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-224-agregado-intervalo.png`, fullPage: false });
});

test("marcadores de acontecimiento usan bordes semánticos independientes del mapa", async ({ page }) => {
  await page.goto(route);
  const open = async (id: string, tone: string) => {
    await page.getByTestId(`ev-${id}`).locator("button").click();
    await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-tono", tone);
  };
  await open("m-temp-30", "previo");
  await open("d-goes", "evidencia");
  await open("d-pico", "maximo");
  await open("a-perimetro", "posterior");
});

test("H6 usa solo el corte vigente y conserva el empate exacto de 39 celdas", async ({ page }) => {
  expect(ranking.cuts).toHaveLength(24);
  for (const cut of ranking.cuts) {
    await page.goto(`${route}?t=${encodeURIComponent(cut.t_utc)}`);
    await expect(page.getByTestId("h6-corte")).toHaveAttribute("data-t", cut.t_utc);
    await expect(page.getByTestId("h6-corte")).toContainText("50 celdas");
  }
  const empate = ranking.cuts.find((cut) => cut.t_utc === "2024-02-03T00:00:00+00:00");
  expect(empate?.rows.filter((row) => row.rank === 1).every((row) => row.tie_group_size === 39)).toBe(true);
  await page.goto(`${route}?t=${encodeURIComponent("2024-02-03T00:00:00+00:00")}`);
  await expect(page.getByTestId("h6-grupo").first()).toContainText("39 empatadas");
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-04-empate-r1-39-celdas.png`, fullPage: false });
});

test("la ruta OP21 carga desde el export estÃ¡tico sin solicitudes externas", async ({ page, baseURL }) => {
  const external: string[] = [];
  const origin = new URL(baseURL!).origin;
  await page.route("**/*", (request) => {
    if (new URL(request.request().url()).origin === origin) return request.continue();
    external.push(request.request().url());
    return request.abort();
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(route);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("demo cinco minutos comparte el reloj y el impacto vuelve al mismo instante", async ({ page }) => {
  await page.goto(route);
  await page.getByTestId("ev-next").click();
  const atEvent = await clock(page);
  await page.getByTestId("demo-5min").click();
  await expect(page.getByTestId("demo-5min")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "m-temp-30");
  expect(await page.getByTestId("monitor-map").getAttribute("data-t")).toBe(await page.getByTestId("clock").getAttribute("data-t"));
  expect(await clock(page)).toBe(atEvent);
  await page.getByTestId("demo-5min").click();
  const stopped = await clock(page);
  await page.waitForTimeout(250);
  expect(await clock(page)).toBe(stopped);
  await page.getByTestId("impacto-btn").click();
  await expect(page.getByTestId("impacto")).toBeVisible();
  await page.getByTestId("impacto-cerrar").click();
  expect(await clock(page)).toBe(stopped);
  await page.getByTestId("fullscreen").click();
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "1");
  await page.getByTestId("fullscreen").click();
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "0");
});

test("impacto documentado remains readable at 1366x768 after replay and can return", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(`${route}?t=${encodeURIComponent("2024-02-05T15:00:00Z")}`);
  await page.getByTestId("cierre-ver").click();
  await expect(page.getByTestId("cierre")).toBeVisible();
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-impacto-1366.png`, fullPage: false });
  await page.getByTestId("cierre-cerrar").click();
  await expect(page.getByTestId("clock")).toHaveAttribute("data-t", String(Date.parse("2024-02-05T15:00:00Z")));
});

test("termina el recorrido integrado en cinco minutos y conserva acceso al impacto", async ({ page }) => {
  test.setTimeout(360_000);
  await page.goto(route);
  await page.getByTestId("demo-5min").click();
  await expect(page.getByTestId("demo-5min")).toHaveAttribute("aria-pressed", "true");
  const vistos = new Set<string>();
  const limite = Date.now() + 330_000;
  while (Date.now() < limite) {
    const id = await page.getByTestId("panel-movil-evento").getAttribute("data-event-id").catch(() => null);
    if (id) vistos.add(id);
    const [mapTime, clockTime] = await page.evaluate(() => [
      document.querySelector<HTMLElement>("[data-testid=monitor-map]")?.dataset.t,
      document.querySelector<HTMLElement>("[data-testid=clock]")?.dataset.t,
    ]);
    expect(mapTime).toBe(clockTime);
    if (await page.getByTestId("monitor").getAttribute("data-demo-completa") === "true") break;
    await page.waitForTimeout(350);
  }
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-demo-completa", "true", { timeout: 1_000 });
  expect(vistos.size, `acontecimientos presentados: ${[...vistos].join(", ")}`).toBe(27);
  await expect(page.getByTestId("op21-cola")).toHaveCount(0);
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "a-perimetro");
  await expect(page.getByTestId("demo-impacto-final")).toBeVisible();
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-1920-impacto-final.png`, fullPage: false });
  await page.getByTestId("demo-impacto-final").click();
  await expect(page.getByTestId("cierre")).toBeVisible();
  await expect(page.getByTestId("retrospectivo")).toContainText("Todo lo de este panel");
  await page.setViewportSize({ width: 1366, height: 768 });
  if (captureDir) await page.screenshot({ path: `${captureDir}/op21-1366-impacto-final.png`, fullPage: false });
  await page.getByTestId("cierre-cerrar").click();
  await expect(page.getByTestId("clock")).toHaveAttribute("data-t", String(Date.parse("2024-02-05T15:00:00Z")));
});
