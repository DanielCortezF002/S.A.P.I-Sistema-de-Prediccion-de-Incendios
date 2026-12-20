import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { extensionIndex, project, type MonitorData } from "../model.ts";

const data = JSON.parse(readFileSync("data/monitor/feb2024.json", "utf8")) as MonitorData;
const route = process.env.OP24_BASELINE === "1" ? "/monitor-op23/" : "/monitor-op24/";

async function open(page: import("@playwright/test").Page, suffix = "") {
  await page.goto(`${route}${suffix}`);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
}

test("reiniciar restablece A0 y Siguiente parte desde A0", async ({ page }) => {
  await open(page);
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("panel-movil-evento")).not.toHaveAttribute("data-event-id", "op22-a0");
  await page.getByTestId("reset").click();
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "op22-a0");
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("panel-movil-evento")).not.toHaveAttribute("data-event-id", "op22-a0");
});

test("Reiniciar → Reproducir conserva A0 hasta la siguiente selección", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("h6-sin-corte")).toContainText("No existe un corte H6 disponible");
  await page.getByTestId("ev-next").click();
  await page.getByTestId("reset").click();
  await page.getByTestId("play").click();
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "op22-a0");
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
});

test("Play → Siguiente → Anterior conserva reproducción; pausa sigue siendo explícita", async ({ page }) => {
  await open(page);
  await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  const next = await page.getByTestId("panel-movil-evento").getAttribute("data-event-id");
  await page.getByTestId("ev-prev").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("panel-movil-evento")).not.toHaveAttribute("data-event-id", next!);
  await page.getByTestId("play").click();
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
});

test("la ficha seleccionada permanece durante reproducción, pausa y búsqueda temporal", async ({ page }) => {
  await open(page);
  await page.getByTestId("plegar-der").click();
  await page.getByTestId("ev-d-goes").locator("button").click();
  const event = page.getByTestId("panel-movil-evento");
  const firstId = await event.getAttribute("data-event-id");
  await page.getByTestId("play").click();
  await expect(event).toHaveAttribute("data-event-id", firstId!);
  await page.getByTestId("play").click();
  await page.getByTestId("ir-a").fill("2024-01-31T00:00");
  await expect(event).toHaveAttribute("data-event-id", firstId!);
  await expect(page.getByTestId("evento-futuro")).toBeVisible();
  await expect(page.getByTestId("panel-movil-h6")).toBeVisible();
});

test("Anterior y Siguiente navegan sin cambiar la cámara", async ({ page }) => {
  await open(page);
  const map = page.getByTestId("monitor-map");
  const camera = await map.getAttribute("data-vista");
  await page.getByTestId("ev-next").click();
  await expect(map).toHaveAttribute("data-vista", camera!);
  await page.getByTestId("ev-next").click();
  await expect(map).toHaveAttribute("data-vista", camera!);
  await page.getByTestId("ev-prev").click();
  await expect(map).toHaveAttribute("data-vista", camera!);
});

test("los paneles admiten flechas y se reubican dentro del mapa al redimensionar", async ({ page }) => {
  await open(page);
  const panel = page.getByTestId("panel-movil-evento");
  const before = await panel.boundingBox();
  await page.getByTestId("mover-evento").focus();
  await page.keyboard.press("ArrowRight");
  const after = await panel.boundingBox();
  expect(after!.x).toBeGreaterThan(before!.x);
  await expect(page.getByTestId("monitor")).toHaveClass(/mon--sin-izq/);
  await expect(page.getByTestId("monitor")).toHaveClass(/mon--sin-der/);
  await page.setViewportSize({ width: 1366, height: 768 });
  const insideMap = async (locator: import("@playwright/test").Locator) => {
    const box = await locator.boundingBox();
    const lane = await page.locator(".mon-center").boundingBox();
    return !!box && !!lane && box.x >= lane.x - 1 && box.y >= lane.y - 1 && box.x + box.width <= lane.x + lane.width + 1 && box.y + box.height <= lane.y + lane.height + 1;
  };
  await expect.poll(() => insideMap(panel)).toBe(true);
  await expect.poll(() => insideMap(page.getByTestId("panel-movil-h6"))).toBe(true);
  await expect.poll(async () => {
    const boxes = await Promise.all([panel, page.getByTestId("panel-movil-h6"), page.getByTestId("brujula-op22")].map((locator) => locator.boundingBox()));
    if (boxes.some((box) => !box)) return false;
    const overlap = (a: NonNullable<typeof boxes[number]>, b: NonNullable<typeof boxes[number]>) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
    return !overlap(boxes[0]!, boxes[1]!) && !overlap(boxes[0]!, boxes[2]!) && !overlap(boxes[1]!, boxes[2]!);
  }).toBe(true);
  await page.getByTestId("plegar-izq").click();
  await page.getByTestId("plegar-der").click();
  await expect.poll(() => insideMap(panel)).toBe(true);
  await expect.poll(() => insideMap(page.getByTestId("panel-movil-h6"))).toBe(true);
  await page.getByTestId("plegar-izq").click();
  await page.getByTestId("plegar-der").click();
  await expect(page.getByTestId("monitor")).toHaveClass(/mon--sin-izq/);
  await expect(page.getByTestId("monitor")).toHaveClass(/mon--sin-der/);
  await expect.poll(() => insideMap(panel)).toBe(true);
});

test("la brújula está centrada y el borde muestra cada estado semafórico", async ({ page }) => {
  await open(page);
  const compass = page.getByTestId("brujula-op22");
  const colors: Record<string, string> = { verde: "rgb(57, 255, 136)", amarillo: "rgb(255, 230, 59)", naranja: "rgb(255, 155, 56)", rojo: "rgb(255, 69, 69)", gris: "rgb(160, 166, 174)" };
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(viewport);
    const svg = await compass.locator("svg").boundingBox();
    const reading = await page.getByTestId("brujula-lectura").boundingBox();
    expect(svg).not.toBeNull();
    expect(reading).not.toBeNull();
    expect(svg!.x + svg!.width).toBeLessThanOrEqual(reading!.x + 1);
    const needle = await compass.locator(".op22-brujula__aguja path").boundingBox();
    const ring = await compass.locator(".op22-brujula__anillo").boundingBox();
    const transform = await compass.locator(".op22-brujula__aguja").evaluate((el) => getComputedStyle(el).transform);
    expect(needle).not.toBeNull();
    expect(ring).not.toBeNull();
    expect(needle!.x).toBeGreaterThanOrEqual(ring!.x - 1);
    expect(needle!.y).toBeGreaterThanOrEqual(ring!.y - 1);
    expect(needle!.x + needle!.width).toBeLessThanOrEqual(ring!.x + ring!.width + 1);
    expect(needle!.y + needle!.height).toBeLessThanOrEqual(ring!.y + ring!.height + 1);
    expect(transform).not.toBe("none");
    for (const [estado, color] of Object.entries(colors)) {
      await compass.evaluate((el, value) => el.setAttribute("data-estado", value), estado);
      await expect.poll(() => compass.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(color);
    }
  }
});

test("pausa no oculta ni minimiza la ficha; el evento se puede restaurar sin mover el reloj", async ({ page }) => {
  await open(page);
  await page.getByTestId("plegar-der").click();
  const panel = page.getByTestId("panel-movil-evento");
  await page.getByTestId("ev-d-goes").locator("button").click();
  await page.getByTestId("play").click();
  await page.getByTestId("play").click();
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("minimizar-evento")).toHaveAttribute("aria-expanded", "true");
  const time = await page.getByTestId("monitor-map").getAttribute("data-t");
  await page.getByTestId("minimizar-evento").click();
  await expect(page.getByTestId("resumen-evento")).toBeVisible();
  await page.getByTestId("minimizar-evento").click();
  await expect(panel).toBeVisible();
  await page.getByTestId("cerrar-evento").click();
  await page.getByTestId("restaurar-acontecimiento").click();
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-t", time!);
});

test("navegación individual de simultáneos conserva el instante y la pausa", async ({ page }) => {
  await open(page);
  await page.getByTestId("plegar-der").click();
  await page.getByTestId("ev-m-303030").locator("button").click();
  const time = await page.getByTestId("monitor-map").getAttribute("data-t");
  const first = await page.getByTestId("panel-movil-evento").getAttribute("data-event-id");
  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("panel-movil-evento")).not.toHaveAttribute("data-event-id", first!);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-t", time!);
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("ev-prev").click();
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-t", time!);
});

test("H6 prioriza corte y rangos visibles; metodología se amplía voluntariamente", async ({ page }) => {
  await open(page, "?t=2024-02-01T00%3A00%3A00Z");
  await expect(page.getByRole("heading", { name: "Priorización territorial H6 — Modelo D" })).toBeVisible();
  await expect(page.getByTestId("h6-corte")).toBeVisible();
  await expect(page.getByTestId("h6-toggle")).toHaveCount(0);
  await expect(page.getByTestId("h6-vista-priorizacion")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("h6-metodologia")).toHaveCount(0);
  await expect(page.getByTestId("h6-advertencia")).toContainText("prioridades relativas, no probabilidades de incendio ni una predicción validada");
  await page.getByTestId("minimizar-h6").click();
  await expect(page.getByTestId("h6-resumen-compacto")).toContainText("El ranking representa prioridades relativas");
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-h6-visible", "1");
  await page.getByTestId("minimizar-h6").click();
  await expect(page.getByTestId("h6-panel")).toBeVisible();
  await page.getByTestId("h6-vista-metodologia").click();
  await expect(page.getByTestId("h6-metodologia")).toBeVisible();
  await expect(page.getByTestId("h6-metodologia")).toContainText("HistGradientBoostingClassifier");
  await expect(page.getByTestId("h6-metodologia")).toContainText("25 variables");
  await expect(page.getByTestId("h6-advertencia")).toBeVisible();
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-h6-visible", "1");
  await page.getByTestId("h6-vista-priorizacion").click();
  await expect(page.getByTestId("h6-corte")).toBeVisible();
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-h6-visible", "1");
});

test("una sola anotación acompaña al acontecimiento seleccionado", async ({ page }) => {
  await open(page, "?t=2024-02-02T15%3A10%3A21Z");
  await page.getByTestId("plegar-der").click();
  await page.getByTestId("ev-d-goes").locator("button").click();
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "d-goes");
  const annotations = await page.getByTestId("monitor-map").getAttribute("data-anotaciones");
  expect((annotations ?? "").split(";").filter(Boolean)).toHaveLength(1);
  expect((annotations ?? "").split(";").filter(Boolean).map((item) => item.split(":")[0])).toEqual(["d-goes"]);
});

test("interactuar con focos y celdas conserva visible el acontecimiento seleccionado", async ({ page }) => {
  await open(page);
  const eventPanel = page.getByTestId("panel-movil-evento");
  await expect(eventPanel).toHaveAttribute("data-event-id", "op22-a0");
  const ext = extensionIndex(data).cells.find((cell) => cell.id === "EXT r-2 c1")!;
  const map = page.getByTestId("monitor-map");
  await page.getByTestId("focus-todo").click();
  await page.waitForTimeout(1200);
  const box = await map.boundingBox();
  const view = (await map.getAttribute("data-vista"))!.split(",").map(Number);
  const [extX, extY] = project({ lon: view[0]!, lat: view[1]!, ppd: view[2]! }, box!.width, box!.height, ext.centroid[0], ext.centroid[1]);
  await page.mouse.click(box!.x + extX, box!.y + extY);
  await expect(map).toHaveAttribute("data-selected", "EXT r-2 c1");
  await expect(eventPanel).toHaveAttribute("data-event-id", "op22-a0");

  const hitIndex = extensionIndex(data).hitExt.findIndex((id, index) => id === "EXT r-2 c1" && data.firms[index]!.t === "2024-02-02T18:38Z");
  expect(hitIndex).toBeGreaterThanOrEqual(0);
  await open(page, "?t=2024-02-02T18%3A38%3A00Z");
  const detectionPanel = page.getByTestId("panel-movil-evento");
  await page.getByTestId("focus-todo").click();
  await page.waitForTimeout(1200);
  const m = page.getByTestId("monitor-map");
  const b = await m.boundingBox();
  const v = (await m.getAttribute("data-vista"))!.split(",").map(Number);
  const hit = data.firms[hitIndex]!;
  const [hitX, hitY] = project({ lon: v[0]!, lat: v[1]!, ppd: v[2]! }, b!.width, b!.height, hit.lon, hit.lat);
  await page.mouse.click(b!.x + hitX, b!.y + hitY);
  await expect(detectionPanel).toHaveAttribute("data-event-id", "op22-a0");
});

test("retroceder reduce observaciones activas sin cambiar el encuadre y pantalla completa funciona", async ({ page }) => {
  await open(page, "?t=2024-02-02T16%3A00%3A00Z");
  const map = page.getByTestId("monitor-map");
  const later = Number(await map.getAttribute("data-goes"));
  const view = await map.getAttribute("data-vista");
  await page.getByTestId("ir-a").fill("2024-02-02T09:00");
  const earlier = Number(await map.getAttribute("data-goes"));
  expect(later).toBeGreaterThan(earlier);
  await expect(map).toHaveAttribute("data-vista", view!);
  await page.getByTestId("fullscreen").click();
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "1");
  await page.getByTestId("fullscreen").click();
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-fs", "0");
});

test("modo offline visible en 1920×1080 y 1366×768", async ({ page }) => {
  await page.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await open(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(page.getByTestId("panel-movil-evento")).toBeVisible();
  await expect(page.getByTestId("panel-movil-h6")).toBeVisible();
  await expect(page.getByTestId("brujula-op22")).toBeVisible();
  await page.screenshot({ path: "test-results/op24-vista-inicial-1920x1080.png" });
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(page.getByTestId("panel-movil-evento")).toBeVisible();
  await expect(page.getByTestId("panel-movil-h6")).toBeVisible();
  await expect(page.getByTestId("brujula-op22")).toBeVisible();
  const eventBox = await page.getByTestId("panel-movil-evento").boundingBox();
  const focusBox = await page.locator(".mon-map__focus").boundingBox();
  expect(eventBox).not.toBeNull();
  expect(focusBox).not.toBeNull();
  expect(eventBox!.y + eventBox!.height).toBeLessThan(focusBox!.y);
  await page.screenshot({ path: "test-results/op24-vista-inicial-1366x768.png" });
});
