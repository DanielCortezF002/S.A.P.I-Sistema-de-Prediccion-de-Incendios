/**
 * DEF-01 Fase 1 · presentación fiable en sala. Red externa bloqueada (fixture offline): cualquier
 * petición fuera de 127.0.0.1, error de consola o respuesta ≥ 400 hace fallar la prueba.
 */
import type { Page } from "@playwright/test";
import { deck } from "../../apps/presentacion/contenido/deck.ts";
import { diapositivaDe, indicePlano, numBeats, posAHash, todasLasSecciones } from "../../apps/presentacion/motor/motor.ts";
import { expect, test } from "./offline";

const pres = (p: Page) => p.getByTestId("presentacion");
const posDe = (p: Page) => pres(p).getAttribute("data-pos");
const totalBeats = deck.secciones.flatMap((s) => s.diapositivas).reduce((a, d) => a + numBeats(d), 0);

async function abrir(page: Page, hash = "") {
  await page.goto(`/presentacion/${hash}`);
  await expect(pres(page)).toBeVisible();
  // Hidratada: el listener ya responde.
  await expect(page.locator("html[data-presentacion-lista]")).toHaveCount(1);
}

test("recorrido completo por teclado (→ Espacio Enter AvPág) y regreso con ← RePág Retroceso", async ({ page, external }) => {
  test.setTimeout(120_000);
  await abrir(page);
  const avanzar = ["ArrowRight", " ", "Enter", "PageDown"];
  const vistos: string[] = [(await posDe(page)) as string];
  let demos = 0;
  for (let i = 0; i < totalBeats + 20; i++) {
    const antes = vistos[vistos.length - 1];
    await page.keyboard.press(avanzar[i % avanzar.length] as string);
    if (await page.getByTestId("marco-demo").isVisible()) {
      demos++;
      await page.keyboard.press("PageDown"); // el clicker vuelve de la demo
      await expect(page.getByTestId("marco-demo")).toHaveCount(0);
    }
    const ahora = (await posDe(page)) as string;
    if (ahora === antes) break;
    vistos.push(ahora);
  }
  expect(vistos).toHaveLength(totalBeats);
  expect(new Set(vistos).size).toBe(totalBeats);
  expect(demos).toBe(3); // los tres beats «play» de la sección 11
  await expect(pres(page)).toHaveAttribute("data-seccion", "16");
  const retro = ["ArrowLeft", "PageUp", "Backspace"];
  for (let i = vistos.length - 1; i > 0; i--) {
    await page.keyboard.press(retro[i % retro.length] as string);
    await expect(pres(page)).toHaveAttribute("data-pos", vistos[i - 1] as string);
  }
  void external;
});

test("Inicio/Fin, dígitos a secciones, hash #s/… y recarga", async ({ page, external }) => {
  await abrir(page);
  await page.keyboard.press("End");
  await expect(pres(page)).toHaveAttribute("data-seccion", "16");
  await page.keyboard.press("Home");
  await expect(pres(page)).toHaveAttribute("data-seccion", "1");
  for (const [tecla, sec] of [["7", "7"], ["0", "10"], ["Shift+Digit1", "11"], ["Shift+Digit6", "16"], ["3", "3"]] as const) {
    await page.keyboard.press(tecla);
    await expect(pres(page)).toHaveAttribute("data-seccion", sec);
  }
  await expect(page).toHaveURL(/#s\/3\/1\/1$/);
  await abrir(page, "#s/7/2/1");
  await expect(pres(page)).toHaveAttribute("data-pos", "6/1/0");
  await expect(pres(page)).toHaveAttribute("data-zoom", "Z3");
  await page.reload();
  await expect(page.locator("html[data-presentacion-lista]")).toHaveCount(1);
  await expect(pres(page)).toHaveAttribute("data-pos", "6/1/0");
  await expect(page.getByTestId("deck-live")).toContainText("Sección 7 · Modelo D · diapositiva 2 de 2");
  void external;
});

test("F5 se ignora en modo presentación (no recarga)", async ({ page, external }) => {
  await abrir(page, "#s/5");
  await page.evaluate(() => {
    (window as unknown as { __marca: number }).__marca = 42;
    window.addEventListener("keydown", (e) => {
      if (e.key === "F5") (window as unknown as { __f5: boolean }).__f5 = e.defaultPrevented;
    });
  });
  await page.keyboard.press("F5");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __marca?: number }).__marca)).toBe(42);
  expect(await page.evaluate(() => (window as unknown as { __f5?: boolean }).__f5)).toBe(true);
  await expect(pres(page)).toHaveAttribute("data-seccion", "5");
  void external;
});

test("índice (G), anexos (A) y ayuda (?)", async ({ page, external }) => {
  await abrir(page, "#s/4/1/1");
  await page.keyboard.press("g");
  const indice = page.getByTestId("indice");
  await expect(indice).toBeVisible();
  await expect(indice.locator("button.indice__item")).toHaveCount(indicePlano(deck).length);
  await expect(indice.locator(".is-sel")).toContainText("Dos familias de modelos");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(indice).toHaveCount(0);
  await expect(pres(page)).toHaveAttribute("data-diapositiva", "inv01");
  await page.keyboard.press("g");
  await indice.getByRole("button", { name: /Cumplimiento por objetivo/ }).click();
  await expect(pres(page)).toHaveAttribute("data-diapositiva", "cumplimiento");
  await page.keyboard.press("g");
  await page.keyboard.press("Escape");
  await expect(indice).toHaveCount(0);

  await page.keyboard.press("8");
  await page.keyboard.press("ArrowRight");
  const origen = await posDe(page);
  await page.keyboard.press("a");
  await expect(pres(page)).toHaveAttribute("data-seccion", "A");
  await page.keyboard.press("ArrowRight");
  await expect(pres(page)).toHaveAttribute("data-seccion", "A");
  await page.keyboard.press("Escape");
  await expect(pres(page)).toHaveAttribute("data-pos", origen as string);

  await page.keyboard.press("?");
  await expect(page.getByTestId("ayuda")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ayuda")).toHaveCount(0);
  void external;
});

test("negro (B / .), blanco (W), HUD (H) y reiniciar (R)", async ({ page, external }) => {
  await abrir(page, "#s/2/1/2");
  await page.keyboard.press("b");
  await expect(page.getByTestId("pantalla")).toHaveAttribute("data-pantalla", "negro");
  await page.keyboard.press("ArrowRight"); // no avanza a ciegas
  await page.keyboard.press(".");
  await expect(page.getByTestId("pantalla")).toHaveCount(0);
  await expect(pres(page)).toHaveAttribute("data-pos", "1/0/1");
  await page.keyboard.press("w");
  await expect(page.getByTestId("pantalla")).toHaveAttribute("data-pantalla", "blanco");
  await page.keyboard.press("Escape");
  await page.keyboard.press("h");
  await expect(page.getByTestId("hud")).toContainText("02 · Problemática");
  await page.keyboard.press("r");
  await expect(pres(page)).toHaveAttribute("data-pos", "1/0/0");
  void external;
});

test("pantalla completa: tecla F y botón visible", async ({ page, external }) => {
  await abrir(page);
  const boton = page.getByTestId("boton-pantalla-completa");
  await expect(boton).toBeVisible();
  await boton.click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await expect(boton).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("f");
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  void external;
});

const DEMOS = deck.demos.map((d, i) => ({ ...d, tecla: String(i + 1) }));

for (const d of DEMOS) {
  test(`demo ${d.id}: D → ${d.tecla} y retorno exacto a {sección, diapositiva, beat, zoom}`, async ({ page, external }) => {
    await abrir(page, "#s/7/2/1");
    await page.keyboard.press("d");
    await expect(page.getByTestId("menu-demos")).toBeVisible();
    await page.keyboard.press(d.tecla);
    const marco = page.getByTestId("marco-demo");
    await expect(marco).toHaveAttribute("data-demo", d.id);
    const guardado = await page.evaluate(() => sessionStorage.getItem("sapi-defensa:retorno"));
    expect(JSON.parse(guardado as string)).toMatchObject({ hash: "#s/7/2/1", zoom: "Z3", pos: { s: 6, d: 1, b: 0 } });
    if (d.estado === "disponible") {
      const src = await marco.locator("iframe").getAttribute("src");
      expect(src).toContain("volver=%23s%2F7%2F2%2F1&zoom=Z3");
      expect(src?.startsWith((d.ruta as string).split("#")[0] as string)).toBe(true);
      await expect(page.frameLocator(".demo__frame").locator("main")).toBeVisible({ timeout: 15_000 });
    } else {
      await expect(page.getByTestId("respaldo-demo")).toContainText("Pendiente");
      if (d.clase === "simulado") await expect(marco).toContainText("SIMULADO");
    }
    if (d.rotulo) await expect(marco).toContainText(d.rotulo);
    await page.keyboard.press(d.tecla === "1" ? "Escape" : d.tecla === "2" ? "Backspace" : "Escape");
    await expect(marco).toHaveCount(0);
    await expect(pres(page)).toHaveAttribute("data-pos", "6/1/0");
    await expect(pres(page)).toHaveAttribute("data-zoom", "Z3");
    await expect(page).toHaveURL(/\/presentacion\/#s\/7\/2\/1$/);
    expect(await page.evaluate(() => sessionStorage.getItem("sapi-defensa:retorno"))).toBeNull();
    void external;
  });
}

test("demo Risk: Esc con el foco dentro del iframe y botón «Volver» también regresan exacto", async ({ page, external }) => {
  await abrir(page, "#s/10/2/1");
  await page.getByTestId("enlace-demo-lab").click();
  await expect(page.frameLocator(".demo__frame").locator("main")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("volver-demo").click();
  await expect(pres(page)).toHaveAttribute("data-pos", "9/1/0");

  await abrir(page, "#s/7/1/1");
  await page.getByTestId("enlace-demo-risk").click();
  const frame = page.frameLocator(".demo__frame");
  await expect(frame.getByTestId("cell-panel").getByRole("heading")).toHaveText("VP-038");
  await frame.locator("rect[data-cell='VP-001']").click();
  await frame.locator("body").press("Escape");
  await expect(page.getByTestId("marco-demo")).toHaveCount(0);
  await expect(pres(page)).toHaveAttribute("data-pos", "6/0/0");
  void external;
});

test("beat «play» de la sección 11: el clicker abre la demo y vuelve al beat de acción", async ({ page, external }) => {
  await abrir(page, "#s/11/1/1");
  await page.keyboard.press("PageDown");
  await expect(page.getByTestId("marco-demo")).toHaveAttribute("data-demo", "risk");
  await page.keyboard.press("PageDown");
  await expect(page.getByTestId("marco-demo")).toHaveCount(0);
  await expect(pres(page)).toHaveAttribute("data-pos", "10/0/1");
  await page.keyboard.press("PageDown");
  await expect(pres(page)).toHaveAttribute("data-pos", "10/1/0");
  void external;
});

test("retorno por URL ?volver= (desde una ruta de la plataforma)", async ({ page, external }) => {
  await page.goto("/presentacion/?volver=%23s%2F11%2F2%2F1&zoom=Z2");
  await expect(page.locator("html[data-presentacion-lista]")).toHaveCount(1);
  await expect(pres(page)).toHaveAttribute("data-pos", "10/1/0");
  await expect(page).toHaveURL(/\/presentacion\/#s\/11\/2\/1$/);
  void external;
});

test("enlace de fuente a /evidencias/ se abre como demo, no abandona la presentación", async ({ page, external }) => {
  await abrir(page, "#s/7/1/1");
  await page.locator(".lamina .data-tag__source").first().click();
  await expect(page.getByTestId("marco-demo")).toHaveAttribute("data-demo", "evidencias");
  expect(await page.locator(".demo__frame").getAttribute("src")).toMatch(/^\/evidencias\/\?volver=.*#modelo-d-metadata$/);
  await page.keyboard.press("Escape");
  await expect(pres(page)).toHaveAttribute("data-pos", "6/0/0");
  void external;
});

test("vista de expositor en segunda ventana (S) sincronizada por BroadcastChannel", async ({ page, context, external }) => {
  await abrir(page, "#s/3");
  const [popup] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("s")]);
  await expect(popup.getByTestId("ventana-expositor")).toBeVisible();
  await expect(popup.getByTestId("expositor-titulo")).toHaveText("Objetivo general");
  await expect(popup.getByTestId("notas")).toContainText("Redacción oficial");
  await expect(popup.getByTestId("aviso-pantalla-completa")).toBeVisible();
  // Comandos desde el expositor: teclado y botón.
  await popup.keyboard.press("ArrowRight");
  await expect(pres(page)).toHaveAttribute("data-diapositiva", "objetivos-especificos");
  await popup.getByRole("button", { name: "← Anterior" }).click();
  await expect(pres(page)).toHaveAttribute("data-diapositiva", "objetivo-general");
  // Duración desde el campo; las teclas no se interceptan con foco en el campo.
  await popup.getByTestId("campo-duracion").fill("20");
  await popup.getByTestId("campo-duracion").press("ArrowLeft");
  await expect(pres(page)).toHaveAttribute("data-diapositiva", "objetivo-general");
  await popup.getByTestId("campo-duracion").press("Enter");
  await expect(popup.getByTestId("crono-seccion")).toContainText("/ 1:12 (6 %)");
  await popup.close();
  void external;
});

test("expositor: respaldo en panel de la misma ventana si no hay BroadcastChannel", async ({ page, external }) => {
  await page.addInitScript(() => {
    // @ts-expect-error simulación de navegador sin BroadcastChannel
    delete window.BroadcastChannel;
  });
  await abrir(page, "#s/7");
  await page.keyboard.press("s");
  await expect(page.getByTestId("expositor")).toBeVisible();
  await expect(page.getByTestId("notas")).toContainText("rótulo literal");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("expositor")).toHaveCount(0);
  void external;
});

test("cronómetro: ?dur=, presupuesto por sección, avisos 80/100 %, ritmo y recortes (nunca avanza solo)", async ({ page, context, external }) => {
  await context.clock.install({ time: new Date("2026-12-04T15:00:00Z") });
  await page.addInitScript(() => {
    // @ts-expect-error forzar el panel para leer el cronómetro en la misma página
    delete window.BroadcastChannel;
  });
  await page.goto("/presentacion/?dur=10#s/1");
  await expect(page.locator("html[data-presentacion-lista]")).toHaveCount(1);
  await page.keyboard.press("t");
  await page.keyboard.press("s");
  const crono = page.getByTestId("cronometro");
  await expect(crono).toContainText("de 10:00");
  await expect(page.getByTestId("crono-seccion")).toContainText("/ 0:12 (2 %)");
  await context.clock.fastForward(10_000);
  await expect(crono).toHaveAttribute("data-aviso", "80");
  await context.clock.fastForward(110_000);
  await expect(crono).toHaveAttribute("data-aviso", "100");
  await expect(page.getByTestId("aviso-seccion")).toContainText("agotado");
  await expect(page.getByTestId("ritmo")).toContainText("atrasado");
  await expect(page.getByTestId("recortes")).toContainText("Pasar D3");
  await expect(page.getByTestId("recortes")).toContainText("Comprimir 4");
  await expect(pres(page)).toHaveAttribute("data-pos", "0/0/0");
  await page.keyboard.press("Shift+T");
  await expect(page.getByTestId("crono-total")).toHaveText("0:00");
  void external;
});

test.describe("táctil", () => {
  test.use({ hasTouch: true, viewport: { width: 1280, height: 720 } });

  async function trazo(page: Page, x0: number, y0: number, x1: number, y1: number, ms = 120) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] });
    const pasos = 6;
    for (let i = 1; i <= pasos; i++) {
      await page.waitForTimeout(ms / pasos);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / pasos, y: y0 + ((y1 - y0) * i) / pasos }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  }

  test("deslizar, tocar mitades y mantener = índice; sin conflicto con controles y demos", async ({ page, external }) => {
    await abrir(page, "#s/2/1/1");
    await page.touchscreen.tap(1000, 400);
    await expect(pres(page)).toHaveAttribute("data-pos", "1/0/1");
    await page.touchscreen.tap(200, 400);
    await expect(pres(page)).toHaveAttribute("data-pos", "1/0/0");
    await trazo(page, 900, 400, 400, 410);
    await expect(pres(page)).toHaveAttribute("data-pos", "1/0/1");
    await trazo(page, 400, 400, 900, 390);
    await expect(pres(page)).toHaveAttribute("data-pos", "1/0/0");
    // Desplazamiento vertical: no navega.
    await trazo(page, 600, 200, 620, 600, 400);
    await expect(pres(page)).toHaveAttribute("data-pos", "1/0/0");
    // Un toque durante la inercia de un desplazamiento solo la detiene (comportamiento del navegador).
    await page.waitForTimeout(400);
    // Mantener: índice.
    await trazo(page, 600, 400, 601, 401, 750);
    await expect(page.getByTestId("indice")).toBeVisible();
    await page.keyboard.press("Escape");
    // Tocar un botón no navega además de su acción.
    await page.keyboard.press("7");
    await page.getByTestId("enlace-demo-risk").tap();
    await expect(page.getByTestId("marco-demo")).toBeVisible();
    await expect(pres(page)).toHaveAttribute("data-pos", "6/0/0");
    // Gesto dentro de la demo (mapa con paneo): no navega la presentación.
    await trazo(page, 900, 400, 300, 400);
    await expect(page.getByTestId("marco-demo")).toBeVisible();
    await page.getByTestId("volver-demo").tap();
    await expect(pres(page)).toHaveAttribute("data-pos", "6/0/0");
    void external;
  });
});

test("transiciones: zoom animado 600–900 ms; con prefers-reduced-motion sin paneo", async ({ page, external }) => {
  await abrir(page, "#s/2/1/2");
  await page.keyboard.press("ArrowRight"); // Z0 → Z1
  await expect(page.locator(".escenario")).toHaveClass(/escenario--animado/);
  const dur = await page.locator(".escenario__mundo").evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(Number.parseFloat(dur) * 1000).toBeGreaterThanOrEqual(600);
  expect(Number.parseFloat(dur) * 1000).toBeLessThanOrEqual(900);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.keyboard.press("5");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(pres(page)).toHaveAttribute("data-zoom", "Z2");
  const reducido = await page.locator(".escenario__mundo").evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(Number.parseFloat(reducido)).toBe(0);
  void external;
});

// ——— Desbordes y contraste en todas las diapositivas ———
const TODAS = indicePlano(deck).map((e) => {
  const dia = diapositivaDe(deck, e.pos);
  const ultimo = numBeats(dia) - 1 - (dia.accion && dia.accion.beat === numBeats(dia) - 1 ? 1 : 0);
  return { id: dia.id, hash: posAHash(deck, { ...e.pos, b: Math.max(0, ultimo) }) };
});

for (const [w, h] of [
  [1920, 1080],
  [1366, 768],
  [1280, 720],
  [390, 844],
] as const) {
  test(`sin desbordes a ${w}×${h} en las ${TODAS.length} diapositivas`, async ({ page, external }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await abrir(page);
    const problemas: string[] = [];
    for (const d of TODAS) {
      await page.evaluate((hash) => {
        window.location.hash = hash;
      }, d.hash);
      await expect(pres(page)).toHaveAttribute("data-diapositiva", d.id);
      const r = await page.evaluate((retrato) => {
        const out: string[] = [];
        const vw = window.innerWidth;
        if (document.documentElement.scrollWidth > vw + 1) out.push(`scroll horizontal ${document.documentElement.scrollWidth} > ${vw}`);
        const marco = document.querySelector(".pres__marco") as HTMLElement;
        const mb = marco.getBoundingClientRect();
        for (const el of Array.from(marco.querySelectorAll<HTMLElement>(".lamina__panel, .portada, .tabla, .plano"))) {
          if (!retrato && el.scrollHeight > el.clientHeight + 2) out.push(`${el.className}: alto ${el.scrollHeight} > ${el.clientHeight}`);
          if (el.scrollWidth > el.clientWidth + 2) out.push(`${el.className}: ancho ${el.scrollWidth} > ${el.clientWidth}`);
          const b = el.getBoundingClientRect();
          if (b.right > mb.right + 1 || b.left < mb.left - 1) out.push(`${el.className} fuera del marco`);
          if (!retrato && (b.bottom > mb.bottom + 1 || b.top < mb.top - 1)) out.push(`${el.className} fuera del marco (vertical)`);
        }
        for (const el of Array.from(marco.querySelectorAll<HTMLElement>(".pie__acciones, .barra__sello, .lamina p, .lamina li, .lamina td, .lamina th, .lamina h2"))) {
          const b = el.getBoundingClientRect();
          if (b.width > 0 && (b.right > Math.min(vw, mb.right) + 1 || b.left < mb.left - 1)) out.push(`${el.tagName}.${el.className} se sale (${Math.round(b.right)} > ${Math.round(mb.right)})`);
        }
        return out;
      }, w < h);
      for (const p of r) problemas.push(`${d.id}: ${p}`);
    }
    expect(problemas).toEqual([]);
    void external;
  });
}

test("contraste ≥ 7:1 de todo el texto visible de la presentación", async ({ page, external }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await abrir(page);
  const fallos: string[] = [];
  for (const d of TODAS) {
    await page.evaluate((hash) => {
      window.location.hash = hash;
    }, d.hash);
    await expect(pres(page)).toHaveAttribute("data-diapositiva", d.id);
    const r = await page.evaluate(() => {
      const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => {
          const c = v / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r ?? 0) + 0.7152 * f(g ?? 0) + 0.0722 * f(b ?? 0);
      };
      const fondo = (el: Element | null): number[] => {
        for (let e = el; e; e = e.parentElement) {
          const c = rgb(getComputedStyle(e).backgroundColor);
          if (c.length >= 3 && (c.length < 4 || (c[3] ?? 1) > 0.99)) return c;
        }
        return rgb(getComputedStyle(document.body).backgroundColor);
      };
      const out: string[] = [];
      const raiz = document.querySelector(".pres__contenido") as HTMLElement;
      for (const el of Array.from(raiz.querySelectorAll<HTMLElement>("*"))) {
        if (el.closest("svg")) continue;
        const texto = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "");
        if (!texto) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || Number(cs.opacity) < 1) continue;
        const a = lum(rgb(cs.color));
        const b = lum(fondo(el));
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 7) out.push(`«${(el.textContent ?? "").trim().slice(0, 40)}» ${ratio.toFixed(2)}:1`);
      }
      return out;
    });
    for (const x of r) fallos.push(`${d.id}: ${x}`);
  }
  expect(fallos).toEqual([]);
  void external;
});

test("rótulos obligatorios visibles en pantalla", async ({ page, external }) => {
  await abrir(page, "#s/7/1/2");
  await expect(page.locator(".lamina")).toContainText("Prototipo exploratorio; ranking relativo, no probabilidad calibrada.");
  await expect(page.getByTestId("sello")).toContainText("Prototipo exploratorio");
  await abrir(page, "#s/9/2/2");
  await expect(page.locator(".lamina")).toContainText("EXPERIMENTAL · RETROSPECTIVO · no es salida del Modelo D");
  await expect(page.locator(".lamina")).toContainText("No es un modelo de propagación entrenado");
  await abrir(page, "#s/11/3/1");
  await expect(page.locator(".lamina")).toContainText("SIMULADO — escenario sintético");
  await abrir(page, "#s/7/2/1");
  await expect(page.getByTestId("variables")).toHaveAttribute("data-total", "25");
  await expect(page.locator(".lamina")).toContainText("Pendiente de validación");
  await expect(page.locator("[data-testid='capa-risk'] rect[data-cell]")).toHaveCount(50);
  expect(todasLasSecciones(deck)).toHaveLength(17);
  void external;
});
