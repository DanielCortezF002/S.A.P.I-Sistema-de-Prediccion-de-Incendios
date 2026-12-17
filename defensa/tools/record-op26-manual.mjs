import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const baseUrl = process.env.OP26_BASE_URL ?? "http://127.0.0.1:4206/monitor-op24/";
const output = path.resolve("evidence/operacion-26/videos");
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: output, size: { width: 1920, height: 1080 } } });
const page = await context.newPage();
await page.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());

try {
  await page.goto(baseUrl);
  const map = page.getByTestId("monitor-map");
  await expect(map).toHaveAttribute("data-ready", "1");
  const initialView = await map.getAttribute("data-vista");

  await page.getByTestId("ev-next").click();
  await expect(page.getByTestId("panel-movil-evento")).not.toHaveAttribute("data-event-id", "op22-a0");
  await expect(map).toHaveAttribute("data-vista", String(initialView));
  await page.getByTestId("ev-prev").click();
  await expect(page.getByTestId("panel-movil-evento")).toHaveAttribute("data-event-id", "op22-a0");

  await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1500);
  await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "false");

  await page.getByTestId("ir-a").fill("2024-02-03T00:00");
  await page.getByTestId("h6-vista-metodologia").click();
  await expect(page.getByTestId("h6-metodologia")).toBeVisible();
  await page.getByTestId("h6-vista-priorizacion").click();
  await page.getByTestId("mover-h6").focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");

  await page.getByTestId("plegar-izq").click();
  await page.getByTestId("plegar-der").click();
  await page.waitForTimeout(500);
  await page.getByTestId("plegar-izq").click();
  await page.getByTestId("plegar-der").click();
  await page.waitForTimeout(500);

  const sha = await page.getByTestId("monitor").getAttribute("data-sha");
  const video = page.video();
  await context.close();
  await video?.saveAs(path.join(output, "operacion-manual-op26.webm"));
  console.log(JSON.stringify({ baseUrl, buildSha: sha, video: path.join(output, "operacion-manual-op26.webm"), sequence: ["Siguiente/Anterior manual", "Play/Pausa", "scrub de reloj", "alternancia H6", "flechas de teclado", "sidebar hide/restore"] }, null, 2));
} finally {
  await browser.close();
}
