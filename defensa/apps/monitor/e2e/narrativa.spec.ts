import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOTS = join(process.cwd(), "evidence", "monitor", "capturas-op14", "narrativa");
mkdirSync(SHOTS, { recursive: true });
const Q15 = 15 * 60_000;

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
  await page.waitForTimeout(1000);
  return { errors, external };
}
const clockT = async (page: Page) => Number(await page.getByTestId("clock").getAttribute("data-t"));
const T = (iso: string) => Date.parse(iso);

async function paintedPixels(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = document.querySelectorAll<HTMLCanvasElement>("[data-testid=monitor-map] canvas")[2]!;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 40) n++;
    return n;
  });
}

test.describe("Reproductor narrativo v2 (Operación 07 · Bloque 01)", () => {
  test("A · marcadores, vista previa al pasar el cursor y navegación entre acontecimientos", async ({ page }) => {
    const { errors, external } = await open(page);
    // Marcadores de los acontecimientos con hora (los pendientes no tienen hora ni marcador).
    await expect(page.getByTestId("mk-m-temp-30")).toBeVisible();
    await expect(page.getByTestId("mk-d-goes")).toBeVisible();
    expect(await page.locator("[data-testid^=mk-r-]").count()).toBe(0);

    // Vista previa al pasar el cursor por la línea: hora histórica en la rejilla de 15 min, sector, DMC, 30-30-30 y FIRMS.
    const track = page.getByTestId("tl-rows");
    const box = (await track.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
    const pv = page.getByTestId("preview");
    await expect(pv).toBeVisible();
    const t = Number(await pv.getAttribute("data-t"));
    expect(t % Q15).toBe(0);
    await expect(pv).toContainText("30-30-30 estación");
        await expect(pv).toContainText("Chile");
    // Mover el cursor no cambia la hora del reproductor: solo previsualiza.
    const before = await clockT(page);
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    expect(await clockT(page)).toBe(before);
    await page.mouse.move(box.x + box.width * 0.62, box.y + box.height / 2);
    await page.screenshot({ path: join(SHOTS, "11-linea-vista-previa.png") });
    await page.mouse.move(10, 10);
    await expect(pv).toHaveCount(0);

    // Clic en un marcador: salta a su hora exacta y abre su ficha en la cronología.
    await page.getByTestId("mk-m-temp-30").click();
    expect(await clockT(page)).toBe(T("2024-02-02T14:30Z"));
    await expect(page.getByTestId("ficha")).toContainText("primera vez en la ventana con T ≥ 30 °C");
    await expect(page.getByTestId("ficha")).toContainText("Fuente");
    await expect(page.getByTestId("ficha")).toContainText("meteo_dmc_15min.csv");

    // Siguiente / anterior (botones y teclado) recorren los acontecimientos en orden.
    await page.getByTestId("ev-next").click();
    expect(await clockT(page)).toBe(T("2024-02-02T14:56Z"));
    await page.getByTestId("ev-next").click();
    expect(await clockT(page)).toBe(T("2024-02-02T15:00Z"));
    await page.getByTestId("ev-prev").click();
    expect(await clockT(page)).toBe(T("2024-02-02T14:56Z"));
    await page.getByTestId("monitor").click({ position: { x: 700, y: 400 } });
    await page.keyboard.press(".");
    expect(await clockT(page)).toBe(T("2024-02-02T15:00Z"));
    await page.keyboard.press(",");
    expect(await clockT(page)).toBe(T("2024-02-02T14:56Z"));
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("A · compatible con teclado: la línea muestra su vista previa al enfocarse y se opera con flechas", async ({ page }) => {
    await open(page);
    const scrub = page.getByTestId("scrub");
    await scrub.focus();
    await expect(page.getByTestId("preview")).toBeVisible();
    const a = await clockT(page);
    await page.keyboard.press("ArrowRight");
    const b = await clockT(page);
    expect(b).toBeGreaterThan(a);
    expect(b - a).toBeLessThanOrEqual(2 * Q15);
    expect((b - a) % Q15).toBe(0); // un paso exacto de 15 min desde el instante inicial
    await expect(page.getByTestId("preview")).toHaveAttribute("data-t", String(b));
    // Los marcadores se alcanzan con Tab y se activan con Enter.
    await page.getByTestId("mk-d-goes").focus();
    await expect(page.getByTestId("preview")).toHaveAttribute("data-t", String(T("2024-02-02T15:10Z")));
    await page.keyboard.press("Enter");
    expect(await clockT(page)).toBe(T("2024-02-02T15:10Z"));
  });

  test("A · cronología: lo reportado, lo verificado y lo pendiente del investigador se distinguen", async ({ page }) => {
    await open(page);
    const chron = page.getByTestId("chronology");
    await expect(page.getByTestId("ev-i-t0")).toContainText("REPORTADO");
    await expect(page.getByTestId("ev-d-goes")).toContainText("VERIFICADO EN DATASET");
    await expect(page.getByTestId("ev-m-303030")).toContainText("LECTURA DE LOS DATOS (SIN CONFIRMAR)");
    await expect(page.getByTestId("ev-d-firms-paso1")).toContainText("CONFIRMADO · DATASET V2.5");
    await expect(page.getByTestId("ev-a-conaf")).toContainText("CONFIRMADO · DATASET V2.5");
    await expect(page.getByTestId("ev-r-hito")).toContainText("PENDIENTE DEL INVESTIGADOR");
    await expect(page.getByTestId("ev-r-control")).toContainText("PENDIENTE DEL INVESTIGADOR");
    await page.getByTestId("ev-r-hito").getByRole("button").click();
    await expect(page.getByTestId("ficha")).toContainText("no se presenta como hecho");
    await expect(page.getByTestId("ficha")).toContainText("sin fuente acreditada");
    await expect(chron).toContainText("borrador");
    await expect(chron).toContainText("hitos de prensa son fuente secundaria");
    await page.getByTestId("ev-m-303030").getByRole("button").click();
    await expect(page.getByTestId("ficha")).toContainText("se cumplen los tres criterios a la vez");
    await expect(page.getByTestId("ev-m-303030")).toContainText("nunca coinciden");
    await expect(page.getByTestId("ficha")).toContainText("Lectura de los datos hecha por el monitor: sin confirmar");
  });

  test("B/C · anotación sobre el mapa al alcanzar el acontecimiento: borrador, sin presentarla como hecho", async ({ page }) => {
    await open(page);
    await page.getByTestId("ev-d-firms-paso1").getByRole("button").click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowRight"); // +1 h: la anotación ya entró del todo
    await page.waitForTimeout(700);
    const px = await paintedPixels(page);
    expect(px).toBeGreaterThan(5000);
    await page.screenshot({ path: join(SHOTS, "12-anotacion-primera-deteccion.png") });
    // Con la capa apagada no se dibuja nada de narrativa.
    await page.getByTestId("layer-anotaciones").uncheck();
    await page.waitForTimeout(400);
    const px2 = await paintedPixels(page);
    expect(px2).toBeLessThan(px);
    await expect(page.getByTestId("chronology")).toContainText("Solo se presentan como confirmadas las del dataset V2.5");
  });

  test("B · capas separadas: activas ≠ acumuladas, perímetro y daños retrospectivos apagados, respuesta sin datos", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("layer-respuesta")).toBeDisabled();
    await expect(page.getByTestId("layer-perimetro")).not.toBeChecked();
    await expect(page.getByTestId("layer-afectacion")).not.toBeChecked();
    for (const k of ["focos", "historicas", "matriz", "extension", "flechas", "estacion", "anotaciones"]) await expect(page.getByTestId(`layer-${k}`)).toBeChecked();
    // Las detecciones activas suben y bajan; las acumuladas solo suben.
    const nums = async () => {
      const txt = (await page.locator(".mon-map-hud").innerText()).replace(/\s+/g, " ");
      const m = /(\d+) activas.*?· (\d+) acumuladas/.exec(txt)!;
      return { act: Number(m[1]), acc: Number(m[2]) };
    };
    await page.getByTestId("jump-pico").click();
    const pico = await nums();
    expect(pico.act).toBeGreaterThan(0);
    await page.getByTestId("jump-fin").click();
    const fin = await nums();
    expect(fin.acc).toBeGreaterThanOrEqual(pico.acc);
    expect(fin.act).toBeLessThan(pico.act);
    // Perímetro final y daños: capas retrospectivas, se cargan al encenderlas y pintan el mapa.
    const base = await paintedPixels(page);
    await page.getByTestId("layer-perimetro").check();
    await page.getByTestId("layer-afectacion").check();
    await page.waitForTimeout(1800);
    expect(await paintedPixels(page)).toBeGreaterThan(base);
    await page.getByTestId("focus-matriz").click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SHOTS, "16-capas-perimetro-y-danos.png") });
  });

  test("D · ficha de celda: identificador, hora, meteorología, procedencia, detecciones, superficie, uso del suelo y límites", async ({ page }) => {
    await open(page);
    await page.getByTestId("jump-pico").click();
    await page.getByTestId("cellselect").selectOption("VP-017");
    const cell = page.getByTestId("cell");
    await expect(page.getByTestId("cell-id")).toContainText("VP-017");
    await expect(page.getByTestId("cell-time")).toContainText("UTC");
    await expect(page.getByTestId("cell-meteo")).toContainText("DMC 330007");
    await expect(page.getByTestId("cell-meteo")).toContainText("ERA5-Land");
    await expect(page.getByTestId("cell-meteo")).toContainText("OBSERVADO");
    await expect(page.getByTestId("cell-meteo")).toContainText("REPROCESADO");
    await expect(page.getByTestId("cell-crit")).toContainText("T ≥ 30 °C");
    await expect(page.getByTestId("cell-det")).toContainText("Detecciones hasta ahora");
    await expect(page.getByTestId("cell-sup")).toContainText("EMSR715 DEL v2");
    await expect(page.getByTestId("cell-sup")).toContainText("EMSN188");
    await expect(page.getByTestId("cell-uso")).toContainText("WorldCover 2021");
    await expect(page.getByTestId("cell-lim")).toContainText("posteriores al evento");
    await expect(page.getByTestId("cell-lim")).toContainText("ERA5-Land no trae viento");
    // Explicaciones contextuales a demanda (no saturan la pantalla por defecto).
    await expect(cell.locator("[role=note]")).toHaveCount(0);
    await page.getByTestId("tip-sup").click();
    await expect(cell.locator("[role=note]")).toHaveCount(1);
    await expect(cell.locator("[role=note]")).toContainText("no dice cuándo se quemó");
    await page.getByTestId("tip-sup").click();
    await expect(cell.locator("[role=note]")).toHaveCount(0);
    await page.getByTestId("tip-meteo").click();
    await page.getByTestId("cell-detail").scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(SHOTS, "13-ficha-celda.png") });
    // Una celda de la extensión dice que no es matriz académica.
    await page.getByTestId("cellselect").selectOption("EXT r-1 c1");
    await expect(cell).toContainText("EXTENSIÓN DESCRIPTIVA");
    await expect(page.getByTestId("cell-sup")).toContainText("767,5");
  });

  test("V2.1 · CONAF Las Tablas: capa retrospectiva sin hora, fuera de la línea temporal", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("layer-conaf")).not.toBeChecked();
    expect(await page.locator("[data-testid^=mk-]").filter({ hasText: /CONAF/ }).count()).toBe(0);
    await expect(page.getByTestId("ev-a-conaf")).toContainText("sin hora");
    await page.getByTestId("ev-a-conaf").getByRole("button").click();
    await expect(page.getByTestId("ficha")).toContainText("hora desconocida");
    await expect(page.getByTestId("ficha")).toContainText("No pertenece a ningún instante de la línea temporal");
    await expect(page.getByTestId("ficha")).toContainText("EXT r-2 c1");
    const clock = await clockT(page);
    await page.getByTestId("layer-conaf").check();
    await page.getByTestId("focus-sur").click();
    await page.waitForTimeout(700);
    expect(await clockT(page)).toBe(clock);
    await page.screenshot({ path: join(SHOTS, "19-conaf-sin-hora.png") });
  });

  test("V2.1 · primer paso S-NPP: N detecciones simultáneas con conteo por celda y empates declarados", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("ev-d-firms-paso1")).toContainText("73 detecciones simultáneas (62 en el encuadre)");
    await expect(page.getByTestId("ev-d-firms-paso1")).toContainText("18:38");
    await page.getByTestId("ev-d-firms-paso1").getByRole("button").click();
    const d = page.getByTestId("ficha");
    await expect(d).toContainText("73 detecciones regionales con la misma marca de tiempo");
    await expect(d).toContainText("56 dentro del perímetro final");
    await expect(d).toContainText("VP-017: 13 / 13 / 9");
    await expect(d).toContainText("EXT r-2 c1: 30 / 19 / 26");
    await expect(d).toContainText("VP-017 (13), VP-007 (2), VP-048 (1)");
    await expect(d).toContainText("No hay una «primera» detección ni una «primera» celda");
    expect(await page.getByText(/Primera detección FIRMS dentro de la matriz/).count()).toBe(0);
    await page.screenshot({ path: join(SHOTS, "20-primer-paso-snpp.png") });
  });

  test("V2.1 · serie FIRMS rotulada (519 regionales / 460 en el encuadre / perímetro) y prensa secundaria", async ({ page }) => {
    await open(page);
    await expect(page.locator(".mon-map-hud")).toContainText("460 de 519 regionales");
    await expect(page.getByTestId("legend-tl")).toContainText("filtradas al encuadre: 460 de 519 regionales");
    await expect(page.getByTestId("legend-tl")).toContainText("dentro del perímetro final: 271, serie V2.5");
    for (const id of ["crono-00", "crono-02", "crono-04", "crono-08", "crono-10"]) {
      await expect(page.getByTestId(`ev-${id}`)).toContainText("REPORTADO POR PRENSA (FUENTE SECUNDARIA)");
      await expect(page.getByTestId(`ev-${id}`)).toContainText("Reportado por prensa (fuente secundaria)");
    }
    await page.getByTestId("ev-crono-08").getByRole("button").click();
    await expect(page.getByTestId("ficha")).toContainText("sin confirmar");
    expect(await page.getByTestId("ev-crono-05").count()).toBe(0);
  });

  test("V2.1 · «celda 21»: estación meteorológica (no es foco), sin resaltar como celda afectada", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("ev-m-temp-30")).toContainText("Estación meteorológica (no es foco)");
    await page.getByTestId("mk-m-temp-30").click();
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(SHOTS, "21-estacion-no-es-foco.png") });
    await page.getByTestId("cellselect").selectOption("VP-021");
    await expect(page.getByTestId("cell-detail")).toContainText("Contiene la estación meteorológica DMC Rodelillo (no es un foco)");
    await expect(page.getByTestId("cell-detail")).toContainText("No es una celda afectada por el fuego");
  });

  test("V3 · semáforo por celda: una fuente, cinco estados, persistencia, historial, cobertura y origen sin 3 de 3", async ({ page }) => {
    const { errors } = await open(page);
    await expect(page.getByTestId("layer-semaforo")).toBeChecked();
    const leyenda = page.getByTestId("sem-leyenda");
    for (const t of ["gris: insuficiente", "verde: 0 de 3", "amarillo: 1 de 3", "naranja: 2 de 3", "rojo: 3 de 3"]) await expect(leyenda).toContainText(t);
    await expect(page.getByTestId("semaforo-panel")).toContainText("no probabilidad de incendio");
    await expect(page.getByTestId("semaforo-panel")).toContainText("Verde no significa «seguro»");
    // 12:00 de Chile del 2-feb: estación con T ≥ 30 y HR = 30 %.
    await page.getByTestId("ev-m-hr-30").getByRole("button").click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("origen-estado")).toContainText("NARANJA · 2 de 3");
    await page.getByTestId("ver-origen").click();
    await expect(page.getByTestId("sem-origen")).toContainText("origen documentado");
    await expect(page.getByTestId("sem-actual")).toContainText("NARANJA");
    await expect(page.getByTestId("cell-crit")).toContainText("HR ≤ 30 %: cumple");
    await expect(page.getByTestId("cell-sem")).toContainText("promedio de 10 min");
    await expect(page.getByTestId("sem-persist")).toContainText("h");
    await expect(page.getByTestId("sem-consec")).toContainText("3 de 3: 0 h");
    await expect(page.getByTestId("sem-cobertura")).toContainText("1152 de 1152");
    await expect(page.getByTestId("sem-max")).toContainText("2 de 3 · nunca 3 de 3");
    await expect(page.getByTestId("sem-historial")).toBeVisible();
    await expect(page.getByTestId("sem-era5land")).toContainText("GRIS");
    await page.getByTestId("cell-sem").scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(SHOTS, "semaforo-origen-dmc.png") });
    // Otra fuente, sin mezclar: el origen queda fuera de la cobertura ERA5 y no se extiende ningún valor.
    await page.getByTestId("sem-fuente").selectOption("era5");
    await expect(page.getByTestId("sem-sin-cobertura")).toBeVisible();
    await expect(page.getByTestId("sem-actual")).toContainText("GRIS");
    await expect(page.getByTestId("sem-max")).toContainText("no evaluable");
    await page.getByTestId("cellselect").selectOption("VP-017");
    await expect(page.getByTestId("cell-sem")).toContainText("valor horario instantáneo");
    await expect(page.getByTestId("sem-rafaga")).toContainText("no cambia el semáforo");
    await page.screenshot({ path: join(SHOTS, "semaforo-era5.png") });
    await page.getByTestId("sem-fuente").selectOption("era5land");
    await expect(page.getByTestId("sem-actual")).toContainText("GRIS");
    await expect(page.getByTestId("sem-cobertura")).toContainText("0 de 288");
    await page.screenshot({ path: join(SHOTS, "semaforo-era5land-gris.png") });
    // El reloj cambia el estado.
    await page.getByTestId("ver-origen").click();
    await page.getByTestId("sem-fuente").selectOption("dmc");
    await page.getByTestId("jump-previo").click();
    await expect(page.getByTestId("sem-actual")).toContainText("VERDE");
    expect(errors).toEqual([]);
  });

  test("V3 · matriz experimental: aparte de la académica, con trama, nota y semáforo propio", async ({ page }) => {
    const { errors, external } = await open(page);
    await expect(page.getByTestId("layer-experimental")).not.toBeChecked();
    await page.getByTestId("ev-m-hr-30").getByRole("button").click();
    await page.keyboard.press("Escape");
    await page.getByTestId("layer-experimental").check();
    await expect(page.getByTestId("exp-nota")).toContainText("No reemplaza la matriz académica");
    await expect(page.getByTestId("layer-matriz")).toBeChecked();
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(SHOTS, "matriz-experimental-semaforo-dmc.png") });
    await page.getByTestId("sem-fuente").selectOption("era5");
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(SHOTS, "matriz-experimental-era5-cobertura.png") });
    await page.getByTestId("layer-semaforo").uncheck();
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(SHOTS, "matriz-experimental-elevacion.png") });
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("V3 · evolución: GOES desde su primera detección, perímetro solo después del 5 de febrero", async ({ page }) => {
    await open(page);
    const map = page.getByTestId("monitor-map");
    await expect(map).toHaveAttribute("data-goes", "0");
    await page.getByTestId("mk-d-goes").click();
    await page.keyboard.press("ArrowRight");
    expect(Number(await map.getAttribute("data-goes"))).toBeGreaterThan(0);
    await page.getByTestId("layer-envolventes").check();
    await page.getByTestId("jump-pico").click();
    await page.getByTestId("focus-sur").click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(SHOTS, "evolucion-envolventes-goes.png") });
    await page.getByTestId("layer-perimetro").check();
    await page.waitForTimeout(900);
    await expect(map).toHaveAttribute("data-posterior", "0");
    const antes = await paintedPixels(page);
    await page.screenshot({ path: join(SHOTS, "perimetro-no-disponible.png") });
    await page.getByTestId("jump-fin").click();
    await page.waitForTimeout(900);
    await expect(map).toHaveAttribute("data-posterior", "1");
    expect(antes).toBeGreaterThan(0);
    await page.screenshot({ path: join(SHOTS, "perimetro-disponible.png") });
  });

  test("V3 · panel de impacto: independiente del reproductor, certeza visible, sin cero ni nombres, dos satelitales", async ({ page }) => {
    const { errors, external } = await open(page);
    const antes = await clockT(page);
    await page.getByTestId("impacto-btn").click();
    const p = page.getByTestId("impacto");
    await expect(p).toBeVisible();
    await expect(p).toContainText("138 personas perdieron la vida");
    for (const c of ["VERIFIED", "REPORTED", "PARTIAL", "NOT VERIFIED"]) await expect(p.getByText(c, { exact: true }).first()).toBeAttached();
    await expect(page.getByTestId("imp-S-ESTABLECIMIENTOS")).toContainText("Sin balance oficial localizado");
    await expect(page.getByTestId("imp-unidades")).toContainText("no se suman");
    await expect(page.getByTestId("imp-V-EMSN188")).toContainText("7.275");
    await expect(page.getByTestId("imp-V-MINVU-CATASTRO")).toContainText("4.609");
    await expect(page.getByTestId("imp-P-FIBE")).toContainText("8.188");
    await expect(p.locator("img")).toHaveCount(2);
    await expect(page.getByTestId("imp-IMG02")).toContainText("el rojo es superficie quemada, no fuego");
    await expect(p).not.toContainText(/desaparecid/i);
    await page.screenshot({ path: join(SHOTS, "impacto-panel.png") });
    for (const i of await p.locator("img").all()) {
      await i.scrollIntoViewIfNeeded();
      await expect.poll(() => i.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(1000);
    }
    await page.screenshot({ path: join(SHOTS, "impacto-imagenes.png") });
    // No se anima con el reloj: las teclas del reproductor no actúan con el panel abierto.
    await page.keyboard.press("ArrowRight");
    expect(await clockT(page)).toBe(antes);
    await page.keyboard.press("Escape");
    await expect(p).toHaveCount(0);
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("V3-02 · las 207 celdas se seleccionan, se consultan y se evalúan donde hay datos", async ({ page }) => {
    const { errors, external } = await open(page);
    const tabla = page.getByTestId("sem-cobertura-mallas");
    await expect(tabla.getByRole("row").nth(2)).toContainText("Experimental V3-01207" + "2071");
    await page.getByTestId("ev-m-hr-30").getByRole("button").click();
    await page.keyboard.press("Escape");
    await page.getByTestId("cellselect").selectOption("V3-r3c8");
    await expect(page.getByTestId("layer-experimental")).toBeChecked();
    const ficha = page.getByTestId("cell-exp");
    await expect(ficha).toContainText("no tiene observación propia");
    await expect(ficha).toContainText("compartida por 207 celdas");
    await expect(page.getByTestId("sem-actual")).toContainText("NARANJA");
    await expect(page.getByTestId("sem-cobertura")).toContainText("1152 de 1152");
    await page.getByTestId("sem-fuente").selectOption("era5");
    await expect(page.getByTestId("sem-sin-cobertura")).toBeVisible();
    await expect(page.getByTestId("exp-serie")).toContainText("no se le asigna ningún valor");
    await expect(tabla.getByRole("row").nth(2)).toContainText("20784");
    // Clic sobre el mapa: elige la celda experimental bajo el cursor.
    await page.getByTestId("cellselect").selectOption("");
    const box = (await page.getByTestId("monitor-map").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.55);
    await expect(page.getByTestId("cell").locator("h2")).toContainText(/V3-r\d+c\d+/);
    await page.getByTestId("cell").scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(SHOTS, "celda-experimental-era5.png") });
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("V3-02 · 288 horas, grupos FIRMS y ausencia de detecciones declarada", async ({ page }) => {
    await open(page);
    await page.getByTestId("jump-inicio").click();
    expect(await clockT(page)).toBe(T("2024-01-26T00:00Z"));
    await expect(page.getByTestId("sin-detecciones")).toHaveCount(0);
    await page.screenshot({ path: join(SHOTS, "previa-26-enero.png") });
    await page.getByTestId("jump-fin").click();
    expect(await clockT(page)).toBe(T("2024-02-06T23:00Z"));
    await expect(page.getByTestId("sin-detecciones")).toContainText("no hay serie de detecciones");
    await page.getByTestId("grupos").locator("> summary").click();
    await expect(page.getByTestId("grupos-lista").locator("li")).toHaveCount(54);
    await page.getByTestId("grupos-lista").locator("button").first().click();
    await expect(page.getByTestId("layer-envolventes")).toBeChecked();
    expect(await clockT(page)).toBeLessThan(T("2024-02-01T00:00Z"));
  });

  test("V3-02 · impacto: balance final y publicado hasta el instante, sin cifras futuras", async ({ page }) => {
    const { errors } = await open(page);
    await page.getByTestId("ev-m-hr-30").getByRole("button").click();
    await page.keyboard.press("Escape");
    await page.getByTestId("impacto-btn").click();
    const p = page.getByTestId("impacto");
    await expect(p).toHaveAttribute("data-modo", "final");
    await expect(p).toContainText("138 personas perdieron la vida");
    await page.getByTestId("imp-modo-publicado").click();
    await expect(page.getByTestId("imp-sin-balance")).toContainText("Sin balance documentado");
    await expect(p.locator("img")).toHaveCount(0);
    await expect(page.getByTestId("imp-publicado")).not.toContainText("138");
    await page.screenshot({ path: join(SHOTS, "impacto-publicado-2-feb.png") });
    await page.keyboard.press("Escape");
    await page.getByTestId("jump-fin").click();
    await page.getByTestId("impacto-btn").click();
    await page.getByTestId("imp-modo-publicado").click();
    await expect(page.getByTestId("pub-H-FALLECIDOS")).toContainText("REPORTED");
    await expect(page.getByTestId("pub-H-FALLECIDOS")).toContainText("publicado");
    await expect(page.getByTestId("pub-P-FIBE")).toContainText("sin balance documentado");
    await expect(page.getByTestId("imp-publicado")).not.toContainText("138");
    const viv = page.getByTestId("pub-V-MINVU-CATASTRO");
    await expect(viv.locator("h4")).toHaveText("Viviendas con daño (preliminar) · CONAF Reporte 010");
    await expect(viv).toContainText("REPORTED");
    await expect(viv).not.toContainText(/VERIFIED|MINVU|Ficha 2/);
    await page.screenshot({ path: join(SHOTS, "impacto-publicado-fin.png") });
    expect(errors).toEqual([]);
  });

  test("V3 · línea temporal multicapa: pistas, zoom, ficha con fuente y hora, publicación declarada", async ({ page }) => {
    await open(page);
    for (const k of ["meteo", "regla", "inicio", "detecciones", "territorio", "impacto", "respuesta", "sinhora"]) await expect(page.getByTestId(`capa-${k}`)).toBeVisible();
    await expect(page.getByTestId("clock")).toContainText("Chile");
    await expect(page.getByTestId("clock")).toContainText("UTC");
    await page.getByTestId("mk-d-goes").click();
    const ficha = page.getByTestId("ficha");
    for (const x of ["12:10 Chile", "15:10 UTC", "Fuente", "publicación"]) await expect(ficha).toContainText(x);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("nodate-a-perimetro")).toBeVisible();
    await page.getByTestId("mk-d-goes").click();
    const rows = page.getByTestId("tl-rows");
    const width = async () => Number(await rows.getAttribute("data-to")) - Number(await rows.getAttribute("data-from"));
    const full = await width();
    await page.getByTestId("zoom").selectOption("6");
    expect(await width()).toBe(6 * 3_600_000);
    expect(await width()).toBeLessThan(full);
    await page.screenshot({ path: join(SHOTS, "linea-multicapa-zoom-6h.png") });
    await page.getByTestId("zoom").selectOption("0");
    await page.screenshot({ path: join(SHOTS, "linea-multicapa-completa.png") });
  });

  test("V2.3 · usos del suelo recortados al perímetro y ERA5 declara su incertidumbre", async ({ page }) => {
    await open(page);
    await page.getByTestId("cellselect").selectOption("VP-038");
    await expect(page.getByTestId("uso-no-es-quemado")).toHaveCount(0);
    await expect(page.getByTestId("cell-uso")).toContainText("Sin cobertura natural dentro del perímetro quemado");
    await page.getByTestId("cellselect").selectOption("VP-037");
    await expect(page.getByTestId("cell-sup")).toContainText("191,86 ha");
    await expect(page.getByTestId("uso-capa-completa")).toContainText("624,43 ha");
    await page.getByTestId("tip-uso").click();
    await expect(page.getByTestId("cell")).toContainText("adenda V2.3");
    await page.getByTestId("cell-uso").scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(SHOTS, "24-usos-recortados-v23.png") });
    await page.getByTestId("cellselect").selectOption("VP-038");
    await expect(page.getByTestId("uso-total")).toContainText("8.718,17 ha");
    await expect(page.getByTestId("uso-total")).toContainText("2.947,92 ha de bosque");
    await page.getByTestId("jump-pico").click();
    await page.getByTestId("sem-fuente").selectOption("era5");
    await expect(page.getByTestId("cell-sem")).toContainText("no es robusto");
    await expect(page.getByTestId("cell-sem")).toContainText("37 en los cuatro nodos");
    await expect(page.getByTestId("cell-sem")).toContainText("punto más cercano al centro de la celda");
    await page.getByTestId("cellselect").selectOption("VP-017");
    await expect(page.getByTestId("uso-no-es-quemado")).toHaveCount(0);
  });

  test("daño EMSN188 traducido en la ficha, la leyenda y la cronología", async ({ page }) => {
    await open(page);
    await page.getByTestId("fold-leyenda").locator("> summary").click();
    await expect(page.getByTestId("legend-dano")).toContainText("destruido");
    await expect(page.getByTestId("legend-dano")).toContainText("posible daño");
    await page.getByTestId("cellselect").selectOption("VP-023");
    await expect(page.getByTestId("cell-dano")).toContainText(/destruidas: [\d.]+ · dañadas: [\d.]+ · posible daño: [\d.]+/);
    await expect(page.getByTestId("cell-lim")).toContainText("3 = destruido");
    await page.getByTestId("ev-a-danos").getByRole("button").click();
    await expect(page.getByTestId("ficha")).toContainText("5.694 destruidas, 570 dañadas y 1.011 con posible daño");
    expect(await page.getByText(/grado [123]:/).count()).toBe(0);
    await page.getByTestId("layer-afectacion").check();
    await page.getByTestId("focus-matriz").click();
    await page.waitForTimeout(1800);
    await page.getByTestId("cell-dano").scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(SHOTS, "23-dano-emsn188.png") });
  });
});
