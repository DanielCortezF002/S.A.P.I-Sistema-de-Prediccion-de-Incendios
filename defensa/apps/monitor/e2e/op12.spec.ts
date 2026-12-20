import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOTS = join(process.cwd(), "evidence", "monitor", "capturas-op14", "op12");
mkdirSync(SHOTS, { recursive: true });
const T = (iso: string) => Date.parse(iso);
const CONTEXTO = T("2024-01-31T14:56Z");

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/monitor/");
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.waitForTimeout(900);
  return { errors };
}
const clock = async (p: Page) => Number(await p.getByTestId("clock").getAttribute("data-t"));

test.describe("OP12 · ventana y ritmo", () => {
  test("arranca 48 h antes del inicio reportado, con la velocidad escrita y la diferencia con H6", async ({ page }) => {
    const { errors } = await open(page);
    expect(await clock(page)).toBe(CONTEXTO);
    await expect(page.getByTestId("ventana-evento")).toHaveAttribute("aria-pressed", "true");
    expect(Number(await page.getByTestId("tl-rows").getAttribute("data-from"))).toBe(CONTEXTO);
    await expect(page.getByTestId("speed").locator("option:checked")).toHaveText("narración de 5 min");
    await expect(page.getByTestId("velocidad")).toContainText("1 s =");
    await expect(page.getByTestId("progreso")).toContainText("narración 0:00 de 5:00");
    await page.getByTestId("ayuda-48h").locator("summary").click();
    await expect(page.getByTestId("ayuda-48h")).toContainText("H6 es el horizonte predictivo de 6 horas del Modelo D");
    await page.screenshot({ path: join(SHOTS, "vista-inicial.png") });
    await page.getByTestId("ayuda-48h").locator("summary").click();
    await page.getByTestId("ventana-288").click();
    expect(Number(await page.getByTestId("tl-rows").getAttribute("data-from"))).toBe(T("2024-01-26T00:00Z"));
    await page.getByTestId("ir-a").fill("2024-01-28T12:00");
    await page.getByTestId("ventana-evento").click();
    expect(await clock(page)).toBe(CONTEXTO);
    expect(errors).toEqual([]);
  });

  test("en el período principal el reloj va a unos 6 minutos por segundo y nada parpadea", async ({ page }) => {
    test.setTimeout(60_000);
    const { errors } = await open(page);
    await page.getByTestId("mk-d-goes").click();
    await page.keyboard.press("Escape");
    await page.getByTestId("play").click();
    await expect(page.getByTestId("velocidad")).toHaveText("1 s = 6 min históricos");
    const r = await page.evaluate(async () => {
      const q = (s: string) => document.querySelector<HTMLElement>(s)!;
      const t = () => Number(q("[data-testid=clock]").dataset.t);
      const t0 = t(), p0 = performance.now();
      let ultimo = t0, retrocesos = 0, estados = 0, tam = 0;
      let est = q("[data-testid=origen-estado]").innerText, caja = "";
      while (performance.now() - p0 < 8000) {
        await new Promise(requestAnimationFrame);
        const n = t();
        if (n < ultimo) retrocesos++;
        ultimo = n;
        const e = q("[data-testid=origen-estado]").innerText;
        if (e !== est) estados++;
        est = e;
        const b = q("[data-testid=monitor-map]").getBoundingClientRect();
        if (caja && caja !== `${b.width}x${b.height}`) tam++;
        caja = `${b.width}x${b.height}`;
      }
      return { horasPorSegundo: (ultimo - t0) / 3_600_000 / ((performance.now() - p0) / 1000), retrocesos, estados, tam };
    });
    expect(r.horasPorSegundo).toBeGreaterThan(0.07);
    expect(r.horasPorSegundo).toBeLessThan(0.13);
    expect(r.retrocesos).toBe(0);
    expect(r.tam).toBe(0);
    expect(r.estados).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });
});

test.describe("OP12 · acontecimientos y panel", () => {
  test("recorrer un grupo con anterior y siguiente; horas FIRMS y detección del mapa consultables", async ({ page }) => {
    const { errors } = await open(page);
    const marca = page.locator("[data-testid=capa-inicio] .mon-mk--n").first();
    await expect(marca).toHaveText(/^\d+ ×\d+$/);
    await marca.click();
    const f = page.getByTestId("ficha");
    await expect(page.getByTestId("ficha-nav")).toContainText(/^.*1 de \d+ en este marcador/);
    await expect(page.getByTestId("ficha-ant")).toBeDisabled();
    const primero = await f.getAttribute("data-clave");
    await page.getByTestId("ficha-sig").click();
    expect(await f.getAttribute("data-clave")).not.toBe(primero);
    await expect(page.getByTestId("ficha-nav")).toContainText("2 de");
    await page.getByTestId("ficha-ant").click();
    expect(await f.getAttribute("data-clave")).toBe(primero);
    const rotulo = (await marca.innerText()).split(" ")[0];
    await expect(f).toContainText(new RegExp(`Acontecimiento ${rotulo}(?!\\d)`, "i"));
    await page.screenshot({ path: join(SHOTS, "grupo-anterior-siguiente.png") });
    await page.keyboard.press("Escape");
    await page.getByTestId(`paso-${T("2024-02-02T18:00Z")}`).click();
    await expect(f).toContainText("62 detecciones térmicas");
    await expect(f).toContainText("no representan propagación");
    expect(await clock(page)).toBe(T("2024-02-02T18:00Z"));
    await page.screenshot({ path: join(SHOTS, "pasada-firms.png") });
    await page.getByTestId("ficha-sig").click();
    expect(await clock(page)).toBeGreaterThan(T("2024-02-02T18:00Z"));
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("capa-sinhora")).toContainText("Resultados retrospectivos:");
    await expect(page.getByTestId("capa-sinhora")).toContainText("Pendientes de evidencia:");
    await expect(page.getByTestId("capa-sinhora")).toContainText("S = sin hora");
    expect(errors).toEqual([]);
  });

  for (const [w, h] of [[1920, 960], [1366, 768]] as const) {
    test(`panel inferior sin recortes en mínimo y sin hueco en máximo a ${w}×${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      const medir = () =>
        page.evaluate(() => {
          const b = document.querySelector<HTMLElement>(".mon-bottom")!.getBoundingClientRect();
          const d = document.querySelector<HTMLElement>("[data-testid=disclaimer]")!.getBoundingClientRect();
          const rows = document.querySelector<HTMLElement>("[data-testid=tl-rows]")!.getBoundingClientRect();
          return { alto: b.height, hueco: b.bottom - d.bottom, recorte: d.bottom - b.bottom, filas: rows.height };
        });
      await page.getByTestId("asa-abajo").focus();
      for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowDown");
      const min = await medir();
      expect(min.recorte, "mínimo sin recorte").toBeLessThanOrEqual(1);
      expect(min.filas).toBeGreaterThan(50);
      await page.screenshot({ path: join(SHOTS, `panel-minimo-${w}.png`) });
      for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowUp");
      const max = await medir();
      expect(max.alto).toBeGreaterThan(min.alto + 100);
      expect(max.hueco, "máximo sin espacio negro").toBeLessThanOrEqual(14);
      expect(max.filas).toBeGreaterThan(min.filas + 100);
      const ppd = Number((await page.getByTestId("monitor-map").getAttribute("data-vista"))!.split(",")[2]);
      expect(ppd, "con el panel al máximo el territorio sigue visible").toBeGreaterThan(300);
      const cabecera = await page.evaluate(() => {
        const r = document.querySelector<HTMLElement>("[data-testid=rosa]")!.getBoundingClientRect();
        const m = document.querySelector<HTMLElement>("[data-testid=monitor-map]")!.getBoundingClientRect();
        return r.top - m.top;
      });
      expect(cabecera, "la rosa no sale del mapa").toBeGreaterThanOrEqual(-1);
      await page.screenshot({ path: join(SHOTS, `panel-maximo-${w}.png`) });
    });
  }
});

test.describe("OP12 · mapa y rosa", () => {
  test("el territorio no desaparece al arrastrar ni con zoom; restablecer vuelve al inicio", async ({ page }) => {
    await open(page);
    const map = page.getByTestId("monitor-map");
    const vista = async () => (await map.getAttribute("data-vista"))!.split(",").map(Number) as [number, number, number];
    const caja = (await map.getAttribute("data-caja"))!.split(",").map(Number);
    const inicial = await vista();
    const m = (await map.boundingBox())!;
    const dentro = async () => {
      const [lon, lat] = await vista();
      expect(lon).toBeGreaterThanOrEqual(caja[0]! - 1e-3);
      expect(lon).toBeLessThanOrEqual(caja[2]! + 1e-3);
      expect(lat).toBeGreaterThanOrEqual(caja[1]! - 0.091);
      expect(lat).toBeLessThanOrEqual(caja[3]! + 1e-3);
    };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
      for (let i = 0; i < 4; i++) {
        await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
        await page.mouse.down();
        await page.mouse.move(m.x + m.width / 2 + dx * 400, m.y + m.height / 2 + dy * 220, { steps: 3 });
        await page.mouse.up();
        await dentro();
      }
    await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
    for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -400);
    await page.waitForTimeout(300);
    expect((await vista())[2]).toBeLessThanOrEqual(9000);
    await dentro();
    for (let i = 0; i < 80; i++) await page.mouse.wheel(0, 400);
    await page.waitForTimeout(300);
    expect((await vista())[2]).toBeGreaterThanOrEqual(inicial[2] * 0.79);
    await page.getByTestId("focus-todo").click();
    await page.waitForTimeout(200);
    expect(await vista()).toEqual(inicial);
  });

  test("la rosa declara observado o estimado y el 30-30-30 de su referencia, sin colorear la aguja", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("rosa-clase")).toHaveText("DMC OBSERVADO");
    await page.getByTestId("ir-a").fill("2024-02-02T12:00");
    await expect(page.getByTestId("rosa-3030")).toContainText("NARANJA · 2 de 3");
    const aguja = () => page.getByTestId("rosa").locator(".mon-rosa__f line").evaluate((e) => getComputedStyle(e).stroke);
    const c1 = await aguja();
    await page.getByTestId("ir-a").fill("2024-02-01T08:00");
    await expect(page.getByTestId("rosa-3030")).toContainText("VERDE · 0 de 3");
    expect(await aguja()).toBe(c1);
    await page.getByTestId("cellselect").selectOption("VP-017");
    await page.getByTestId("sem-fuente").selectOption("era5");
    await expect(page.getByTestId("rosa-clase")).toHaveText("ERA5 ESTIMADO");
    await page.screenshot({ path: join(SHOTS, "rosa-estimado.png") });
  });

  test("con una ficha abierta no aparece el tooltip del mapa", async ({ page }) => {
    await open(page);
    const m = (await page.getByTestId("monitor-map").boundingBox())!;
    await page.mouse.click(m.x + m.width * 0.5, m.y + m.height * 0.55);
    await expect(page.getByTestId("ficha")).toBeVisible();
    await page.mouse.move(m.x + m.width * 0.3, m.y + m.height * 0.5);
    await expect(page.getByTestId("tooltip-celda")).toHaveCount(0);
    await expect(page.getByTestId("ficha-estado")).toHaveCount(0);
  });
});

test.describe("OP12 · delta del auditor", () => {
  test("la ayuda describe la narración real y la capa de prensa lo dice", async ({ page }) => {
    await open(page);
    await expect(page.locator(".mon-tl__names")).toContainText("Inicio · reportado por prensa");
    await page.getByRole("button", { name: "? Ayuda" }).click();
    const ayuda = page.getByRole("dialog", { name: "Ayuda" });
    await expect(ayuda).toContainText("unas 120 h) en 300 s, a ritmo variable");
    await expect(ayuda).not.toContainText("recorre las 288 horas");
    expect((Date.parse("2024-02-05T15:00Z") - CONTEXTO) / 3_600_000).toBeCloseTo(120, 0);
    await page.screenshot({ path: join(SHOTS, "ayuda-ritmo.png") });
  });

  test("?speed=0 activa la narración y 4–8 h/s advierten", async ({ page }) => {
    await page.goto("/monitor/?speed=8");
    await expect(page.getByTestId("speed")).toHaveValue("8");
    await expect(page.getByTestId("aviso-rapido")).toBeVisible();
    await page.screenshot({ path: join(SHOTS, "aviso-ritmo-rapido.png") });
    await page.getByTestId("speed").selectOption("2");
    await expect(page.getByTestId("aviso-rapido")).toHaveCount(0);
    await page.goto("/monitor/?speed=0&play=1");
    await expect(page.getByTestId("speed")).toHaveValue("0");
    await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("progreso")).toContainText("de 5:00");
  });
});

