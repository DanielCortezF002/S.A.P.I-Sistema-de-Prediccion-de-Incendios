/**
 * HOTFIX-01: guarda de regresión del colapso del contenedor del mapa.
 * En FULLSTACK-03 se añadió `.ops-map{position:relative}` tras la regla
 * `.ops-map,.ops-map__canvas{position:absolute;inset:0}`: el contenedor
 * quedaba en flujo normal con altura 0 y MapLibre no pintaba nada,
 * aunque la UI (panel, controles, leyenda) se veía completa.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("apps/operaciones/operaciones.css", "utf8");

describe("cartografía de operaciones: contenedor del mapa", () => {
  it("no existe la regla que colapsaba .ops-map a altura 0", () => {
    expect(css).not.toMatch(/\.ops-map\s*\{\s*position:\s*relative/);
  });

  it("mantiene .ops-map/.ops-map__canvas en absolute inset:0 dentro del stage", () => {
    expect(css).toMatch(/\.ops-map,\s*\n\.ops-map__canvas\s*\{\s*\n\s*position:\s*absolute;\s*\n\s*inset:\s*0;/);
    expect(css).toMatch(/\.ops-stage\s*\{\s*\n\s*grid-area:\s*stage;\s*\n\s*position:\s*relative;/);
  });
});
