import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { devices, expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOTS = join(process.cwd(), "evidence", "monitor", "capturas-op14", "op09");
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
  await page.waitForTimeout(800);
  return { errors, external };
}
const clock = async (p: Page) => Number(await p.getByTestId("clock").getAttribute("data-t"));
const play = (p: Page) => p.getByTestId("play").getAttribute("aria-pressed");

test.describe("OP09 · reproductor", () => {
  test("clic y arrastre en las capas llevan a cualquier instante, hacia adelante y atrás", async ({ page }) => {
    const { errors } = await open(page);
    await page.getByTestId("ventana-288").click();
    const r = (await page.getByTestId("tl-rows").boundingBox())!;
    const y = r.y + r.height * 0.6;
    const en = (f: number) => r.x + r.width * f;
    const span = T("2024-02-06T23:00Z") - T("2024-01-26T00:00Z");
    for (const f of [0.8, 0.1, 0.55]) {
      await page.mouse.click(en(f), y);
      expect(Math.abs((await clock(page)) - (T("2024-01-26T00:00Z") + f * span))).toBeLessThan(2 * H);
    }
    await page.mouse.move(en(0.7), y);
    await page.mouse.down();
    const vistos: number[] = [];
    for (const f of [0.6, 0.45, 0.3, 0.5]) {
      await page.mouse.move(en(f), y, { steps: 4 });
      vistos.push(await clock(page));
    }
    await page.mouse.up();
    expect(vistos[1]).toBeLessThan(vistos[0]!);
    expect(vistos[2]).toBeLessThan(vistos[1]!);
    expect(vistos[3]).toBeGreaterThan(vistos[2]!);
    // Vista previa al pasar el cursor: fecha, hora y acontecimiento; desaparece al salir.
    await page.mouse.move(en(0.64), y);
    await expect(page.getByTestId("preview")).toContainText("Chile");
    await expect(page.getByTestId("preview")).toContainText("30-30-30");
    await page.screenshot({ path: join(SHOTS, "reproductor-vista-previa.png") });
    await page.mouse.move(600, 200);
    await expect(page.getByTestId("preview")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("con zoom, mantener el puntero quieto no desplaza la hora", async ({ page }) => {
    await open(page);
    await page.getByTestId("jump-pico").click();
    await page.getByTestId("zoom").selectOption("24");
    for (const target of ["scrub", "tl-rows"]) {
      const b = (await page.getByTestId(target).boundingBox())!;
      await page.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2);
      await page.mouse.down();
      const serie: number[] = [];
      for (let i = 0; i < 6; i++) {
        await page.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2 + (i % 2));
        await page.waitForTimeout(60);
        serie.push(await clock(page));
      }
      await page.mouse.up();
      expect(new Set(serie).size, target).toBe(1);
    }
  });

  test("play y pausa inmediatos, retroceder pausa, reiniciar y teclado", async ({ page }) => {
    await open(page);
    await page.getByTestId("jump-pico").click();
    await page.getByTestId("speed").selectOption("8");
    await page.getByTestId("play").click();
    expect(await play(page)).toBe("true");
    await page.getByTestId("play").click();
    expect(await play(page)).toBe("false");
    const quieto = await clock(page);
    await page.waitForTimeout(300);
    expect(await clock(page)).toBe(quieto);
    await page.getByTestId("play").click();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Retroceder una hora" }).click();
    expect(await play(page)).toBe("false");
    const tras = await clock(page);
    await page.waitForTimeout(300);
    expect(await clock(page)).toBe(tras);
    // La barra espaciadora pausa aunque lo último pulsado haya sido un marcador.
    await page.getByTestId("mk-d-goes").click();
    await page.keyboard.press(" ");
    expect(await play(page)).toBe("true");
    await page.keyboard.press("k");
    expect(await play(page)).toBe("false");
    await page.keyboard.press(".");
    const sig = await clock(page);
    await page.keyboard.press(",");
    expect(await clock(page)).toBeLessThan(sig);
    await page.keyboard.press("End");
    expect(await clock(page)).toBe(T("2024-02-06T23:00Z"));
    await page.getByTestId("reset").click();
    expect(await clock(page)).toBe(T("2024-01-31T14:56Z"));
    expect(await play(page)).toBe("false");
  });

  test("al retroceder el estado se reconstruye igual que al avanzar", async ({ page }) => {
    await open(page);
    const estado = async () => ({ hud: await page.locator(".mon-map-hud").innerText(), crit: await page.getByTestId("crit").innerText(), goes: await page.getByTestId("monitor-map").getAttribute("data-goes"), posterior: await page.getByTestId("monitor-map").getAttribute("data-posterior") });
    await page.getByTestId("mk-d-goes").click();
    const antes = await estado();
    await page.getByTestId("jump-fin").click();
    expect((await estado()).hud).not.toBe(antes.hud);
    await page.getByTestId("mk-d-goes").click();
    expect(await estado()).toEqual(antes);
  });
});

test.describe("OP09 · navegación táctil", () => {
  test.use({ hasTouch: true, viewport: devices["iPad Pro 11 landscape"].viewport });
  test("tocar y arrastrar la barra con el dedo mueve el reloj", async ({ page }) => {
    await open(page);
    await page.getByTestId("ventana-288").tap();
    const r = (await page.getByTestId("tl-rows").boundingBox())!;
    await page.touchscreen.tap(r.x + r.width * 0.75, r.y + r.height * 0.6);
    const a = await clock(page);
    expect(a).toBeGreaterThan(T("2024-02-02T00:00Z"));
    const cdp = await page.context().newCDPSession(page);
    const pt = (f: number) => [{ x: r.x + r.width * f, y: r.y + r.height * 0.6 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(0.7) });
    for (const f of [0.6, 0.5, 0.35]) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(f) });
      // El navegador agrupa los movimientos táctiles por cuadro: se deja pasar al menos uno entre posiciones.
      await page.waitForTimeout(80);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect(await clock(page)).toBeLessThan(a - 48 * H);
  });
});

test.describe("OP09 · territorio, viento y paneles", () => {
  test("tooltip de celda, búsqueda y selección", async ({ page }) => {
    const { errors } = await open(page);
    await page.getByTestId("ev-m-hr-30").getByRole("button").click();
    await page.keyboard.press("Escape");
    const m = (await page.getByTestId("monitor-map").boundingBox())!;
    await page.mouse.move(m.x + m.width * 0.5, m.y + m.height * 0.55);
    const tip = page.getByTestId("tooltip-celda");
    await expect(tip).toContainText(/VP-\d{3}/);
    await expect(tip).toContainText("DMC");
    await expect(tip).toContainText("clic para el detalle");
    await page.screenshot({ path: join(SHOTS, "tooltip-celda.png") });
    await page.getByTestId("buscar").fill("vp-017");
    await page.getByTestId("buscar-ir").click();
    await expect(page.getByTestId("cell").locator("h2")).toContainText("VP-017");
    await page.getByTestId("buscar").fill("V3-r3c8");
    await page.getByTestId("buscar-ir").click();
    await expect(page.getByTestId("cell-exp")).toBeVisible();
    await page.getByTestId("buscar").fill("xyz");
    await page.getByTestId("buscar-ir").click();
    await expect(page.getByText("Sin resultados para «xyz».")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("rosa de los vientos: procedencia, desplazamiento y datos insuficientes", async ({ page }) => {
    await open(page);
    await page.getByTestId("ev-m-hr-30").getByRole("button").click();
    await page.keyboard.press("Escape");
    const rosa = page.getByTestId("rosa");
    const desde = Number(await rosa.getAttribute("data-desde"));
    expect(Number(await rosa.getAttribute("data-hacia"))).toBe((desde + 180) % 360);
    await expect(page.getByTestId("rosa-viene")).toContainText("°");
    expect(await page.getByTestId("monitor-map").getAttribute("data-estacion-desde")).toBe(String(desde));
    await expect(page.getByTestId("rosa-kmh")).toContainText("km/h");
    await expect(rosa).toContainText("Rodelillo");
    await expect(rosa).toContainText("Chile");
    await expect(rosa).toContainText("no dirección de propagación");
    const t1 = await rosa.innerText();
    await page.getByTestId("jump-pico").click();
    expect(await rosa.innerText()).not.toBe(t1);
    await page.getByTestId("cellselect").selectOption("VP-017");
    await page.getByTestId("sem-fuente").selectOption("era5");
    await expect(rosa).toContainText("nodo");
    await page.screenshot({ path: join(SHOTS, "rosa-era5.png") });
    await page.getByTestId("cellselect").selectOption("EXT r-2 c1");
    await expect(page.getByTestId("rosa-sin-datos")).toContainText("fuera de la cobertura ERA5");
    await page.screenshot({ path: join(SHOTS, "rosa-sin-datos.png") });
  });

  test("cobertura explicada con las cifras acreditadas", async ({ page }) => {
    await open(page);
    await page.getByTestId("por-que").locator("summary").click();
    await expect(page.getByTestId("por-que")).toContainText("no la del suelo");
    await page.getByTestId("cifras-cobertura").locator("summary").click();
    const c = page.getByTestId("cifras-cobertura");
    for (const x of ["199/207", "92/207", "84 con ERA5 + 8 solo con estaciones NOAA", "84/207", "115", "sin información suficiente: 8"]) await expect(c).toContainText(x);
    await page.screenshot({ path: join(SHOTS, "cobertura-explicada.png") });
  });

  for (const [w, h] of [[1920, 1080], [1366, 768]] as const) {
    test(`paneles plegables y redimensionables sin recortes a ${w}×${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const { errors, external } = await open(page);
      const ancho = async (sel: string) => (await page.locator(sel).boundingBox())!.width;
      const mapa = await ancho(".mon-center");
      await page.getByTestId("asa-izq").focus();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      expect(await ancho(".mon-left")).toBeCloseTo(312, 0);
      const asa = (await page.getByTestId("asa-der").boundingBox())!;
      await page.mouse.move(asa.x + 3, asa.y + 120);
      await page.mouse.down();
      await page.mouse.move(w - 420, asa.y + 120, { steps: 5 });
      await page.mouse.up();
      expect(Math.abs((await ancho(".mon-right")) - 420)).toBeLessThan(5);
      await page.getByTestId("plegar-izq").click();
      await page.getByTestId("plegar-der").click();
      expect(await ancho(".mon-center")).toBeGreaterThan(mapa + 300);
      await page.screenshot({ path: join(SHOTS, `paneles-plegados-${w}.png`) });
      await page.getByTestId("plegar-izq").click();
      await page.getByTestId("plegar-der").click();
      // Nada fuera de la pantalla: controles principales, rosa y botones de cabecera.
      for (const id of ["play", "reset", "ev-next", "speed", "zoom", "clock", "scrub", "impacto-btn", "fullscreen", "rosa-ampliar", "buscar", "version"]) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b.x, id).toBeGreaterThanOrEqual(0);
        expect(b.y, id).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, id).toBeLessThanOrEqual(w + 1);
        expect(b.y + b.height, id).toBeLessThanOrEqual(h + 1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: join(SHOTS, `exploracion-${w}x${h}.png`) });
      // El mapa conserva la mayor parte de la altura.
      expect((await page.locator(".mon-center").boundingBox())!.height).toBeGreaterThan(h * 0.55);
      expect(errors).toEqual([]);
      expect(external).toEqual([]);
    });
  }
});

test.describe("OP09 · modos", () => {
  test("la portada presenta el monitor como interfaz principal sin quitar las anteriores", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("main")).toContainText("Interfaz principal de la versión académica");
    for (const href of ["/monitor/", "/dashboard/", "/operaciones/"]) await expect(page.locator(`main a[href="${href}"]`).first()).toBeVisible();
    await page.screenshot({ path: join(SHOTS, "portada.png") });
  });
});
