import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOTS = join(process.cwd(), "evidence", "monitor", "capturas-op14");
mkdirSync(SHOTS, { recursive: true });
const T = (iso: string) => Date.parse(iso);

async function open(page: Page, url = "/monitor/") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.waitForTimeout(900);
  return { errors };
}
const clock = async (p: Page) => Number(await p.getByTestId("clock").getAttribute("data-t"));
const rango = async (p: Page) => Number(await p.getByTestId("tl-rows").getAttribute("data-to")) - Number(await p.getByTestId("tl-rows").getAttribute("data-from"));

test.describe("OP13 · línea temporal", () => {
  test("Ctrl + rueda acerca y aleja sin mover el reloj", async ({ page }) => {
    const { errors } = await open(page);
    const r = (await page.getByTestId("tl-rows").boundingBox())!;
    const t = await clock(page);
    const todo = await rango(page);
    await page.mouse.move(r.x + r.width * 0.42, r.y + r.height / 2);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -120);
    await expect.poll(() => rango(page)).toBe(48 * 3_600_000);
    await page.mouse.wheel(0, -120);
    await expect.poll(() => rango(page)).toBe(24 * 3_600_000);
    await page.keyboard.up("Control");
    expect(await clock(page)).toBe(t);
    expect(Number(await page.getByTestId("tl-rows").getAttribute("data-from"))).toBeGreaterThan(T("2024-02-01T00:00Z"));
    await page.screenshot({ path: join(SHOTS, "timeline-zoom.png") });
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 120);
    await page.mouse.wheel(0, 120);
    await page.keyboard.up("Control");
    await expect.poll(() => rango(page)).toBe(todo);
    expect(errors).toEqual([]);
  });

  for (const [w, h] of [[1920, 1080], [1366, 768]] as const) {
    test(`los marcadores no se solapan a ${w}×${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      const choques = await page.evaluate(() =>
        [...document.querySelectorAll("[data-testid=tl-rows] .mon-tl__row")].flatMap((fila) => {
          const b = [...fila.querySelectorAll(".mon-mk")].map((m) => m.getBoundingClientRect()).sort((a, c) => a.left - c.left);
          return b.slice(1).filter((x, i) => x.left < b[i]!.right - 1).map((x) => Math.round(b[0]!.left + x.left));
        }),
      );
      expect(choques).toEqual([]);
    });
  }

  test("un grupo se despliega y permite ir a cualquiera de sus acontecimientos", async ({ page }) => {
    await open(page);
    const marca = page.locator("[data-testid=capa-inicio] .mon-mk--n").first();
    const n = Number((await marca.innerText()).split("×")[1]);
    await marca.click();
    await page.getByTestId("ficha-grupo").locator("summary").click();
    const filas = page.getByTestId("ficha-grupo").locator("li button");
    await expect(filas).toHaveCount(n);
    await filas.nth(n - 1).click();
    await expect(page.getByTestId("ficha-nav")).toContainText(`${n} de ${n}`);
    await page.screenshot({ path: join(SHOTS, "grupo-desplegado.png") });
  });

  test("×1 a ×4 aceleran la narración de 5 minutos", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("x1")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("x4").click();
    await expect(page.getByTestId("progreso")).toContainText("de 1:15");
    await page.getByTestId("x2").click();
    await expect(page.getByTestId("progreso")).toContainText("de 2:30");
    await page.getByTestId("play").click();
    const a = await clock(page);
    await page.waitForTimeout(1000);
    const h = (await clock(page) - a) / 3_600_000;
    expect(h).toBeGreaterThan(1);
    expect(h).toBeLessThan(2.2);
  });
});

test.describe("OP13 · semáforo, detecciones y ayuda", () => {
  test("con la estación no se tiñen las celdas y se distinguen las tres lecturas", async ({ page }) => {
    await open(page, "/monitor/?t=2024-02-02T15:00:00Z");
    await expect(page.getByTestId("tres-capas")).toContainText("no tiñe las celdas");
    await expect(page.getByTestId("tres-capas")).toContainText("no disponible en este monitor");
    await expect(page.getByTestId("legend-firms")).toContainText("no riesgo ni predicción");
    await page.screenshot({ path: join(SHOTS, "estacion-sin-tenir-matriz.png") });
    await page.getByTestId("sem-fuente").selectOption("era5");
    await expect(page.getByTestId("tres-capas")).toContainText("por bloques");
    await page.screenshot({ path: join(SHOTS, "era5-por-bloques.png") });
    await page.goto("/monitor/?t=2024-02-02T19:00:00Z");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(SHOTS, "detecciones-por-potencia.png") });
  });

  test("la ayuda queda por encima de la rosa", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "? Ayuda" }).click();
    const tapada = await page.evaluate(() => {
      const r = document.querySelector("[data-testid=rosa]")!.getBoundingClientRect();
      const en = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)!;
      return !!en.closest(".mon-help");
    });
    expect(tapada).toBe(true);
    await page.screenshot({ path: join(SHOTS, "ayuda-sobre-rosa.png") });
  });
});

test.describe("OP13 · recorrido guiado y cierre", () => {
  test("el recorrido arranca, cambia de tramo y termina en el impacto documentado", async ({ page }) => {
    test.setTimeout(120_000);
    const { errors } = await open(page);
    const map = page.getByTestId("monitor-map");
    const ppd = async () => Number((await map.getAttribute("data-vista"))!.split(",")[2]);
    const general = await ppd();
    await page.getByTestId("guia-iniciar").click();
    await expect(page.getByTestId("guia")).toHaveAttribute("data-paso", "contexto");
    await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("ir-a").fill("2024-02-02T12:30");
    await expect(page.getByTestId("guia")).toHaveAttribute("data-paso", "inicio");
    // Desde OP14 el acercamiento ocurre en las pausas narrativas (op14.spec.ts), no al saltar a una hora.
    await page.waitForTimeout(1600);
    await page.screenshot({ path: join(SHOTS, "guia-primer-acontecimiento.png") });
    await page.getByTestId("ir-a").fill("2024-02-02T14:00");
    await expect(page.getByTestId("guia")).toHaveAttribute("data-paso", "general");
    await expect.poll(ppd).toBeLessThan(general * 1.05);
    await page.getByTestId("ir-a").fill("2024-02-05T11:00");
    // Una pausa narrativa puede haber detenido el reloj antes: se reanuda a mano.
    if ((await page.getByTestId("play").getAttribute("aria-pressed")) === "false") await page.getByTestId("play").click();
    await expect(page.getByTestId("cierre")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
    expect(await clock(page)).toBe(T("2024-02-05T15:00Z"));
    const c = page.getByTestId("cierre");
    await expect(c).toContainText("Impacto documentado posterior al evento");
    await expect(page.getByTestId("cierre-H-FALLECIDOS")).toContainText("138");
    await expect(page.getByTestId("cierre-V-MINVU-CATASTRO")).toContainText("Unidades habitacionales con daño");
    await expect(page.getByTestId("cierre-desglose")).toHaveText("3.820 en poblaciones consolidadas + 789 familias de campamentos");
    await expect(page.getByTestId("cierre-T-SUPERFICIE")).toContainText("8.656,5 ha");
    await page.getByTestId("tab-aporte").click();
    await expect(page.getByTestId("contrafactual")).toContainText("no validado causalmente");
    await expect(page.getByTestId("contrafactual")).toContainText("No se estima ningún porcentaje");
    await expect(page.getByTestId("guia")).toHaveCount(0);
    await expect(page.getByTestId("rosa")).toHaveCount(0);
    await page.waitForTimeout(1800);
    await page.screenshot({ path: join(SHOTS, "cierre-impacto.png") });
    await page.getByTestId("cierre-cerrar").click();
    await expect(c).toHaveCount(0);
    await expect(page.getByTestId("rosa")).toBeVisible();
    // Reproducir desde el cierre lo oculta: el reloj nunca avanza detrás de él.
    await page.getByTestId("cierre-ver").click();
    await page.getByTestId("play").click();
    await expect(c).toHaveCount(0);
    await page.getByTestId("play").click();
    await page.getByTestId("guia-salir").click();
    await expect(page.getByTestId("guia")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  for (const [w, h] of [[1920, 1080], [1366, 768]] as const) {
    test(`cierre y recorrido caben a ${w}×${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      await page.getByTestId("cierre-ver").click();
      await expect(page.getByTestId("cierre")).toBeVisible();
      await page.waitForTimeout(1800);
      const dentro = () =>
        page.evaluate(() => {
          const m = document.querySelector("[data-testid=monitor-map]")!.getBoundingClientRect();
          return [...document.querySelectorAll("[data-testid=cierre], [data-testid=guia]")].every((e) => {
            const r = e.getBoundingClientRect();
            return r.top >= m.top - 2 && r.bottom <= m.bottom + 2 && r.left >= m.left - 2 && r.right <= m.right + 2;
          });
        });
      expect(await dentro()).toBe(true);
      const solape = await page.evaluate(() => {
        const d = document.querySelector("[data-testid=disclaimer]")!.getBoundingClientRect();
        return [...document.querySelectorAll(".mon-tl__ctl, .mon-tl__jumps")].some((e) => {
          const r = e.getBoundingClientRect();
          return r.height > 0 && r.bottom > d.top + 2 && r.top < d.bottom - 2;
        });
      });
      expect(solape, "controles plegados sin pisar el aviso").toBe(false);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
      await page.screenshot({ path: join(SHOTS, `cierre-${w}.png`) });
      await page.getByTestId("guia-iniciar").click();
      await page.waitForTimeout(2200);
      expect(await dentro()).toBe(true);
      await page.screenshot({ path: join(SHOTS, `guia-${w}.png`) });
    });
  }
});

/** Ctrl + rueda sobre las pistas: cambia la ventana y consume el evento, así el navegador no hace su propio zoom. */
async function ctrlRueda(page: Page) {
  const r = (await page.getByTestId("tl-rows").boundingBox())!;
  const antes = await rango(page);
  const escala = await page.evaluate(() => {
    const w = window as unknown as { __consumido?: boolean };
    delete w.__consumido;
    window.addEventListener("wheel", (e) => { w.__consumido = e.defaultPrevented; }, { once: true, passive: true });
    return [window.devicePixelRatio, window.visualViewport!.scale];
  });
  await page.mouse.move(r.x + r.width * 0.42, r.y + r.height / 2);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -120);
  await page.keyboard.up("Control");
  await expect.poll(() => rango(page)).toBeLessThan(antes);
  expect(await page.evaluate(() => (window as unknown as { __consumido?: boolean }).__consumido)).toBe(true);
  expect(await page.evaluate(() => [window.devicePixelRatio, window.visualViewport!.scale])).toEqual(escala);
}

test.describe("OP13 delta · zoom tras plegar", () => {
  test("plegar y desplegar conserva Ctrl + rueda", async ({ page }) => {
    const { errors } = await open(page);
    await ctrlRueda(page);
    for (let i = 0; i < 2; i++) {
      await page.getByTestId("tl-plegar").click();
      await expect(page.getByTestId("tl-rows")).toHaveCount(0);
      await page.getByTestId("tl-plegar").click();
      await ctrlRueda(page);
    }
    await page.screenshot({ path: join(SHOTS, "zoom-tras-plegar.png") });
    expect(errors).toEqual([]);
  });

  test("después del cierre, que pliega el panel, el zoom sigue funcionando", async ({ page }) => {
    await open(page);
    await page.getByTestId("cierre-ver").click();
    await page.getByTestId("cierre-cerrar").click();
    await ctrlRueda(page);
  });

  test("si el panel llega plegado desde el navegador, funciona al desplegarlo", async ({ page }) => {
    await open(page);
    await page.getByTestId("tl-plegar").click();
    await page.reload();
    await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
    await expect(page.getByTestId("tl-rows")).toHaveCount(0);
    await page.getByTestId("tl-plegar").click();
    await ctrlRueda(page);
  });

  test("con la estación, la nota de la capa experimental no promete un semáforo pintado", async ({ page }) => {
    await open(page);
    await page.getByTestId("buscar").fill("V3-r3c8");
    await page.getByTestId("buscar-ir").click();
    await expect(page.getByTestId("exp-nota")).toContainText("no se tiñe ninguna matriz");
    await page.getByTestId("sem-fuente").selectOption("era5");
    await expect(page.getByTestId("exp-nota")).toContainText("El semáforo pinta ahora");
    await expect(page.getByTestId("convencion-color")).toContainText("tres cosas distintas");
  });

  test("a 1366 la rosa no tapa la matriz durante el recorrido", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await open(page);
    await page.getByTestId("guia-iniciar").click();
    await page.waitForTimeout(2400);
    const map = page.getByTestId("monitor-map");
    const m = (await map.boundingBox())!;
    const [lon, , ppd] = (await map.getAttribute("data-vista"))!.split(",").map(Number) as [number, number, number];
    const caja = (await map.getAttribute("data-caja"))!.split(",").map(Number);
    const x = (l: number) => m.x + m.width / 2 + (l - lon) * ppd;
    const rosa = (await page.getByTestId("rosa").boundingBox())!;
    const guia = (await page.getByTestId("guia").boundingBox())!;
    expect(x(caja[2]!), "borde este de la matriz").toBeLessThan(rosa.x + 2);
    expect(x(caja[0]!), "borde oeste de la matriz").toBeGreaterThan(guia.x + guia.width - 2);
    await page.screenshot({ path: join(SHOTS, "guia-1366-sin-solape.png") });
  });
});

