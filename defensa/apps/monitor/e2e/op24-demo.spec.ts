import { expect, test } from "@playwright/test";

test.use({ video: "on" });

test("demostración OP24 de cinco minutos presenta A0 y 27 acontecimientos antes del impacto", async ({ page }) => {
  test.setTimeout(360_000);
  await page.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/monitor-op24/");
  const map = page.getByTestId("monitor-map");
  await expect(map).toHaveAttribute("data-ready", "1");
  await page.screenshot({ path: "test-results/op24-etapa-A-contexto-1920x1080.png" });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.screenshot({ path: "test-results/op24-vista-inicial-1366x768.png" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByTestId("demo-5min").click();
  const shown = new Set<string>();
  const stages = new Set<string>();
  const deadline = Date.now() + 330_000;
  while (Date.now() < deadline) {
    const panel = page.getByTestId("panel-movil-evento");
    const id = await panel.getAttribute("data-event-id").catch(() => null);
    if (id) {
      shown.add(id);
      const tone = await panel.getAttribute("data-tono");
      if (tone === "evidencia" && !stages.has("evidencia")) {
        stages.add("evidencia");
        await page.screenshot({ path: "test-results/op24-etapa-B-primeras-evidencias.png" });
      }
      if (tone === "maximo" && !stages.has("maximo")) {
        stages.add("maximo");
        await page.screenshot({ path: "test-results/op24-etapa-D-maxima-actividad.png" });
      }
    }
    const [mapTime, clockTime] = await page.evaluate(() => [
      document.querySelector<HTMLElement>("[data-testid=monitor-map]")?.dataset.t,
      document.querySelector<HTMLElement>("[data-testid=clock]")?.dataset.t,
    ]);
    expect(mapTime).toBe(clockTime);
    if (await page.getByTestId("monitor").getAttribute("data-demo-completa") === "true") break;
    await page.waitForTimeout(700);
  }
  await expect(page.getByTestId("monitor")).toHaveAttribute("data-demo-completa", "true", { timeout: 1_000 });
  expect(shown.size).toBe(28);
  expect(stages).toEqual(new Set(["evidencia", "maximo"]));
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "a-perimetro");
  await expect(page.getByTestId("cierre")).toBeVisible();
  await expect(page.getByTestId("op21-cola")).toHaveCount(0);
  await page.screenshot({ path: "test-results/op24-etapa-E-impacto-documentado.png" });
});
