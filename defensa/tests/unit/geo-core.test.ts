/**
 * Pruebas de coherencia DEF-02 §2 sobre geo-core, con los mismos casos que
 * verify_grid_contract.py (copia en evidence/def02-geo/).
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  assign,
  bboxUnion,
  buildRiskCells,
  cellSize,
  centroid,
  containsInclusive,
  spreadCellGeom,
  spreadCellId,
  type RiskCell,
} from "../../shared/geo/geo-core.ts";
import { epsg32719ToLonLat } from "../../shared/geo/utm.ts";
import type { RiskCellsContract, Snapshot, SpreadGridFile } from "../../shared/schemas/types.ts";

const snap = JSON.parse(readFileSync("data/snapshots/risk/sapi-risk-cells.json", "utf8")) as Snapshot<RiskCellsContract>;
const cells = snap.valor.cells;
const K = snap.valor.source.constants;
const draft = JSON.parse(readFileSync("evidence/def02-geo/sapi_risk_cells_v1.json", "utf8")) as RiskCellsContract;

describe("geometría (G1, G4)", () => {
  test("G1: buildRiskCells(constantes) = snapshot = borrador DEF-02", () => {
    expect(buildRiskCells(K)).toEqual(cells);
    expect(cells).toEqual(draft.cells);
    expect(cells).toHaveLength(50);
  });

  test("G4: 85 bordes compartidos sin huecos ni solapes", () => {
    const byId = new Map(cells.map((c) => [c.cell_id, c]));
    const gaps: number[] = [];
    for (const c of cells) {
      const i = Number(c.cell_id.slice(3));
      if (c.col < K.COLS - 1) gaps.push((byId.get(`VP-${String(i + 1).padStart(3, "0")}`) as RiskCell).bbox[0] - c.bbox[2]);
      if (c.row < K.ROWS - 1) gaps.push((byId.get(`VP-${String(i + K.COLS).padStart(3, "0")}`) as RiskCell).bbox[1] - c.bbox[3]);
    }
    expect(gaps).toHaveLength(85);
    expect(gaps.every((g) => g === 0)).toBe(true);
  });
});

describe("pruebas de coherencia DEF-02 §2", () => {
  test("C1: todo marcador (centroide) cae dentro de su propio polígono — 50/50", () => {
    const inside = cells.filter((c) => {
      const [lon, lat] = c.centroid;
      const [w, s, e, n] = c.bbox;
      return w < lon && lon < e && s < lat && lat < n; // estrictamente dentro
    });
    expect(inside).toHaveLength(50);
  });

  test("C2: assign(centroide(VP-i)) == VP-i — 50/50", () => {
    const ok = cells.filter((c) => {
      const [lon, lat] = centroid(cells, c.cell_id);
      return assign(cells, lat, lon) === c.cell_id;
    });
    expect(ok).toHaveLength(50);
  });

  test("C2 (contraste): cell_center() = esquina SO solo acierta 1/50", () => {
    // cell_center() del repo devuelve (min_lat, min_lon); con desempate por menor índice solo VP-001 cae en su celda.
    const ok = cells.filter((c) => assign(cells, c.bbox[1], c.bbox[0]) === c.cell_id);
    expect(ok).toHaveLength(1);
  });

  test("C5: punto en borde compartido (−33,105; −71,49677) → VP-003 (menor índice)", () => {
    const p = { lat: -33.105, lon: -71.49677 };
    const hits = cells.filter((c) => containsInclusive(c.bbox, p.lat, p.lon)).map((c) => c.cell_id);
    expect(hits).toEqual(["VP-003", "VP-013"]);
    expect(assign(cells, p.lat, p.lon)).toBe("VP-003");
  });

  test("C5 (bordes): fuera de la grilla → null", () => {
    expect(assign(cells, -33.2, -71.5)).toBeNull();
    expect(assign(cells, -33.0, -71.1)).toBeNull();
  });

  test("C6: encuadre = unión de polígonos (−71,58…−71,169; −33,14…−32,965) a 1e-5°", () => {
    const [w, s, e, n] = bboxUnion(cells);
    expect(Math.abs(w - -71.58)).toBeLessThan(1e-5);
    expect(Math.abs(e - -71.169)).toBeLessThan(1e-5);
    expect(Math.abs(s - -33.14)).toBeLessThan(1e-5);
    expect(Math.abs(n - -32.965)).toBeLessThan(1e-5);
    // nunca grid_bounds() (−71,2101 / −33,000)
    expect(Math.abs(e - -71.2101)).toBeGreaterThan(0.01);
  });

  test("C8: área de celda rotulada ≈ 3,8 × 3,9 km (≈ 14,9 km²)", () => {
    const s = cellSize(K);
    expect(Math.round(s.widthM)).toBe(3835);
    expect(Math.round(s.heightM)).toBe(3890);
    expect(s.areaKm2).toBeCloseTo(14.92, 2);
    expect(s.label).toBe("≈ 3,8 × 3,9 km (≈ 14,9 km²)");
  });

  // C3/C4 requieren las detecciones FIRMS del evento como snapshot. NO se dan por pasadas.
  test.todo("C3: conteo FIRMS por celda 2024-02-03 = assign_cell (0 celdas distintas) — pendiente: falta snapshot FIRMS 2024-02-02..05");
  test.todo("C4: detecciones 2024-02-02..05 dentro de la grilla = 301 — pendiente: falta snapshot FIRMS 2024-02-02..05");
  // C7 se prueba en integrity.test.ts.
});

describe("SAPI Spread (geometría)", () => {
  test("UTM 19S → lon/lat: centros de G000_000 y G121_140 (confirmación ML-03 en DEF-02 §4)", () => {
    const [, lat0] = epsg32719ToLonLat(247125 + 0.5 * 375, 6357750 - 0.5 * 375);
    const [, lat1] = epsg32719ToLonLat(247125 + 140.5 * 375, 6357750 - 121.5 * 375);
    expect(lat0).toBeCloseTo(-32.891, 3);
    expect(lat1).toBeCloseTo(-33.311, 3);
  });

  test("spreadCellGeom sobre el fixture sintético", () => {
    const s = JSON.parse(readFileSync("data/snapshots/spread-fixture/spread-fixture-grid.json", "utf8")) as Snapshot<SpreadGridFile>;
    const g = s.valor;
    expect(g.corners_lonlat).toHaveLength((g.nx + 1) * (g.ny + 1) * 2);
    const c = spreadCellGeom(g, 1, 2);
    expect(c.id).toBe("G001_002");
    expect(c.centerUtm).toEqual([247125 + 2.5 * 375, 6357750 - 1.5 * 375]);
    expect(c.ring).toHaveLength(5);
    expect(c.ring[0]).toEqual(c.ring[4]);
    // NO al oeste del NE; fila 0 al norte
    expect(c.ring[0]![0]).toBeLessThan(c.ring[1]![0]);
    expect(c.ring[0]![1]).toBeGreaterThan(c.ring[3]![1]);
    expect(() => spreadCellGeom(g, g.ny, 0)).toThrow(RangeError);
    expect(spreadCellId(121, 140)).toBe("G121_140");
  });
});
