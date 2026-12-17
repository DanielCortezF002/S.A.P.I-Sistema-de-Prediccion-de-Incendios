import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { TEXT_PAIRS, color, contrastRatio } from "../../shared/tokens/tokens.ts";
import { applyAction, hashFromIndex, indexFromHash, keyToAction } from "../../apps/presentacion/navigation.ts";

describe("tokens del concepto C", () => {
  test("tokens.css replica los valores de tokens.ts", () => {
    const css = readFileSync("shared/tokens/tokens.css", "utf8");
    for (const [k, v] of Object.entries(color)) {
      expect(css).toContain(`--color-${k}: ${v};`);
    }
  });

  test("contrastes WCAG medidos (valores en shared/tokens/README.md)", () => {
    const r = (a: keyof typeof color, b: keyof typeof color) => Number(contrastRatio(color[a], color[b]).toFixed(2));
    expect(r("texto", "pizarra")).toBe(13.9);
    expect(r("ambar", "pizarra")).toBe(8.55);
    expect(r("cian", "pizarra")).toBe(9.02);
    expect(r("curvas", "pizarra")).toBe(1.72);
    expect(r("texto", "curvas")).toBe(8.06);
    expect(r("ambar", "curvas")).toBe(4.96);
    expect(r("cian", "curvas")).toBe(5.23);
  });

  test("todo par de texto usado por la UI mide ≥ 7:1", () => {
    for (const [fg, bg] of TEXT_PAIRS) expect(contrastRatio(color[fg], color[bg])).toBeGreaterThanOrEqual(7);
  });

  test("referencia WCAG: negro/blanco = 21:1", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 6);
  });
});

describe("navegación de la presentación", () => {
  test("teclas ← → PgUp PgDn Inicio Fin", () => {
    expect(keyToAction("ArrowRight", false)).toBe("next");
    expect(keyToAction("PageDown", false)).toBe("next");
    expect(keyToAction("ArrowLeft", false)).toBe("prev");
    expect(keyToAction("PageUp", false)).toBe("prev");
    expect(keyToAction("Home", false)).toBe("first");
    expect(keyToAction("End", false)).toBe("last");
    expect(keyToAction("F5", false)).toBeNull();
  });

  test("con foco en un control solo PgUp/PgDn", () => {
    expect(keyToAction("ArrowRight", true)).toBeNull();
    expect(keyToAction("PageDown", true)).toBe("next");
  });

  test("límites y hash #s/<n>", () => {
    expect(applyAction(0, 4, "prev")).toBe(0);
    expect(applyAction(3, 4, "next")).toBe(3);
    expect(applyAction(1, 4, "last")).toBe(3);
    expect(indexFromHash("#s/3", 4)).toBe(2);
    expect(indexFromHash("#s/99", 4)).toBe(0);
    expect(hashFromIndex(2)).toBe("#s/3");
  });
});
