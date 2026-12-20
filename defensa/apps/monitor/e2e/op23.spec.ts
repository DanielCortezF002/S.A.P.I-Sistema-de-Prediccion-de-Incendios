import { expect, test } from "@playwright/test";

test.use({ video: "on" });
const route = "/monitor-op23/";
const view = async (page: import("@playwright/test").Page) => page.getByTestId("monitor-map").getAttribute("data-vista");

test("vista inicial limpia y estable; eventos no desplazan la cámara", async ({ page }) => {
  await page.goto(route);
  const map = page.getByTestId("monitor-map");
  await expect(map).toHaveAttribute("data-ready", "1");
  await expect(page.getByTestId("acontecimiento-cero")).toBeVisible();
  await expect(page.getByTestId("panel-movil-h6")).toBeVisible();
  await expect(page.getByTestId("monitor")).toHaveClass(/mon--sin-izq/);
  await expect(page.getByTestId("monitor")).toHaveClass(/mon--sin-der/);
  const mapBox = await map.boundingBox();
  const eventBox = await page.getByTestId("panel-movil-evento").boundingBox();
  const h6Box = await page.getByTestId("panel-movil-h6").boundingBox();
  expect(eventBox!.x + eventBox!.width / 2).toBeLessThan(mapBox!.x + mapBox!.width / 2);
  expect(h6Box!.x + h6Box!.width / 2).toBeGreaterThan(mapBox!.x + mapBox!.width / 2);
  const initialView = await view(page);
  for (let i = 0; i < 3; i++) {
    await page.getByTestId("ev-next").click();
    await expect.poll(() => view(page)).toBe(initialView);
  }
  await expect(page.locator(".op20-flotante").first()).toHaveCSS("transition-property", "none");
});

test("brújula legible y aguja centrada dentro del anillo en distintos rumbos", async ({ page }) => {
  await page.goto(route);
  const compass = page.getByTestId("brujula-op22");
  const first = await compass.getAttribute("data-direction");
  const sample = async () => compass.evaluate((aside) => {
    const svg = aside.querySelector("svg")!;
    const ring = svg.querySelector("circle")!.getBoundingClientRect();
    const needle = svg.querySelector("path")!.getBoundingClientRect();
    const style = getComputedStyle(svg.querySelector("path")!);
    return { ring: { x: ring.x, y: ring.y, right: ring.right, bottom: ring.bottom }, needle: { x: needle.x, y: needle.y, right: needle.right, bottom: needle.bottom }, fill: style.fill, bg: getComputedStyle(aside).backgroundColor, transition: getComputedStyle(svg.querySelector("g")!).transitionDuration };
  });
  const assertInside = (g: Awaited<ReturnType<typeof sample>>) => {
    expect(g.needle.x).toBeGreaterThanOrEqual(g.ring.x - 1);
    expect(g.needle.y).toBeGreaterThanOrEqual(g.ring.y - 1);
    expect(g.needle.right).toBeLessThanOrEqual(g.ring.right + 1);
    expect(g.needle.bottom).toBeLessThanOrEqual(g.ring.bottom + 1);
    expect(g.fill).toBe("rgb(230, 59, 55)");
    expect(g.transition).toBe("0s");
  };
  assertInside(await sample());
  await page.getByTestId("ir-a").fill("2024-02-03T00:00");
  await expect.poll(() => compass.getAttribute("data-direction")).not.toBe(first);
  assertInside(await sample());
  await expect(compass).toContainText("Viene desde");
  await expect(compass).toContainText("Se desplaza hacia");
  await expect(compass).toContainText("km/h");
  await expect(compass).toContainText("Ráfaga");
});

test("A0 verde; tonos históricos y encabezado de etapa siguen al acontecimiento", async ({ page }) => {
  await page.goto(route);
  const a0 = page.getByTestId("panel-movil-evento");
  await expect(a0).toHaveAttribute("data-tono", "inicio");
  const a0Color = await a0.evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(a0Color).toBe("rgb(77, 176, 106)");
  await page.getByTestId("ev-next").click();
  const event = page.getByTestId("panel-movil-evento");
  const tone = await event.getAttribute("data-tono");
  expect(["evidencia", "previo", "maximo", "posterior"]).toContain(tone);
  const expected = tone === "evidencia" ? "rgb(236, 122, 50)" : tone === "maximo" ? "rgb(236, 69, 69)" : tone === "previo" ? "rgb(226, 200, 76)" : "rgb(133, 139, 146)";
  await expect(event).toHaveCSS("border-top-color", expected);
  const titleColor = await event.locator(".op20-flotante__titulo").evaluate((el) => getComputedStyle(el).color);
  await expect(page.getByTestId("contexto-temporal").locator("summary")).toHaveCSS("color", titleColor);
});

test("H6 actualiza el corte, pagina 39 empates R1 y selecciona sin mover el mapa", async ({ page }) => {
  await page.goto(route);
  const map = page.getByTestId("monitor-map");
  await expect(map).toHaveAttribute("data-ready", "1");
  await page.getByTestId("ir-a").fill("2024-02-02T21:00");
  const cut = page.getByTestId("h6-corte");
  await expect(cut).toHaveAttribute("data-t", "2024-02-03T00:00:00+00:00");
  const r1 = page.getByTestId("h6-grupo-r1");
  await expect(r1.locator("button").first()).toHaveAttribute("aria-expanded", "true");
  await expect(r1).toContainText("39 celdas empatadas");
  const first = r1.locator(".op23-h6-cell").first();
  const id = (await first.getAttribute("data-testid"))!.replace("h6-row-", "");
  const before = await view(page);
  await first.click();
  await expect(map).toHaveAttribute("data-selected", id);
  await expect.poll(() => view(page)).toBe(before);
  await r1.getByRole("button", { name: "Siguiente" }).click();
  await expect(r1.locator(".op23-h6-cell")).toHaveCount(10);
  await page.getByTestId("ir-a").fill("2024-02-03T03:00");
  await expect.poll(() => cut.getAttribute("data-t")).not.toBe("2024-02-03T00:00:00+00:00");
  await expect(r1.locator("button").first()).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("h6-celda")).toContainText(id);
  await expect(page.locator(".op19-groups")).toHaveCount(0);
});

test("play/next conserva reproducción; selección manual no altera zoom; reset recupera distribución", async ({ page }) => {
  await page.goto(route);
  const map = page.getByTestId("monitor-map");
  await expect(map).toHaveAttribute("data-ready", "1");
  await page.getByTestId("restablecer").click();
  await page.waitForTimeout(150);
  const initialView = await view(page);
  const event = page.getByTestId("panel-movil-evento");
  const initialBox = await event.boundingBox();
  const gripBox = await page.getByTestId("mover-evento").boundingBox();
  await page.mouse.move(gripBox!.x + gripBox!.width / 2, gripBox!.y + gripBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(gripBox!.x + gripBox!.width / 2 + 45, gripBox!.y + gripBox!.height / 2 + 32);
  await page.mouse.up();
  const movedPanel = await event.boundingBox();
  expect(movedPanel!.x).not.toBe(initialBox!.x);
  const resizeBox = await page.getByTestId("redimensionar-evento").boundingBox();
  await page.mouse.move(resizeBox!.x + resizeBox!.width / 2, resizeBox!.y + resizeBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(resizeBox!.x + resizeBox!.width / 2 + 50, resizeBox!.y + resizeBox!.height / 2 + 35);
  await page.mouse.up();
  expect((await event.boundingBox())!.width).toBeGreaterThan(movedPanel!.width);
  await page.mouse.move(600, 400); await page.mouse.down(); await page.mouse.move(680, 440); await page.mouse.up();
  const movedView = await view(page);
  expect(movedView).not.toBe(initialView);
  await page.getByTestId("play").click();
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => view(page)).toBe(movedView);
  await page.getByTestId("play").click();
  await page.getByTestId("restablecer").click();
  await expect.poll(() => view(page)).toBe(initialView);
  const resetBox = await event.boundingBox();
  expect(resetBox!.x).toBe(initialBox!.x);
  expect(Math.abs(resetBox!.y - initialBox!.y)).toBeLessThan(5);
  expect(resetBox!.width).toBe(initialBox!.width);
  await expect(page.getByTestId("monitor")).toHaveClass(/mon--sin-izq/);
  await expect(page.getByTestId("monitor")).toHaveClass(/mon--sin-der/);
});

test("navegación manual llega al último acontecimiento y abre el mismo cierre territorial", async ({ page }) => {
  await page.goto(route);
  const map = page.getByTestId("monitor-map");
  await expect(map).toHaveAttribute("data-ready", "1");
  const stable = await view(page);
  let sawEventMarker = false;
  let capturedGoes = false;
  let capturedFirms = false;
  let capturedMaximum = false;
  for (let i = 0; i < 27; i++) {
    await page.getByTestId("ev-next").click();
    const active = page.getByTestId("panel-movil-evento");
    const tone = await active.getAttribute("data-tono");
    if (await page.getByTestId("evento-ubicacion").count()) {
      sawEventMarker = true;
      const eventId = await active.getAttribute("data-event-id");
      expect(eventId).not.toBeNull();
      await expect(page.getByTestId("evento-ubicacion")).toHaveAttribute("data-event-id", eventId!);
    }
    const eventId = await active.getAttribute("data-event-id");
    if (eventId === "d-goes" && !capturedGoes) {
      await page.screenshot({ path: "test-results/op23-primera-senal-goes.png" });
      capturedGoes = true;
    }
    if (eventId === "d-firms-paso1" && !capturedFirms) {
      await page.screenshot({ path: "test-results/op23-primer-paso-firms.png" });
      capturedFirms = true;
    }
    if (tone === "maximo" && !capturedMaximum) {
      await page.screenshot({ path: "test-results/op23-maxima-actividad.png" });
      capturedMaximum = true;
    }
  }
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "r-hito");
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("cierre")).toBeVisible();
  await expect(page.getByTestId("retrospectivo")).toBeVisible();
  await expect(map).toHaveAttribute("data-posterior", "1");
  await expect(page.getByTestId("h6-panel")).not.toBeVisible();
  expect(sawEventMarker).toBe(true);
  await expect(page.locator(".mon-map__focus")).not.toBeVisible();
  await expect.poll(() => view(page)).toBe(stable);
  await page.screenshot({ path: "test-results/op23-cierre-manual.png" });
});

test("demo de cinco minutos presenta A0 y 27 eventos y abre cierre al terminar", async ({ page }) => {
  test.setTimeout(360_000);
  await page.goto(route);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.getByTestId("demo-5min").click();
  const shown = new Set<string>();
  const deadline = Date.now() + 330_000;
  while (Date.now() < deadline) {
    const id = await page.getByTestId("panel-movil-evento").getAttribute("data-event-id").catch(() => null);
    if (id) shown.add(id);
    const [mapTime, clockTime] = await page.evaluate(() => [document.querySelector<HTMLElement>("[data-testid=monitor-map]")?.dataset.t, document.querySelector<HTMLElement>("[data-testid=clock]")?.dataset.t]);
    expect(mapTime).toBe(clockTime);
    if (await page.getByTestId("monitor").getAttribute("data-demo-completa") === "true") break;
    await page.waitForTimeout(700);
  }
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-demo-completa", "true", { timeout: 1_000 });
  expect(shown.size).toBe(28);
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "a-perimetro");
  await expect(page.getByTestId("cierre")).toBeVisible();
  await expect(page.getByTestId("op21-cola")).toHaveCount(0);
  await page.screenshot({ path: "test-results/op23-cierre-automatico.png" });
});

test("página offline en ambas resoluciones, sin dependencias de red externa", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  await page.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.goto(`http://127.0.0.1:${process.env.MONITOR_E2E_PORT ?? "4175"}${route}`);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.screenshot({ path: "test-results/op23-1920x1080.png" });
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(page.getByTestId("brujula-op22")).toBeVisible();
  await expect(page.getByTestId("panel-movil-evento")).toBeVisible();
  await expect(page.getByTestId("panel-movil-h6")).toBeVisible();
  await page.screenshot({ path: "test-results/op23-1366x768.png" });
  await context.close();
});
