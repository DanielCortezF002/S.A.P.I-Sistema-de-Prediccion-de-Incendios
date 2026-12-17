import { expect, test } from "@playwright/test";
import { blockExternal } from "./offline";

// Control: demuestra que el bloqueo intercepta de verdad una petición externa.
test("control: una petición externa queda bloqueada y registrada", async ({ context, page }) => {
  const external: string[] = [];
  await blockExternal(context, external);
  await page.goto("/");
  const outcome = await page.evaluate(async () => {
    try {
      await fetch("https://example.org/sapi-control");
      return "ok";
    } catch {
      return "bloqueada";
    }
  });
  expect(outcome).toBe("bloqueada");
  expect(external).toEqual(["https://example.org/sapi-control"]);
});
