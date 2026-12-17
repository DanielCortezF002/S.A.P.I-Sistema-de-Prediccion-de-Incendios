import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import type { Manifest, Snapshot } from "../../shared/schemas/types.ts";
import {
  validateEvidence,
  validateLedger,
  validateManifest,
  validateSnapshot,
  validateSnapshotDeep,
  validateSpreadContract,
  validateSpreadLayer,
} from "../../shared/schemas/validate.ts";
import { checkData } from "../../tools/check-data.ts";

const manifest = JSON.parse(readFileSync("data/MANIFEST.json", "utf8")) as Manifest;
const read = (p: string) => JSON.parse(readFileSync(p, "utf8")) as Snapshot;

describe("esquemas validan los datos del repo", () => {
  test("MANIFEST cumple manifest.schema.json", () => {
    expect(validateManifest(manifest).errors).toEqual([]);
  });

  test.each(manifest.snapshots.map((s) => [s.archivo]))("snapshot %s cumple snapshot + contrato", (archivo) => {
    expect(validateSnapshotDeep(read(archivo)).errors).toEqual([]);
  });

  test.each(manifest.evidencias.map((e) => [e.id, e]))("evidencia %s cumple evidence.schema.json", (_id, e) => {
    expect(validateEvidence(e).errors).toEqual([]);
  });

  test("ledger cumple ledger.schema.json", () => {
    expect(validateLedger(JSON.parse(readFileSync("data/ledger.json", "utf8"))).errors).toEqual([]);
  });

  test("check:data pasa sobre el repo", () => {
    expect(checkData()).toEqual([]);
  });
});

describe("reglas de rechazo", () => {
  const base = read("data/snapshots/risk/sapi-risk-cells.json");

  test("snapshot sin fuente → inválido", () => {
    const { fuente: _f, ...sinFuente } = base;
    const r = validateSnapshot(sinFuente);
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain("fuente");
  });

  test("clase fuera del enum → inválido", () => {
    expect(validateSnapshot({ ...base, clase: "estimado" }).ok).toBe(false);
  });

  test("sha_origen debe ser commit de 40 hex o 'no-versionado'", () => {
    expect(validateSnapshot({ ...base, fuente: { ...base.fuente, sha_origen: "main" } }).ok).toBe(false);
  });

  test("contrato sapi-risk-cells con 49 celdas → inválido", () => {
    const v = base.valor as { cells: unknown[] };
    expect(validateSnapshotDeep({ ...base, valor: { ...v, cells: v.cells.slice(1) } }).ok).toBe(false);
  });

  test("columna posterior al evento fuera de validacion_posterior → inválido", () => {
    const layer = (read("data/snapshots/spread-fixture/spread-fixture-layer.json").valor as Record<string, unknown>);
    expect(validateSpreadLayer(layer).ok).toBe(true);
    for (const id of ["s2_dnbr", "s2_nbr_post_20240212", "ems_frac_quemada_VALIDACION"]) {
      expect(validateSpreadLayer({ ...layer, id, capa: "pre_incendio" }).ok).toBe(false);
      expect(validateSpreadLayer({ ...layer, id, capa: "validacion_posterior" }).ok).toBe(true);
    }
  });

  test("sapi-spread-grid.schema.json coincide con sapi_spread_grid_contract.json de ML-03", () => {
    const c = JSON.parse(readFileSync("tests/fixtures/ml03-sintetico/sapi_spread_grid_contract.json", "utf8")) as Record<string, unknown>;
    expect(validateSpreadContract(c).errors).toEqual([]);
    expect(validateSpreadContract({ ...c, crs: "EPSG:4326" }).ok).toBe(false);
  });
});

describe("check:data falla el build ante datos sin fuente", () => {
  const dir = mkdtempSync(join(tmpdir(), "sapi-check-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  cpSync("data", join(dir, "data"), { recursive: true });
  cpSync("evidence", join(dir, "evidence"), { recursive: true });

  test("quitar `fuente` de un snapshot hace fallar check:data", () => {
    const p = join(dir, "data/snapshots/modelo-d/metadata.json");
    const s = JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>;
    delete s.fuente;
    writeFileSync(p, JSON.stringify(s));
    const problems = checkData(dir);
    expect(problems.some((x) => x.includes("fuente"))).toBe(true);
  });

  test("un snapshot no registrado en MANIFEST hace fallar check:data", () => {
    writeFileSync(join(dir, "data/snapshots/extra.json"), JSON.stringify({ id: "extra" }));
    expect(checkData(dir).some((x) => x.includes("no está registrado"))).toBe(true);
  });
});
