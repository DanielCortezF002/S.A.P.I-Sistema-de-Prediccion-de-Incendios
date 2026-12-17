/** C7 (DEF-02 §2): el hash de grid.py registrado en el snapshot = el del repo en el commit de origen. */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ReadOnlyGit, academicRepoPath, sha256 } from "../../tools/lib/util.ts";
import { checkSnapshotGridHash, loadIntegrity } from "../../tools/integrity/verify.ts";

const rec = loadIntegrity();
const git = new ReadOnlyGit(academicRepoPath());
const repoAvailable = git.available();

describe("C7 · integridad", () => {
  test("snapshot sapi-risk-cells registra el mismo sha256 de grid.py y SHA de origen que data/integrity.json", () => {
    expect(checkSnapshotGridHash(rec)).toBeNull();
  });

  test("el Modelo D y grid.py están registrados", () => {
    expect(rec.archivos.map((a) => a.ruta).sort()).toEqual([
      "models/prototype_model_d.pkl",
      "models/prototype_model_d_metadata.json",
      "src/geo/grid.py",
    ]);
  });

  test("la copia de evidencia de los metadatos del Modelo D coincide con el registro", () => {
    const meta = rec.archivos.find((a) => a.ruta === "models/prototype_model_d_metadata.json")!;
    expect(sha256(readFileSync("evidence/academico/models/prototype_model_d_metadata.json"))).toBe(meta.sha256);
  });

  test.skipIf(!repoAvailable)("repo académico (git show): hashes en el commit de origen y en la referencia vigilada", () => {
    for (const ref of [rec.sha_origen, rec.ref_vigilada]) {
      const commit = git.resolveCommit(ref);
      for (const f of rec.archivos) {
        const b = git.showBlob(commit, f.ruta);
        expect({ ruta: f.ruta, ref, sha256: sha256(b), bytes: b.length }).toEqual({ ruta: f.ruta, ref, sha256: f.sha256, bytes: f.bytes });
      }
    }
  });
});
