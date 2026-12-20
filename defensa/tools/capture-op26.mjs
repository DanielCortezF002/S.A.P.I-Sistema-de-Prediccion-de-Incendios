import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const baseUrl = process.env.OP26_BASE_URL ?? "http://127.0.0.1:4206/monitor-op24/";
const output = path.resolve("evidence/operacion-26/capturas");
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();
await page.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
const records = [];

async function openAt(query = "") {
  await page.goto(`${baseUrl}${query}`);
  await page.getByTestId("monitor-map").waitFor({ state: "visible" });
  await page.getByTestId("monitor-map").waitFor({ state: "attached" });
  await page.waitForFunction(() => document.querySelector("[data-testid=monitor-map]")?.getAttribute("data-ready") === "1");
}

async function capture(name, meaning, source) {
  const clock = Number(await page.getByTestId("monitor-map").getAttribute("data-t"));
  const selected = await page.getByTestId("monitor").getAttribute("data-sha");
  const event = await page.getByTestId("panel-movil-evento").getAttribute("data-event-id").catch(() => null);
  const file = `${name}.png`;
  await page.screenshot({ path: path.join(output, file), fullPage: false, animations: "disabled" });
  records.push({ file, version: "OP26 candidate based on OP24", buildSha: selected, historicalInstant: new Date(clock).toISOString(), source, meaning, selectedEvent: event, viewport: page.viewportSize() });
}

try {
  await openAt();
  await capture("01-initial-territory", "Initial territorial context, A0; no future observations are implied.", "DMC station context + local historical monitor dataset; H6 is unavailable at this cutoff.");
  await page.setViewportSize({ width: 1366, height: 768 });
  await capture("09-initial-territory-1366x768", "Initial territorial context at the secondary presentation resolution.", "DMC station context + local historical monitor dataset; H6 is unavailable at this cutoff.");
  await page.setViewportSize({ width: 1920, height: 1080 });

  await page.getByTestId("ev-next").click();
  await capture("02-first-numbered-event", "First manually selected chronological event after A0.", "Documented event sequence OP21/OP22 in the packaged monitor data.");

  await page.getByTestId("plegar-der").click();
  await capture("03-weather-and-303030", "Observed weather panel and the inclusive 30-30-30 rule at the selected clock.", "DMC station 330007; three independent measured criteria, no source mixing.");

  await openAt("?t=2024-02-03T00%3A00%3A00Z");
  await page.getByTestId("h6-corte").waitFor({ state: "visible" });
  await page.getByTestId("h6-grupo-r1").waitFor({ state: "visible" });
  await capture("04-h6-prioritization-and-ties", "Model D exploratory H6 ranking, including the real rank-one tie group.", "Bundled OP19 ranking JSON, cutoff 2024-02-03T00:00:00Z; relative score, not probability.");
  await page.getByTestId("h6-vista-metodologia").click();
  await capture("05-h6-methodology", "The second H6 view explains the algorithm, declared inputs, target and limitations.", "Bundled OP19 ranking metadata and documented Model D input contract.");

  await openAt("?t=2024-02-02T18%3A38%3A00Z");
  await capture("06-first-thermal-detections", "Historical thermal detections visible at their observation time.", "FIRMS records included in the local historical dataset; observations, not ignition truth.");

  await openAt("?t=2024-02-03T12%3A00%3A00Z");
  await capture("07-observed-territorial-evolution", "Territorial evolution through the selected historical instant.", "FIRMS/GOES observations in the local dataset; map shows recorded observations, not simulated spread.");

  await openAt("?t=2024-02-05T21%3A00%3A00Z");
  await page.getByTestId("plegar-der").click();
  const impact = page.getByTestId("ev-a-perimetro").locator("button");
  if (await impact.count()) {
    await impact.click();
    await capture("08-documented-impact", "Retrospective documented perimeter and affected-area evidence.", "EMSR715/EMSN188 records packaged with the monitor; retrospective product, not a real-time observation.");
  }

  await writeFile(path.join(output, "manifest.json"), `${JSON.stringify({ baseUrl, capturedAt: new Date().toISOString(), records }, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ output, count: records.length, records }, null, 2));
} finally {
  await context.close();
  await browser.close();
}
