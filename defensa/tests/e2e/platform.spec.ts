import { readFileSync } from "node:fs";
import { expect, test } from "./offline";

const manifest = JSON.parse(readFileSync("data/MANIFEST.json", "utf8")) as { snapshots: unknown[]; evidencias: unknown[] };

for (const path of ["/", "/presentacion/", "/dashboard/", "/laboratorio/", "/evidencias/"]) {
  test(`ruta ${path} carga sin red externa`, async ({ page, external }) => {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("main")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(external).toEqual([]);
  });
}

test("portada enlaza las cuatro secciones", async ({ page, external }) => {
  await page.goto("/");
  for (const name of ["Presentación", "Dashboard", "Laboratorio", "Evidencias"]) {
    await expect(page.locator("main").getByRole("link", { name })).toBeVisible();
  }
  await page.locator("main").getByRole("link", { name: "Dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard\/$/);
  void external;
});

test("presentación: navegación por teclado ← → PgUp PgDn Inicio Fin y hash #s/…", async ({ page, external }) => {
  // Contrato actualizado por DEF-01 (motor sección › diapositiva › beat); detalle en presentacion.spec.ts.
  await page.goto("/presentacion/");
  const deck = page.getByTestId("presentacion");
  await expect(page.locator("html[data-presentacion-lista]")).toHaveCount(1);
  await expect(deck).toHaveAttribute("data-pos", "0/0/0");
  await page.keyboard.press("ArrowRight");
  await expect(deck).toHaveAttribute("data-pos", "1/0/0");
  await expect(page).toHaveURL(/#s\/2\/1\/1$/);
  await page.keyboard.press("PageDown");
  await expect(deck).toHaveAttribute("data-pos", "1/0/1");
  await page.keyboard.press("PageUp");
  await page.keyboard.press("ArrowLeft");
  await expect(deck).toHaveAttribute("data-pos", "0/0/0");
  await page.keyboard.press("ArrowLeft");
  await expect(deck).toHaveAttribute("data-pos", "0/0/0");
  await page.keyboard.press("End");
  await expect(deck).toHaveAttribute("data-seccion", "16");
  await page.keyboard.press("Home");
  await expect(page.getByTestId("deck-position")).toHaveText(/^1 \/ \d+$/);
  await expect(page.getByTestId("deck-live")).toContainText("diapositiva 1 de 1");
  void external;
});

test("presentación: enlace profundo #s/7 y rótulo del Modelo D", async ({ page, external }) => {
  await page.goto("/presentacion/#s/7");
  await expect(page.getByTestId("presentacion")).toHaveAttribute("data-seccion", "7");
  await expect(page.locator(".lamina")).toContainText("ranking relativo, no probabilidad calibrada");
  void external;
});

test("dashboard: el mapa renderiza 50 celdas y 50 marcadores, cada marcador dentro de su polígono (C1 visual)", async ({ page, external }) => {
  await page.goto("/dashboard/");
  const cells = page.locator("[data-testid='grid-map'] rect[data-cell]");
  await expect(cells).toHaveCount(50);
  await expect(page.locator("[data-testid='grid-map'] circle[data-marker]")).toHaveCount(50);
  const result = await page.evaluate(() => {
    const out: { id: string; inside: boolean }[] = [];
    for (const r of Array.from(document.querySelectorAll<SVGRectElement>("rect[data-cell]"))) {
      const id = r.dataset.cell as string;
      const m = document.querySelector<SVGCircleElement>(`circle[data-marker="${id}"]`);
      if (!m) {
        out.push({ id, inside: false });
        continue;
      }
      const rb = r.getBoundingClientRect();
      const mb = m.getBoundingClientRect();
      const cx = mb.left + mb.width / 2;
      const cy = mb.top + mb.height / 2;
      out.push({ id, inside: rb.left < cx && cx < rb.right && rb.top < cy && cy < rb.bottom && rb.width > 0 && rb.height > 0 });
    }
    return out;
  });
  expect(result).toHaveLength(50);
  expect(result.filter((x) => !x.inside)).toEqual([]);
  // encuadre = unión de polígonos (C6)
  await expect(page.getByTestId("grid-map")).toHaveAttribute("data-frame", "-71.58,-33.14,-71.169,-32.965");
  void external;
});

test("dashboard: selección por clic y por teclado actualiza #celda/VP-xxx", async ({ page, external }) => {
  await page.goto("/dashboard/");
  await page.locator("rect[data-cell='VP-038']").click();
  await expect(page).toHaveURL(/#celda\/VP-038$/);
  await expect(page.getByTestId("cell-panel").getByRole("heading")).toHaveText("VP-038");
  await page.locator("rect[data-cell='VP-001']").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#celda\/VP-001$/);
  await expect(page.locator("rect[data-cell='VP-001']")).toHaveAttribute("aria-pressed", "true");
  void external;
});

test("dashboard: enlace profundo /dashboard/#celda/VP-038", async ({ page, external }) => {
  await page.goto("/dashboard/#celda/VP-038");
  await expect(page.getByTestId("cell-panel").getByRole("heading")).toHaveText("VP-038");
  await expect(page.locator("rect[data-cell='VP-038']")).toHaveAttribute("aria-pressed", "true");
  void external;
});

test("laboratorio: rótulo obligatorio del Modelo D", async ({ page, external }) => {
  await page.goto("/laboratorio/");
  await expect(page.getByTestId("model-d-label")).toHaveText("Prototipo exploratorio; ranking relativo, no probabilidad calibrada.");
  void external;
});

test("evidencias: lista desde MANIFEST con su rótulo de clase", async ({ page, external }) => {
  await page.goto("/evidencias/");
  await expect(page.getByTestId("snapshot-list").locator("li")).toHaveCount(manifest.snapshots.length);
  await expect(page.getByTestId("evidence-list").locator("li")).toHaveCount(manifest.evidencias.length);
  await expect(page.locator(".data-tag[data-clase='simulado']").first()).toContainText("SIMULADO");
  void external;
});
