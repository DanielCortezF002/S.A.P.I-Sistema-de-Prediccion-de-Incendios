/**
 * Control de navegador → proxy local → respuestas de prueba.
 * Los scores se reproducen del snapshot H6; los estados HTTP son casos de prueba.
 */
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, expect } from "@playwright/test";
import { startConnectedServer } from "./serve-connected.ts";

const mode = process.argv[2];
if (mode !== "configurado" && mode !== "sin-url") throw new Error("Indica configurado o sin-url.");
const port = Number(process.argv[3] ?? 4186);
const origin = `http://127.0.0.1:${port}`;
const snapshot = JSON.parse(readFileSync("data/snapshots/modelo-d/ranking-t.json", "utf8"));
const replay = {
  ...snapshot.valor,
  scientific_model_validation: false,
  freshness: "DATOS HISTÓRICOS / DESACTUALIZADOS",
};

let unavailable = false;
const calls: (string | null)[] = [];
const upstream = createServer((request, response) => {
  const url = new URL(request.url ?? "/", origin);
  if (url.pathname !== "/api/v1/ranking") {
    response.writeHead(404).end();
    return;
  }
  const time = url.searchParams.get("forecast_time");
  calls.push(time);
  if (unavailable || time?.startsWith("2024-02-03")) {
    const error_type = unavailable ? "upstream_unavailable" : "data_unavailable";
    response.writeHead(503, { "Content-Type": "application/json" })
      .end(JSON.stringify({ status: "error", error_type, message: `Caso de reproducción: ${error_type}` }));
    return;
  }
  // También se usa para probar que el cliente rechaza un 200 de otro corte.
  response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(replay));
});
upstream.listen(0, "127.0.0.1");
await once(upstream, "listening");
const proxy = startConnectedServer("out", port, `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`);
let browser;
try {
  await once(proxy, "listening");
  browser = await chromium.launch();
  const page = await browser.newPage({ serviceWorkers: "block" });
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  const states = page.getByTestId("ranking-provider-state");
  const rows = page.locator("[data-rank-row]");
  await page.goto(`${origin}/dashboard/`);
  if (mode === "sin-url") {
    await expect(states).toHaveAttribute("data-kind", "no_configurado");
    await expect(rows).toHaveCount(0);
    await page.getByRole("button", { name: "1 sep 2026 · 00:00 UTC" }).click();
    await expect(states).toHaveAttribute("data-kind", "no_configurado");
    await expect(rows).toHaveCount(0);
    assert.deepEqual(calls, []);
    console.log("Sin URL: no_configurado antes y después de seleccionar T, 0 filas y 0 consultas.");
  } else {
    await expect(rows).toHaveCount(50);
    await expect(page.getByTestId("ranking-provenance")).toContainText("DESACTUALIZADOS");
    await page.getByRole("button", { name: "3 feb 2024 · día legado" }).click();
    await expect(states).toHaveAttribute("data-kind", "datos_ausentes");
    await expect(rows).toHaveCount(0);
    await expect(page.getByTestId("legacy-observation")).toContainText("355");

    await page.getByLabel("Instante T (UTC) · H6").fill("2026-09-01T00:00:01");
    await page.getByRole("button", { name: "Aplicar instante" }).click();
    await expect(states).toHaveAttribute("data-kind", "error");
    await expect(states).toContainText("no corresponde al instante solicitado");
    await expect(rows).toHaveCount(0);

    unavailable = true;
    await page.getByRole("button", { name: "1 sep 2026 · 00:00 UTC" }).click();
    await expect(states).toHaveAttribute("data-kind", "servicio_no_disponible");
    await expect(rows).toHaveCount(0);
    assert.deepEqual(calls, [null, "2024-02-03T00:00:00Z", "2026-09-01T00:00:01Z", "2026-09-01T00:00:00Z"]);
    console.log("Proxy: 200 desactualizado (50 filas); 503 datos_ausentes, 200 de otro corte rechazado y 503 servicio_no_disponible (0 filas cada uno).");
  }
  assert.deepEqual(external, []);
} finally {
  try {
    await browser?.close();
  } finally {
    proxy.close();
    upstream.close();
  }
}
