import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOTS = join(process.cwd(), "evidence", "monitor", "capturas-op14");
mkdirSync(SHOTS, { recursive: true });
const T = (iso: string) => Date.parse(iso);

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/monitor/");
  await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
  await page.waitForTimeout(900);
  return errors;
}
const clock = async (p: Page) => Number(await p.getByTestId("clock").getAttribute("data-t"));
const ppd = async (p: Page) => Number((await p.getByTestId("monitor-map").getAttribute("data-vista"))!.split(",")[2]);
const PAUSAS: [string, string][] = [
  ["calor", "2024-02-02T14:30Z"],
  ["inicio", "2024-02-02T15:06Z"],
  ["goes", "2024-02-02T15:10:21.000Z"],
  ["respuesta", "2024-02-02T15:31Z"],
  ["pasada", "2024-02-02T18:38Z"],
  ["viento", "2024-02-02T19:30Z"],
  ["critico", "2024-02-03T05:56Z"],
];

/** Salta a unos minutos antes de la pausa y deja que la reproducción llegue sola. */
async function hasta(page: Page, id: string) {
  const [, iso] = PAUSAS.find((p) => p[0] === id)!;
  await page.getByTestId("guia-iniciar").click();
  const antes = new Date(T(iso) - 2 * 60_000 - 3 * 3_600_000); // hora de Chile
  // Adelantar no detiene la reproducción que acaba de iniciar el recorrido.
  await page.getByTestId("ir-a").fill(antes.toISOString().slice(0, 16));
  await expect(page.getByTestId("pausa")).toHaveAttribute("data-pausa", id, { timeout: 60_000 });
}

for (const [w, h] of [[1920, 1080], [1366, 768]] as const) {
  test(`recorrido con pausas, de principio a fin, a ${w}×${h}`, async ({ page }) => {
    test.setTimeout(420_000);
    await page.setViewportSize({ width: w, height: h });
    const errors = await open(page);
    await page.getByTestId("guia-iniciar").click();
    await page.waitForTimeout(2000);
    const general = await ppd(page);
    await page.getByTestId("x4").click();
    for (const [i, [id, iso]] of PAUSAS.entries()) {
      const pausa = page.getByTestId("pausa");
      await expect(pausa).toHaveAttribute("data-pausa", id, { timeout: 120_000 });
      await expect(pausa).toContainText(`Pausa ${i + 1} de ${PAUSAS.length}`);
      expect(await clock(page), id).toBe(T(iso));
      await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
      await page.waitForTimeout(1700);
      expect(await clock(page), "el reloj sigue detenido").toBe(T(iso));
      if (id === "calor" || id === "goes" || id === "inicio") expect(await ppd(page), `${id} acerca`).toBeGreaterThan(general * 1.15);
      if (id === "pasada" || id === "critico") expect(await ppd(page), `${id} vista amplia`).toBeLessThan(general * 1.1);
      const caja = await page.evaluate(() => {
        const m = document.querySelector("[data-testid=monitor-map]")!.getBoundingClientRect();
        const r = document.querySelector("[data-testid=pausa]")!.getBoundingClientRect();
        const b = document.querySelector("[data-testid=continuar]")!.getBoundingClientRect();
        const en = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { dentro: r.top >= m.top - 2 && r.bottom <= m.bottom + 2, boton: !!en?.closest("[data-testid=continuar]") };
      });
      expect(caja, id).toEqual({ dentro: true, boton: true });
      await page.screenshot({ path: join(SHOTS, `pausa-${i + 1}-${id}-${w}.png`) });
      await page.getByTestId("continuar").click();
      await expect(pausa).toHaveCount(0);
    }
    await expect(page.getByTestId("cierre")).toBeVisible({ timeout: 120_000 });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: join(SHOTS, `cierre-ocurrido-${w}.png`) });
    for (const z of ["urbano", "forestal"]) {
      const antes = await page.getByTestId("monitor-map").getAttribute("data-vista");
      await page.getByTestId(`zona-${z}`).click();
      await expect.poll(() => page.getByTestId("monitor-map").getAttribute("data-vista")).not.toBe(antes);
      await page.waitForTimeout(1700);
      await page.screenshot({ path: join(SHOTS, `cierre-zona-${z}-${w}.png`) });
    }
    await page.getByTestId("zona-perimetro").click();
    await page.getByTestId("tab-aporte").click();
    await expect(page.getByTestId("indicadores-reales")).toContainText("301 de 460");
    await expect(page.getByTestId("anticipacion")).toContainText("26 minutos antes");
    await expect(page.getByTestId("indicadores-reales")).toContainText("No calculable");
    await expect(page.getByTestId("contrafactual")).toContainText("no validado causalmente");
    await expect(page.getByTestId("cuatro")).toContainText("sin pesos ni métricas acreditadas");
    await page.screenshot({ path: join(SHOTS, `cierre-aporte-${w}.png`) });
    expect(errors).toEqual([]);
  });
}

test("el grupo simultáneo se recorre con flechas, muestra 1/n y conserva cada hora", async ({ page }) => {
  const errors = await open(page);
  await hasta(page, "inicio");
  const ind = page.getByTestId("pausa-indice");
  const ev = page.getByTestId("pausa-evento");
  await expect(ind).toHaveText("1/8");
  await expect(ev).toContainText("11:56");
  await page.getByTestId("pausa-sig").click();
  await expect(ind).toHaveText("2/8");
  await page.getByTestId("pausa-ant").click();
  await page.getByTestId("pausa-ant").click();
  await expect(ind).toHaveText("8/8");
  await expect(ev).toContainText("12:06");
  await page.keyboard.press("ArrowRight");
  await expect(ind).toHaveText("1/8");
  expect(await clock(page), "recorrer el grupo no mueve el reloj").toBe(T("2024-02-02T15:06Z"));
  expect(errors).toEqual([]);
});

test("la ficha de la pausa es simple y la información técnica se despliega", async ({ page }) => {
  await open(page);
  await hasta(page, "goes");
  const p = page.getByTestId("pausa");
  await expect(page.getByTestId("goes-recalculada")).toContainText("144 archivos originales");
  expect(await p.innerText()).not.toMatch(/SHA-256|\.csv|d-goes|EXT r/);
  await page.getByTestId("pausa-tecnica").click();
  const filas = page.getByTestId("pausa-filas");
  for (const t of ["SHA-256", "Coordenadas", "Topografía", "Método de adquisición", "Limitaciones", "d-goes"]) await expect(filas).toContainText(t);
  await page.screenshot({ path: join(SHOTS, "pausa-goes-tecnica.png") });
});

test("una pausa no se repite; reiniciar el recorrido sí la muestra de nuevo", async ({ page }) => {
  await open(page);
  await hasta(page, "calor");
  await page.getByTestId("continuar").click();
  await page.getByTestId("ir-a").fill("2024-02-02T11:25");
  await page.getByTestId("play").click();
  await expect.poll(() => clock(page), { timeout: 20_000 }).toBeGreaterThan(T("2024-02-02T14:40Z"));
  await expect(page.getByTestId("pausa")).toHaveCount(0);
  await hasta(page, "calor");
});

test("las pausas automáticas siguen solas y tocar la tarjeta las detiene", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  await page.getByTestId("guia-iniciar").click();
  await page.getByTestId("avance").selectOption("auto8");
  await page.getByTestId("x4").click();
  const p = page.getByTestId("pausa");
  await expect(p).toHaveAttribute("data-pausa", "calor", { timeout: 40_000 });
  await expect(page.getByTestId("cuenta")).toContainText("sigue sola en");
  await expect(p).toHaveCount(0, { timeout: 12_000 });
  await expect(p).toHaveAttribute("data-pausa", "inicio", { timeout: 40_000 });
  await page.getByTestId("pausa-sig").click();
  await expect(page.getByTestId("cuenta")).toContainText("detenido");
  await page.waitForTimeout(9500);
  await expect(p).toHaveAttribute("data-pausa", "inicio");
});

test("exploración libre: reloj quieto, sin pausas, y se puede volver", async ({ page }) => {
  await open(page);
  await hasta(page, "calor");
  await page.getByTestId("guia-salir").click();
  await expect(page.getByTestId("guia")).toHaveCount(0);
  await expect(page.getByTestId("pausa")).toHaveCount(0);
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("ir-a").fill("2024-02-02T11:50");
  await page.getByTestId("play").click();
  await expect.poll(() => clock(page), { timeout: 30_000 }).toBeGreaterThan(T("2024-02-02T15:12Z"));
  await expect(page.getByTestId("pausa")).toHaveCount(0);
  await page.getByTestId("guia-volver").click();
  await expect(page.getByTestId("guia")).toBeVisible();
});

test("leyenda de marcas y consulta de un píxel GOES", async ({ page }) => {
  const errors = await open(page);
  await page.getByTestId("marcas-btn").click();
  for (const m of ["celdas", "firms", "goes", "estacion", "eventos", "perimetro"]) await expect(page.getByTestId(`marca-${m}`)).toBeVisible();
  await page.getByTestId("marca-goes").locator("summary").click();
  await expect(page.getByTestId("marca-goes")).toContainText("no tienen ficha individual");
  await page.screenshot({ path: join(SHOTS, "leyenda.png") });
  await page.getByTestId("marcas-btn").click();
  // Primer píxel: 12:10 hora de Chile. El clic se calcula con la vista publicada por el mapa.
  await page.getByTestId("ir-a").fill("2024-02-02T12:12");
  const map = page.getByTestId("monitor-map");
  const [lon, lat, escala] = (await map.getAttribute("data-vista"))!.split(",").map(Number) as [number, number, number];
  const r = (await map.boundingBox())!;
  const mercY = (g: number) => Math.log(Math.tan(Math.PI / 4 + (g * Math.PI) / 360)) * (180 / Math.PI);
  const x = r.x + r.width / 2 + (-71.5207 - lon) * escala;
  const y = r.y + r.height / 2 - (mercY(-33.1968) - mercY(lat)) * escala;
  await page.mouse.click(x, y);
  const f = page.getByTestId("ficha");
  await expect(f).toContainText("Detección térmica GOES-16");
  await page.screenshot({ path: join(SHOTS, "ficha-goes.png") });
  expect(errors).toEqual([]);
});

test("GOES se puede ocultar: el recorrido tiene seis pausas y no muestra datos de ese satélite", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await open(page);
  await page.getByRole("button", { name: "? Ayuda" }).click();
  await expect(page.getByTestId("ayuda-licencia")).toContainText("acceso restringido a usuarios aprobados");
  await expect(page.getByTestId("ayuda-licencia")).toContainText("NOAA sin copyright");
  await expect(page.getByRole("dialog", { name: "Ayuda" })).toContainText("sumada por pasada (3 feb 15:19 Chile)");
  await page.keyboard.press("Escape");
  await page.getByTestId("guia-iniciar").click();
  await page.getByTestId("guia-goes").uncheck();
  await page.getByTestId("x4").click();
  const p = page.getByTestId("pausa");
  const vistas: string[] = [];
  for (let i = 1; i <= 6; i++) {
    await expect(p).toContainText(`Pausa ${i} de 6`, { timeout: 90_000 });
    vistas.push((await p.getAttribute("data-pausa"))!);
    await expect(page.getByTestId("monitor-map")).toHaveAttribute("data-ready", "1");
    expect(await p.innerText(), vistas[i - 1]).not.toMatch(/GOES-16 (marca|entrega)|42 píxeles|primer píxel/);
    await expect(page.getByTestId("layer-goes")).not.toBeChecked();
    if (vistas[i - 1] === "pasada") {
      await expect(page.getByTestId("grupo-nota")).toContainText("hasta 51 minutos: no necesariamente simultáneos");
      await page.screenshot({ path: join(SHOTS, "sin-goes-pasada.png") });
    }
    if (vistas[i - 1] === "critico") {
      await expect(page.getByTestId("dos-maximos")).toContainText("02:56");
      await expect(page.getByTestId("dos-maximos")).toContainText("15:19");
      await expect(page.getByTestId("dos-maximos")).toContainText("Más potencia radiativa sumada por pasada");
      await expect(page.getByTestId("posterior")).toHaveText("Posterior a este instante (12 h 23 min después): ");
      await page.screenshot({ path: join(SHOTS, "dos-maximos.png") });
    }
    await page.getByTestId("continuar").click();
  }
  expect(vistas).toEqual(["calor", "inicio", "respuesta", "pasada", "viento", "critico"]);
  await expect(page.getByTestId("cierre")).toBeVisible({ timeout: 90_000 });
  await page.getByTestId("tab-aporte").click();
  await expect(page.getByTestId("aporte")).not.toContainText("píxel satelital");
  await expect(page.getByTestId("aporte-maximos")).toContainText("Son métricas distintas");
  expect(errors).toEqual([]);
});

for (const interruptor of ["guia-goes", "layer-goes"]) {
  test(`ocultar GOES con su pausa abierta (${interruptor}) la cierra y el recorrido sigue`, async ({ page }) => {
    const errors = await open(page);
    await hasta(page, "goes");
    const antes = await clock(page);
    await page.getByTestId(interruptor).uncheck();
    await expect(page.getByTestId("pausa")).toHaveCount(0);
    await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => clock(page)).toBeGreaterThan(antes);
    expect(errors).toEqual([]);
  });
}

test("demostración cronometrada: pausas y reproducción dentro de cinco minutos", async ({ page }) => {
  test.setTimeout(420_000);
  const errors = await open(page);
  await page.getByTestId("guia-iniciar").click();
  await page.getByTestId("avance").selectOption("cinco");
  const t0 = Date.now();
  await expect(page.getByTestId("cierre")).toBeVisible({ timeout: 330_000 });
  const s = (Date.now() - t0) / 1000;
  // 270 s hasta el cierre; quedan 30 s para explicarlo.
  expect(s).toBeGreaterThan(262);
  expect(s).toBeLessThan(282);
  expect(errors).toEqual([]);
});
