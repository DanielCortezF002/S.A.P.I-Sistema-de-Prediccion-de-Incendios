import { expect, test } from "./offline";

test("un segundo de diferencia retira resultado, rangos y la lectura regional", async ({ page }) => {
  await page.goto("/dashboard/#celda/VP-038");
  const station = page.locator("[data-visual='estacion']");
  await expect(page.locator("[data-rank-row]")).toHaveCount(50);
  await expect(station).toContainText("13,5 °C");
  await page.getByLabel("Instante T (UTC) · H6").fill("2026-09-01T00:00:01");
  await page.getByRole("button", { name: "Aplicar instante" }).click();
  await expect(page.getByTestId("selected-cut")).toContainText("2026-09-01T00:00:01Z");
  await expect(page.getByTestId("ranking-cut-pending")).toBeVisible();
  await expect(page.locator("[data-rank-row]")).toHaveCount(0);
  await expect(page.locator(".grid-map__cell[class*='band-']")).toHaveCount(0);
  await expect(page.locator("[data-matrix-cell]")).toHaveCount(50);
  await expect(page.getByTestId("cell-panel")).toContainText("VP-038");
  await expect(page.getByTestId("cell-panel")).not.toContainText("Score");
  await expect(station).toContainText("Pendiente de snapshot");
  await expect(station).not.toContainText("13,5 °C");
  await page.getByRole("button", { name: "1 sep 2026 · 00:00 UTC" }).click();
  await expect(page.locator("[data-rank-row]")).toHaveCount(50);
  await expect(station).toContainText("13,5 °C");
});

test("febrero conserva el agregado legado del día y separa los cortes sin evidencia", async ({ page }) => {
  await page.goto("/operaciones/#reconstruccion");
  await expect(page.getByTestId("kpi-detecciones")).toHaveText("355");
  await expect(page.getByTestId("kpi-celdas")).toHaveText("14");
  await expect(page.getByTestId("ops-reconstruction-ranking-pending")).toBeVisible();
  await expect(page.getByTestId("mega-progresion-disabled-ops")).toBeDisabled();
  const instant = page.getByLabel("Instante T (UTC) · H6");
  await instant.fill("2024-02-03T12:00");
  await page.getByRole("button", { name: "Aplicar instante" }).click();
  await expect(page.getByTestId("reconstruccion")).toContainText("Las cifras corresponden al día completo");
  await expect(page.getByTestId("kpi-detecciones")).toHaveText("355");
  await expect(page.locator("[data-rank-row]")).toHaveCount(0);
  await instant.fill("2024-02-02T12:00");
  await page.getByRole("button", { name: "Aplicar instante" }).click();
  await expect(page.getByTestId("ops-observation-pending")).toBeVisible();
  await expect(page.getByTestId("kpi-detecciones")).toHaveCount(0);
  await expect(page.getByTestId("ops-reconstruction-ranking-pending")).toBeVisible();
});
