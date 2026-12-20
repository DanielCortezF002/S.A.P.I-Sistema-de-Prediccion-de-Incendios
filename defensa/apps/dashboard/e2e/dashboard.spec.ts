import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "../../../tests/e2e/offline";

const CAPTURAS = resolve(process.env.CAPTURAS_DIR ?? "tmp/capturas-dashboard");

/** Todo [data-visual] de la página contiene un DataTag con enlace a /evidencias/#… */
async function visualsWithoutTag(page: import("@playwright/test").Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-visual]"))
      .filter((v) => !v.querySelector(".data-tag a[href^='/evidencias/#']"))
      .map((v) => v.dataset.visual),
  );
}

test("dashboard: C1 en pantalla (marcador dentro de su celda) y C6 (encuadre)", async ({ page, external }) => {
  await page.goto("/dashboard/");
  const out = await page.evaluate(() =>
    Array.from(document.querySelectorAll<SVGRectElement>("[data-testid='grid-map'] rect[data-cell]")).map((r) => {
      const m = document.querySelector(`[data-testid='grid-map'] circle[data-marker="${r.dataset.cell}"]`) as SVGCircleElement;
      const a = r.getBoundingClientRect();
      const b = m.getBoundingClientRect();
      const cx = b.left + b.width / 2;
      const cy = b.top + b.height / 2;
      return a.left < cx && cx < a.right && a.top < cy && cy < a.bottom;
    }),
  );
  expect(out).toHaveLength(50);
  expect(out.every(Boolean)).toBe(true);
  await expect(page.getByTestId("grid-map")).toHaveAttribute("data-frame", "-71.58,-33.14,-71.169,-32.965");
  void external;
});

test("dashboard: C8 rótulo de área y C2/C5 con 'Ubicar coordenada'", async ({ page, external }) => {
  await page.goto("/dashboard/");
  await expect(page.getByTestId("area-label")).toContainText("≈ 3,8 × 3,9 km (≈ 14,9 km²)");
  const form = page.getByTestId("locate-form");
  // C5: punto en el borde compartido VP-003 / VP-013 → VP-003 (menor índice)
  await form.getByLabel("Latitud").fill("-33,105");
  await form.getByLabel("Longitud").fill("-71,49677");
  await form.getByRole("button", { name: "Ubicar" }).click();
  await expect(page.getByTestId("locate-result")).toContainText("VP-003");
  await expect(page).toHaveURL(/#celda\/VP-003$/);
  await expect(page.getByTestId("cell-panel").getByRole("heading")).toHaveText("VP-003");
  // C2 en la UI: el centroide mostrado de VP-038 se ubica en VP-038
  await page.locator("rect[data-cell='VP-038']").click();
  const centroid = (await page.getByTestId("cell-panel").locator("dd.mono").first().textContent()) ?? "";
  const [lon, lat] = centroid.split(",").map((s) => s.trim());
  await form.getByLabel("Latitud").fill(lat ?? "");
  await form.getByLabel("Longitud").fill(lon ?? "");
  await form.getByRole("button", { name: "Ubicar" }).click();
  await expect(page.getByTestId("locate-result")).toContainText("VP-038");
  // fuera de la grilla: no se asigna VP
  await form.getByLabel("Latitud").fill("-33,2");
  await form.getByLabel("Longitud").fill("-71,6");
  await form.getByRole("button", { name: "Ubicar" }).click();
  await expect(page.getByTestId("locate-result")).toContainText("fuera de la grilla");
  void external;
});

test("dashboard: enlace profundo #celda/VP-027 sincroniza mapa, matriz y panel sin recarga", async ({ page, external }) => {
  await page.goto("/dashboard/#celda/VP-027");
  await expect(page.getByTestId("cell-panel").getByRole("heading")).toHaveText("VP-027");
  await expect(page.locator("rect[data-cell='VP-027']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-matrix-cell='VP-027']")).toHaveAttribute("aria-selected", "true");
  const navs: string[] = [];
  page.on("framenavigated", (f) => navs.push(f.url()));
  await page.locator("[data-matrix-cell='VP-012']").click();
  await expect(page).toHaveURL(/#celda\/VP-012$/);
  await expect(page.locator("rect[data-cell='VP-012']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("cell-panel").getByRole("heading")).toHaveText("VP-012");
  // cambiar el hash a mano también sincroniza
  await page.evaluate(() => (window.location.hash = "#celda/VP-050"));
  await expect(page.locator("[data-matrix-cell='VP-050']")).toHaveAttribute("aria-selected", "true");
  expect(navs.filter((u) => !u.includes("#"))).toEqual([]);
  // id inexistente: sin selección
  await page.evaluate(() => (window.location.hash = "#celda/VP-999"));
  await expect(page.getByTestId("cell-panel").getByRole("heading")).toHaveCount(0);
  void external;
});

test("dashboard: ranking retrospectivo sincronizado y lectura regional provisional", async ({ page, external }) => {
  await page.goto("/dashboard/");
  expect(await visualsWithoutTag(page)).toEqual([]);
  const station = page.locator("[data-visual='estacion']");
  await expect(station).toContainText("2026-09-01 00:00:00 UTC");
  await expect(station).toContainText("Selección provisional para T");
  await expect(station).toContainText("13,5 °C");
  await expect(station).toContainText("0,0 kt");
  await expect(station.locator(".data-tag[data-clase='real']")).toBeVisible();
  const ranking = page.getByTestId("ranking-table");
  await expect(ranking.locator("[data-rank-row]")).toHaveCount(50);
  await expect(ranking.locator("[data-rank-row='VP-001']")).toContainText("0,1313");
  await expect(ranking.locator("[data-rank-row='VP-001']")).toContainText("7 celdas empatadas");
  await ranking.getByRole("button", { name: "VP-038" }).click();
  await expect(page).toHaveURL(/#celda\/VP-038$/);
  await expect(ranking.locator("[data-rank-row='VP-038']")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-matrix-cell='VP-038']")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("rect[data-cell='VP-038']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("ranking-rotulo")).toHaveText("No representa riesgo actual; score relativo, no probabilidad calibrada.");
  await expect(page.getByTestId("station-note")).toContainText("su vínculo con el ranking quedan sin acreditar");
  await expect(page.getByTestId("grid-selector").locator("input[value='spread']")).toBeDisabled();
  await expect(page.getByTestId("grid-selector")).toContainText("pendiente de validación (ML-05)");
  void external;
});

test("dashboard: los DataTag enlazan al snapshot y al pedido en evidencias", async ({ page, external }) => {
  await page.goto("/dashboard/");
  await page.locator("[data-visual='ranking'] .data-tag a").first().click();
  await expect(page).toHaveURL(/\/evidencias\/#modelo-d-ranking-t$/);
  const evidence = page.locator("#modelo-d-ranking-t");
  await expect(evidence).toContainText("ranking-response-01.json");
  await expect(evidence).toContainText("sha256 snapshot");
  await page.goto("/dashboard/");
  await page.locator("[data-visual='estacion'] .data-tag a").click();
  await expect(page).toHaveURL(/\/evidencias\/#estacion-330007-t$/);
  await expect(page.locator("#estacion-330007-t")).toContainText("dmc_meteo_2026-09-01.json");
  await page.goto("/dashboard/");
  await page.getByRole("button", { name: "3 feb 2024 · día legado" }).click();
  await page.locator("[data-visual='estacion'] .data-tag a").click();
  await expect(page).toHaveURL(/\/evidencias\/#pedido-estacion-330007-t$/);
  await expect(page.locator("#pedido-estacion-330007-t")).toContainText("septiembre es provisional");
  void external;
});

test("laboratorio: informes con alcance y rótulos de los snapshots", async ({ page, external }) => {
  await page.goto("/laboratorio/");
  expect(await visualsWithoutTag(page)).toEqual([]);
  await expect(page.getByTestId("model-d-label")).toHaveText("Prototipo exploratorio; ranking relativo, no probabilidad calibrada.");
  await expect(page.locator("[data-model='lstm']")).toContainText("no entrenada");
  await expect(page.getByTestId("experiment-aviso")).toContainText("PRELIMINAR — NO presentar como resultado científico.");
  await expect(page.getByTestId("fold-no-entrenable-2022")).toBeVisible();
  await expect(page.getByTestId("lstm-veredicto")).toContainText("INVIABLE con datos actuales");
  await expect(page.getByTestId("xgboost-estado")).toContainText("Sin corrida real");
  await expect(page.getByTestId("megaevento")).toContainText("355");
  await expect(page.locator("[data-visual='megaevento']")).toContainText("Observación legada");
  await expect(page.locator("body")).not.toContainText("0.71");
  await expect(page.locator("body")).not.toContainText("0,78");
  void external;
});

for (const [name, w, h] of [
  ["1920x1080", 1920, 1080],
  ["390x844", 390, 844],
] as const) {
  test(`capturas ${name}: dashboard y laboratorio sin scroll horizontal`, async ({ page, external }) => {
    mkdirSync(CAPTURAS, { recursive: true });
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/dashboard/#celda/VP-038");
    await expect(page.getByTestId("cell-panel").getByRole("heading")).toHaveText("VP-038");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: resolve(CAPTURAS, `dashboard-${name}.png`), fullPage: true });
    await page.goto("/laboratorio/");
    await expect(page.getByTestId("model-d-label")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: resolve(CAPTURAS, `laboratorio-${name}.png`), fullPage: true });
    void external;
  });
}
