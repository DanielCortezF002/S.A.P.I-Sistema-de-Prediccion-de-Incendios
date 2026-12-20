import { expect, test } from "./offline";

/**
 * HOTFIX-01: distinguir un mapa realmente renderizado de una interfaz con
 * canvas vacío. En la regresión de FULLSTACK-03 el estado era "listo" y los
 * controles/panel se veían, pero el contenedor MapLibre medía 0 de alto.
 * Aquí se exige tamaño real de contenedor/canvas (o el fallback SVG de 50
 * celdas si el navegador no tiene WebGL).
 */
test("operaciones: el mapa tiene tamaño real y contenido (no canvas vacío)", async ({ page, external }) => {
  await page.goto("/operaciones/#mapa");
  const opsMap = page.locator('[data-testid="ops-map"]');
  await expect(opsMap).toBeVisible();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ops-map"]')?.getAttribute("data-map-state") !== "cargando",
    { timeout: 30_000 },
  );
  const info = await opsMap.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const canvas = el.querySelector("canvas");
    return {
      state: el.getAttribute("data-map-state"),
      hostW: r.width,
      hostH: r.height,
      canvasW: canvas?.width ?? 0,
      canvasH: canvas?.height ?? 0,
      places: document.querySelectorAll(".ops-place").length,
      fallbackRects: el.querySelectorAll("rect[data-cell]").length,
    };
  });
  if (info.state === "listo") {
    expect(info.hostH, "contenedor del mapa colapsado (regresión HOTFIX-01)").toBeGreaterThan(300);
    expect(info.hostW).toBeGreaterThan(400);
    expect(info.canvasH).toBeGreaterThan(300);
    expect(info.canvasW).toBeGreaterThan(400);
    expect(info.places).toBeGreaterThanOrEqual(3);
  } else {
    // Sin WebGL: fallback SVG con las 50 celdas, nunca un rectángulo vacío.
    expect(info.fallbackRects).toBe(50);
    expect(info.hostH).toBeGreaterThan(200);
  }
  void external;
});

test("dashboard: el mapa SVG tiene 50 celdas con tamaño visible", async ({ page, external }) => {
  await page.goto("/dashboard/#celda/VP-038");
  const map = page.getByTestId("grid-map");
  await expect(map.locator("rect[data-cell]")).toHaveCount(50);
  const box = await map.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThan(200);
  expect(box!.width).toBeGreaterThan(300);
  void external;
});
