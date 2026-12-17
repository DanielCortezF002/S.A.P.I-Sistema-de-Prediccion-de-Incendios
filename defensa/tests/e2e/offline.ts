import { test as base, expect, type BrowserContext } from "@playwright/test";

/** Bloquea toda petición que no sea a 127.0.0.1/localhost y la anota en `external`. */
export async function blockExternal(context: BrowserContext, external: string[]): Promise<void> {
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    const local = (u.protocol === "http:" || u.protocol === "https:") && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
    if (local || u.protocol === "data:" || u.protocol === "blob:") return route.continue();
    external.push(route.request().url());
    return route.abort("blockedbyclient");
  });
}

/**
 * Fixture "offline": red externa bloqueada; la prueba falla si hubo cualquier
 * petición fuera de localhost, un WebSocket, o errores de consola (p. ej. 404).
 */
export const test = base.extend<{ external: string[] }>({
  external: async ({ context, page }, provide) => {
    const external: string[] = [];
    const consoleErrors: string[] = [];
    await blockExternal(context, external);
    page.on("websocket", (ws) => external.push(ws.url()));
    page.on("response", (r) => {
      if (r.status() >= 400) consoleErrors.push(`${r.status()} ${r.url()}`);
    });
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => consoleErrors.push(e.message));
    await provide(external);
    expect(external, "peticiones fuera de localhost").toEqual([]);
    expect(consoleErrors, "errores de consola / respuestas >= 400").toEqual([]);
  },
});

export { expect };
