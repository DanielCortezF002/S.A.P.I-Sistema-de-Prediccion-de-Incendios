import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOTS = join(process.cwd(), "evidence", "monitor", "capturas-op14", "op10");
mkdirSync(SHOTS, { recursive: true });
const H = 3_600_000;
const T = (iso: string) => Date.parse(iso);

async function open(page: Page, path = "/monitor/") {
  const errors: string[] = [];
  const external: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!["127.0.0.1", "localhost"].includes(u.hostname) && u.protocol.startsWith("http")) external.push(r.url());
  });
  await page.goto(path);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.waitForTimeout(900);
  return { errors, external };
}
const clock = async (p: Page) => Number(await p.getByTestId("clock").getAttribute("data-t"));
const playing = async (p: Page) => (await p.getByTestId("play").getAttribute("aria-pressed")) === "true";
/** Estado de todas las capas visibles en el instante: debe depender solo de la hora. */
const estado = async (p: Page) => ({
  hud: await p.locator(".mon-map-hud").innerText(),
  crit: await p.getByTestId("crit").innerText(),
  rosa: await p.getByTestId("rosa").innerText(),
  goes: await p.getByTestId("monitor-map").getAttribute("data-goes"),
  posterior: await p.getByTestId("monitor-map").getAttribute("data-posterior"),
  origen: await p.getByTestId("origen-estado").innerText(),
  fuente: await p.getByTestId("sem-fuente").inputValue(),
});

test.describe("OP10 · una sola interfaz y versión", () => {
  test("no hay modo defensa; la versión muestra el SHA compilado", async ({ page }) => {
    const { errors, external } = await open(page, "/monitor/?modo=defensa");
    await expect(page.getByTestId("defense-btn")).toHaveCount(0);
    await expect(page.getByText(/Modo defensa/i)).toHaveCount(0);
    await page.keyboard.press("d");
    expect(await playing(page)).toBe(false);
    await page.getByTestId("version").click();
    const sha = (await page.getByTestId("version-sha").innerText()).trim();
    expect(sha).toMatch(/^[0-9a-f]{40}(\+cambios-locales)?$/);
    await expect(page.getByTestId("monitor")).toHaveAttribute("data-sha", sha);
    await page.screenshot({ path: join(SHOTS, "version.png") });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("version-caja")).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });
});

test.describe("OP10 · caso de aceptación del reproductor", () => {
  for (const [inicio, otro] of [["2024-02-02T09:00", "mk-d-goes"], ["2024-02-02T14:00", "ev-prev"], ["2024-02-03T08:30", "ev-next"]] as const) {
    test(`desde ${inicio} Chile: reproducir, pausar, otro acontecimiento, reanudar y retroceder un día`, async ({ page }) => {
      const { errors } = await open(page);
      const base = T(`${inicio}:00-03:00`);
      await page.getByTestId("ir-a").fill(inicio);
      expect(await clock(page)).toBe(base);
      await page.getByTestId("play").click();
      const muestras: number[] = [];
      for (let i = 0; i < 6; i++) {
        await page.waitForTimeout(400);
        muestras.push(await clock(page));
      }
      // Continúa desde ese instante, sin saltos ni congelamientos: el ritmo narrativo va de 0,09 a 0,5 h/s según el tramo.
      expect(muestras[0]! - base).toBeGreaterThan(0.01 * H);
      expect(muestras[0]! - base).toBeLessThan(0.8 * H);
      muestras.slice(1).forEach((m, i) => {
        expect(m - muestras[i]!).toBeGreaterThan(0.02 * H);
        expect(m - muestras[i]!).toBeLessThan(0.4 * H);
      });
      await page.getByTestId("play").click();
      const pausa = await clock(page);
      await page.waitForTimeout(500);
      expect(await clock(page)).toBe(pausa);

      await page.getByTestId(otro).click();
      const salto = await clock(page);
      expect(salto).not.toBe(pausa);
      await page.keyboard.press("Escape");
      await page.getByTestId("play").click();
      await page.waitForTimeout(700);
      expect(await clock(page)).toBeGreaterThan(salto);
      await page.getByTestId("play").click();

      const atras = base - 24 * H;
      const campo = new Date(atras - 3 * H).toISOString().slice(0, 16);
      await page.getByTestId("ir-a").fill(campo);
      expect(await clock(page)).toBe(atras);
      expect(await playing(page)).toBe(false);
      const volviendo = await estado(page);
      // El mismo instante alcanzado en una página recién abierta debe dar exactamente el mismo estado.
      await page.reload();
      await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
      await page.getByTestId("ir-a").fill(campo);
      await page.waitForTimeout(400);
      expect(await estado(page)).toEqual(volviendo);
      expect(errors).toEqual([]);
    });
  }

  test("al llegar al final se detiene y no se reinicia sola", async ({ page }) => {
    await open(page);
    await page.getByTestId("ir-a").fill("2024-02-06T18:00");
    await page.getByTestId("speed").selectOption("8");
    await page.getByTestId("play").click();
    await expect.poll(() => playing(page), { timeout: 15_000 }).toBe(false);
    expect(await clock(page)).toBe(T("2024-02-06T23:00Z"));
    await page.getByTestId("play").click();
    await page.waitForTimeout(400);
    expect(await clock(page)).toBe(T("2024-02-06T23:00Z"));
    await page.getByTestId("reset").click();
    expect(await clock(page)).toBe(T("2024-01-31T14:56Z"));
  });

  test("la velocidad por defecto es la narración de 5 min y el progreso lo dice", async ({ page }) => {
    await open(page);
    await page.getByTestId("reset").click();
    await expect(page.getByTestId("speed").locator("option:checked")).toHaveText("narración de 5 min");
    await expect(page.getByTestId("progreso")).toContainText("narración 0:00 de 5:00");
  });
});

test.describe("OP10 · panel temporal, fichas y texto", () => {
  test("el panel inferior se redimensiona arrastrando su borde, se pliega y se restablece", async ({ page }) => {
    await open(page);
    const alto = async () => (await page.locator(".mon-bottom").boundingBox())!.height;
    const inicial = await alto();
    const asa = (await page.getByTestId("asa-abajo").boundingBox())!;
    await page.mouse.move(asa.x + asa.width / 2, asa.y + 3);
    await page.mouse.down();
    await page.mouse.move(asa.x + asa.width / 2, asa.y - 140, { steps: 6 });
    await page.mouse.up();
    expect(await alto()).toBeGreaterThan(inicial + 110);
    await page.screenshot({ path: join(SHOTS, "panel-temporal-ampliado.png") });
    await page.getByTestId("tl-plegar").click();
    expect(await alto()).toBeLessThan(130);
    await expect(page.getByTestId("tl-rows")).toHaveCount(0);
    await expect(page.getByTestId("play")).toBeInViewport();
    await page.getByTestId("tl-plegar").click();
    await page.getByTestId("asa-abajo").focus();
    await page.keyboard.press("ArrowDown");
    for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowDown");
    expect(await alto()).toBeGreaterThanOrEqual(229);
    await page.getByTestId("restablecer").click();
    expect(await alto()).toBeCloseTo(inicial, 0);
    for (const k of ["meteo", "regla", "inicio", "detecciones", "territorio", "impacto", "respuesta", "sinhora"]) await expect(page.getByTestId(`capa-${k}`)).toBeVisible();
    await expect(page.getByTestId("capa-respuesta")).toContainText("Sin hitos de respuesta o control acreditados");
  });

  test("ficha de acontecimiento, estación y celda: centrada, ampliable, desplazable, con Escape", async ({ page }) => {
    const { errors } = await open(page);
    await page.getByTestId("mk-d-goes").click();
    const f = page.getByTestId("ficha");
    for (const x of ["Acontecimiento", "Hora de Chile", "UTC", "Categoría", "Sector", "Celda", "Meteorología", "Detecciones cercanas", "Fuente", "Verificación"]) await expect(f).toContainText(x);
    const m = (await page.locator(".mon-center").boundingBox())!;
    const c = (await f.boundingBox())!;
    expect(Math.abs(c.x + c.width / 2 - (m.x + m.width / 2))).toBeLessThan(3);
    expect(c.height).toBeLessThanOrEqual(m.height);
    await page.screenshot({ path: join(SHOTS, "ficha-acontecimiento.png") });
    await page.getByTestId("ficha-ampliar").click();
    expect((await f.boundingBox())!.width).toBeGreaterThan(c.width);
    await page.keyboard.press("Escape");
    await expect(f).toHaveCount(0);
    await page.getByTestId("nodate-a-conaf").click();
    await expect(f).toContainText("sin hora acreditada");
    await page.getByTestId("ficha-cerrar").click();
    await page.getByTestId("ver-estacion").click();
    await expect(f).toContainText("Estación meteorológica (no es un foco)");
    await page.getByTestId("ficha-cerrar").click();
    // Clic en una celda del mapa.
    await page.mouse.click(m.x + m.width * 0.5, m.y + m.height * 0.55);
    await expect(f).toContainText("Celda de la matriz académica");
    await page.screenshot({ path: join(SHOTS, "ficha-celda.png") });
    await page.getByTestId("ficha-accion").click();
    await expect(f).toHaveCount(0);
    await expect(page.getByTestId("cell-id")).toBeInViewport();
    // Sin tooltips nativos que repitan la descripción en la línea temporal.
    expect(await page.locator(".mon-tl [title]").count()).toBe(0);
    expect(errors).toEqual([]);
  });

  test("clic en la estación del mapa abre su ficha", async ({ page }) => {
    await open(page);
    const map = page.getByTestId("monitor-map");
    const [x, y] = (await map.getAttribute("data-estacion-xy"))!.split(",").map(Number);
    const m = (await map.boundingBox())!;
    await page.mouse.click(m.x + x!, m.y + y!);
    await expect(page.getByTestId("ficha")).toHaveAttribute("data-clave", "estacion");
  });

  test("control de tamaño de texto y Ctrl+rueda libre para el navegador", async ({ page }) => {
    await open(page);
    const h = async () => (await page.getByTestId("crit").boundingBox())!.height;
    const antes = await h();
    for (let i = 0; i < 3; i++) await page.getByTestId("texto-mas").click();
    expect(await h()).toBeGreaterThan(antes * 1.15);
    await page.getByTestId("restablecer").click();
    expect(await h()).toBeCloseTo(antes, 0);
    const consumido = await page.getByTestId("monitor-map").evaluate((el) => !el.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true })));
    expect(consumido).toBe(false);
  });
});

test.describe("OP10 · rosa, viento y anotaciones", () => {
  for (const [w, h] of [[1920, 1080], [1536, 864], [1366, 768], [1280, 720]] as const) {
    test(`la rosa se ve completa a ${w}×${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      const rosa = page.getByTestId("rosa");
      await expect(rosa).toBeInViewport({ ratio: 1 });
      await expect(rosa.locator("svg")).toBeVisible();
      for (const x of ["N", "NE", "SO", "NO", "0°", "270°", "Viene del", "Va hacia el", "Velocidad", "Ráfaga", "Cobertura", "propagación"]) await expect(rosa).toContainText(x);
      const mapa = (await page.locator(".mon-center").boundingBox())!;
      const r = (await rosa.boundingBox())!;
      expect(r.y).toBeGreaterThanOrEqual(mapa.y - 1);
      expect(r.y + r.height).toBeLessThanOrEqual(mapa.y + mapa.height + 1);
      // El panel temporal cabe entero: no hay que desplazarse para ver sus pistas ni la advertencia.
      if (h >= 768) expect(await page.locator(".mon-bottom").evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(4);
      await page.screenshot({ path: join(SHOTS, `inicio-${w}x${h}.png`) });
    });
  }

  test("la rosa gira con el reloj y coincide con la flecha de la estación; se amplía", async ({ page }) => {
    await open(page);
    const rosa = page.getByTestId("rosa");
    const vistos = new Set<string>();
    for (const f of ["2024-02-02T06:00", "2024-02-02T12:00", "2024-02-02T17:00", "2024-02-03T10:00"]) {
      await page.getByTestId("ir-a").fill(f);
      const desde = Number(await rosa.getAttribute("data-desde"));
      expect(Number(await rosa.getAttribute("data-hacia"))).toBe((desde + 180) % 360);
      expect(await page.getByTestId("monitor-map").getAttribute("data-estacion-desde")).toBe(String(desde));
      vistos.add(String(desde));
    }
    expect(vistos.size).toBeGreaterThan(1);
    const w0 = (await rosa.boundingBox())!.width;
    await page.getByTestId("rosa-ampliar").click();
    expect((await rosa.boundingBox())!.width).toBeGreaterThan(w0 + 80);
    await page.screenshot({ path: join(SHOTS, "rosa-ampliada.png") });
  });

  test("las partículas siguen visibles al acercar, arrastrar y reproducir", async ({ page }) => {
    await open(page);
    const map = page.getByTestId("monitor-map");
    const trazos = () =>
      page.evaluate(() => {
        const c = document.querySelectorAll<HTMLCanvasElement>("[data-testid=monitor-map] canvas")[1]!;
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]! > 20) n++;
        return n;
      });
    const n = async () => Number(await map.getAttribute("data-particulas"));
    expect(await n()).toBeGreaterThan(50);
    for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Acercar" }).click();
    await page.waitForTimeout(600);
    expect(await n()).toBeGreaterThan(50);
    expect(await trazos()).toBeGreaterThan(2000);
    const m = (await map.boundingBox())!;
    await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(m.x + m.width / 2 - i * 40, m.y + m.height / 2, { steps: 2 });
    await page.waitForTimeout(80);
    expect(await trazos()).toBeGreaterThan(1000);
    await page.mouse.up();
    await page.screenshot({ path: join(SHOTS, "particulas-tras-zoom.png") });
    await page.getByTestId("focus-todo").click();
    await page.getByTestId("play").click();
    await page.waitForTimeout(800);
    expect(await trazos()).toBeGreaterThan(2000);
    await page.getByTestId("play").click();
    // Fuente sin viento: ni partículas ni flechas inventadas.
    await page.getByTestId("sem-fuente").selectOption("era5land");
    await expect.poll(n).toBe(0);
    await expect(page.getByTestId("rosa-campo")).toContainText("sin flechas ni partículas");
  });

  test("con movimiento reducido se avisa, el viento queda dibujado y puede animarse", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await expect(page.getByTestId("animacion-reducida")).toContainText("dibuja detenido");
    expect(Number(await page.getByTestId("monitor-map").getAttribute("data-particulas"))).toBeGreaterThan(50);
    const foto = () => page.evaluate(() => document.querySelectorAll<HTMLCanvasElement>("[data-testid=monitor-map] canvas")[1]!.toDataURL().length);
    const quieto = await foto();
    await page.waitForTimeout(500);
    expect(Math.abs((await foto()) - quieto)).toBeLessThan(quieto * 0.02);
    await page.getByTestId("animar-siempre").check();
    await page.waitForTimeout(700);
    expect(await foto()).not.toBe(quieto);
  });

  test("una anotación se arrastra sin mover su punto y al pulsarla abre la ficha", async ({ page }) => {
    await open(page);
    await page.getByTestId("ir-a").fill("2024-02-02T12:30");
    await page.waitForTimeout(500);
    const map = page.getByTestId("monitor-map");
    const leer = async () => (await map.getAttribute("data-anotaciones"))!.split(";").map((x) => {
      const [id, r] = x.split(":");
      const [x0, y0, w, h] = r!.split(",").map(Number);
      return { id: id!, x: x0!, y: y0!, w: w!, h: h! };
    });
    const a = (await leer())[0]!;
    expect(a.h).toBeGreaterThanOrEqual(40);
    const m = (await map.boundingBox())!;
    await page.mouse.move(m.x + a.x + 30, m.y + a.y + 12);
    await page.mouse.down();
    await page.mouse.move(m.x + a.x - 120, m.y + a.y + 140, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const b = (await leer()).find((x) => x.id === a.id)!;
    expect(b.x).toBeLessThan(a.x - 100);
    expect(b.y).toBeGreaterThan(a.y + 90);
    await expect(page.getByTestId("ficha")).toHaveCount(0);
    await page.screenshot({ path: join(SHOTS, "anotacion-movida.png") });
    await page.mouse.click(m.x + b.x + 30, m.y + b.y + 12);
    await expect(page.getByTestId("ficha")).toHaveAttribute("data-clave", `ev:${a.id}`);
  });
});
