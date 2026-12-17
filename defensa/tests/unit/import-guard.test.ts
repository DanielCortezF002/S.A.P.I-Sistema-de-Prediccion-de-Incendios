/**
 * Guarda del importador: un snapshot verificado en data/MANIFEST.json no se
 * sobrescribe por defecto. Ver docs/import-guard.md y tools/import/import.ts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { Manifest } from "../../shared/schemas/types.ts";
import { snapshotWriteDecision } from "../../tools/import/import.ts";
import { ROOT } from "../../tools/lib/util.ts";

const VERIFIED = "a".repeat(64);
const OTHER = "b".repeat(64);

describe("guarda de sobrescritura del importador", () => {
  test("verificado + contenido distinto + sin opt-in → reject", () => {
    expect(
      snapshotWriteDecision({
        previousSha: VERIFIED,
        verifiedSha: VERIFIED,
        newSha: OTHER,
        allowOverwriteVerified: false,
      }),
    ).toBe("reject");
  });

  test("verificado + contenido distinto + opt-in → write", () => {
    expect(
      snapshotWriteDecision({
        previousSha: VERIFIED,
        verifiedSha: VERIFIED,
        newSha: OTHER,
        allowOverwriteVerified: true,
      }),
    ).toBe("write");
  });

  test("verificado + contenido idéntico → skip (no reescribe)", () => {
    expect(
      snapshotWriteDecision({
        previousSha: VERIFIED,
        verifiedSha: VERIFIED,
        newSha: VERIFIED,
        allowOverwriteVerified: false,
      }),
    ).toBe("skip");
  });

  test("archivo que no coincide con el MANIFEST → write", () => {
    expect(
      snapshotWriteDecision({
        previousSha: OTHER,
        verifiedSha: VERIFIED,
        newSha: "c".repeat(64),
        allowOverwriteVerified: false,
      }),
    ).toBe("write");
    expect(
      snapshotWriteDecision({
        previousSha: undefined,
        verifiedSha: VERIFIED,
        newSha: OTHER,
        allowOverwriteVerified: false,
      }),
    ).toBe("write");
  });

  test("MANIFEST real: sin ids ni archivos duplicados", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "data/MANIFEST.json"), "utf8")) as Manifest;
    const ids = manifest.snapshots.map((e) => e.id);
    const archivos = manifest.snapshots.map((e) => e.archivo);
    expect(ids.length).toBe(new Set(ids).size);
    expect(archivos.length).toBe(new Set(archivos).size);
  });

  test("MANIFEST real: todo snapshot verificado rechaza un cambio y se salta si es idéntico", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "data/MANIFEST.json"), "utf8")) as Manifest;
    expect(manifest.snapshots.length).toBeGreaterThan(0);
    for (const entry of manifest.snapshots) {
      expect(
        snapshotWriteDecision({
          previousSha: entry.sha256_archivo,
          verifiedSha: entry.sha256_archivo,
          newSha: "f".repeat(64),
          allowOverwriteVerified: false,
        }),
        entry.archivo,
      ).toBe("reject");
      expect(
        snapshotWriteDecision({
          previousSha: entry.sha256_archivo,
          verifiedSha: entry.sha256_archivo,
          newSha: entry.sha256_archivo,
          allowOverwriteVerified: false,
        }),
        entry.archivo,
      ).toBe("skip");
    }
  });
});
