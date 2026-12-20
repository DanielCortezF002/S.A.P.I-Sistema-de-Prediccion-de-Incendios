import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { decodeValues } from "../../shared/geo/raster.ts";
import type { Fuente } from "../../shared/schemas/types.ts";
import { validateSpreadGrid } from "../../shared/schemas/validate.ts";
import { ReadOnlyGit } from "../../tools/lib/util.ts";
import { parseGridConstants } from "../../tools/import/risk.ts";
import {
  buildGridFile,
  csvToLayers,
  geojsonToSnapshot,
  parseCsv,
  readSpreadContract,
  stepsCsvToLayers,
  verifySha256Sums,
} from "../../tools/import/spread.ts";

const FX = "tests/fixtures/ml03-sintetico";
const fuente: Fuente = { repo: "fixture", ruta: FX, sha_origen: "no-versionado" };
const SHA = "0".repeat(64);
const contract = readSpreadContract(FX);

describe("tools/import: solo lectura", () => {
  test("ReadOnlyGit rechaza cualquier subcomando que no sea rev-parse/show", () => {
    const g = new ReadOnlyGit(".") as unknown as { run(a: string[]): unknown };
    for (const sub of ["checkout", "stash", "fetch", "commit", "reset"]) {
      expect(() => g.run([sub])).toThrow(/no permitido/);
    }
  });

  test("parseGridConstants lee las constantes como verify_grid_contract.py (ast)", () => {
    const src = "BASE_LON = -71.58\nBASE_LAT = -33.14\nCOLS = 10\nROWS = 5\nSTEP_LON = 0.0411\nSTEP_LAT = 0.035  # comentario\n";
    expect(parseGridConstants(src)).toEqual({ BASE_LON: -71.58, BASE_LAT: -33.14, COLS: 10, ROWS: 5, STEP_LON: 0.0411, STEP_LAT: 0.035 });
    expect(() => parseGridConstants("COLS = 10")).toThrow(/BASE_LON/);
  });
});

describe("formato ML-03 → app (fixture sintético)", () => {
  test("SHA256SUMS verificado (5 archivos)", () => {
    expect(verifySha256Sums(FX)).toHaveLength(5);
  });

  describe("SHA256SUMS alterado", () => {
    const dir = mkdtempSync(join(tmpdir(), "sapi-ml03-"));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    test("un byte cambiado → error", () => {
      cpSync(FX, dir, { recursive: true });
      writeFileSync(join(dir, "spread_pre_incendio.csv"), readFileSync(join(FX, "spread_pre_incendio.csv"), "utf8") + "G000_002,0,0,\n");
      expect(() => verifySha256Sums(dir)).toThrow(/sha256 distinto/);
    });
  });

  test("grid.json: malla (ny+1)×(nx+1) de esquinas lon/lat, válida", () => {
    const g = buildGridFile(contract);
    expect(validateSpreadGrid(g).errors).toEqual([]);
    expect(g.nx).toBe(141);
    expect(g.ny).toBe(122);
    expect(g.corners_lonlat).toHaveLength(142 * 123 * 2);
    // esquina NO de la grilla ≈ caja ML-03 [−71,7, −33,3, −71,15, −32,9]
    expect(g.corners_lonlat[0]).toBeCloseTo(-71.703, 2);
    expect(g.corners_lonlat[1]).toBeCloseTo(-32.889, 2);
  });

  test("CSV estático → capas base64 con ida y vuelta exacta (uint8) o cuantizada (uint16)", () => {
    const layers = csvToLayers(readFileSync(join(FX, "spread_pre_incendio.csv"), "utf8"), contract, {
      clase: "simulado", fuente, sha256: SHA, capa: "pre_incendio",
    });
    expect(layers.map((l) => l.id)).toEqual(["wc_frac_arbol", "elev_m", "s2_ndmi_pre_20240118"]);
    const n = contract.nx * contract.ny;
    const elev = layers[1]!;
    const v = decodeValues(elev.data, elev, n);
    expect(v[0]).toBeCloseTo(0, 6);
    expect(v[1]).toBeCloseTo(12.5, 1);
    expect(v[121 * 141 + 140]).toBeCloseTo(430, 1);
    expect(v[5]).toBeNull();
    const ndmi = layers[2]!;
    const d = decodeValues(ndmi.data, ndmi, n);
    expect(d[0]).toBeNull(); // vacío en el CSV → nodata
    expect(d[1]).toBeCloseTo(0.1, 4);
  });

  test("columnas posteriores al evento solo como validacion_posterior", () => {
    const text = readFileSync(join(FX, "spread_validacion_posterior.csv"), "utf8");
    expect(() => csvToLayers(text, contract, { clase: "simulado", fuente, sha256: SHA, capa: "pre_incendio" })).toThrow(/posterior al evento/);
    const ok = csvToLayers(text, contract, { clase: "simulado", fuente, sha256: SHA, capa: "validacion_posterior" });
    expect(ok.every((l) => l.capa === "validacion_posterior")).toBe(true);
  });

  test("CSV de pasos → una capa por paso (dinamica_causal)", () => {
    const layers = stepsCsvToLayers(readFileSync(join(FX, "spread_pasos_activos.csv"), "utf8"), contract, {
      clase: "simulado", fuente, sha256: SHA, capa: "dinamica_causal",
    });
    expect(layers.map((l) => l.t_utc)).toEqual(["2024-01-01 10:00:00+00:00", "2024-01-01 12:00:00+00:00"]);
    const v = decodeValues(layers[0]!.data, layers[0]!, contract.nx * contract.ny);
    expect(v[10 * 141 + 10]).toBe(2);
    expect(v[10 * 141 + 11]).toBe(1);
  });

  test("GeoJSON de observaciones → snapshot validado; sin clase → error", () => {
    const text = readFileSync(join(FX, "observaciones_sinteticas.geojson"), "utf8");
    const s = geojsonToSnapshot(text, "obs", "simulado", fuente, SHA, "SIMULADO · fixture");
    expect(s.contrato).toBe("observations-geojson@1.0.0");
    const bad = JSON.parse(text) as { features: Array<{ properties: Record<string, unknown> }> };
    delete bad.features[0]!.properties.clase;
    expect(() => geojsonToSnapshot(JSON.stringify(bad), "obs", "simulado", fuente, SHA)).toThrow(/inválido/);
  });

  test("parseCsv respeta comillas con comas (formato cronología ML-03)", () => {
    const { header, rows } = parseCsv('a,b\n1,"0,2,9"\n');
    expect(header).toEqual(["a", "b"]);
    expect(rows).toEqual([["1", "0,2,9"]]);
  });
});
