/**
 * Verificación de integridad (C7 de DEF-02 y DEF-00 §5.4.5), SOLO LECTURA.
 *
 * Para cada archivo de data/integrity.json compara el sha256 del blob en
 * (a) el SHA de origen registrado y (b) la referencia viva (por defecto
 * `main`) del repo académico, obtenidos con `git show` (sin checkout).
 * Además comprueba que el snapshot sapi-risk-cells registre el mismo
 * sha256 de grid.py. Falla (exit 1) ante cualquier diferencia.
 *
 * Si el repo académico no está disponible (p. ej. runner de CI) emite un
 * aviso y termina con exit 0, salvo que se pase --strict.
 *
 *   npm run integrity                    # repo en SAPI_ACADEMIC_REPO o C:/Proyecto SAPI/SAPI
 *   npm run integrity -- --strict --ref main
 *   npm run integrity -- --record        # solo imprime los valores actuales (no escribe)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ROOT, ReadOnlyGit, academicRepoPath, sha256 } from "../lib/util.ts";

export interface IntegrityFile {
  ruta: string;
  sha256: string;
  bytes: number;
  nota?: string;
}
export interface IntegrityRecord {
  version: string;
  repo: string;
  sha_origen: string;
  ref_vigilada: string;
  archivos: IntegrityFile[];
}

export function loadIntegrity(): IntegrityRecord {
  return JSON.parse(readFileSync(join(ROOT, "data/integrity.json"), "utf8")) as IntegrityRecord;
}

/** C7 sin repo: el sha256 de grid.py del snapshot = el registrado. */
export function checkSnapshotGridHash(rec: IntegrityRecord): string | null {
  const snap = JSON.parse(readFileSync(join(ROOT, "data/snapshots/risk/sapi-risk-cells.json"), "utf8")) as {
    sha256: string;
    fuente: { sha_origen: string };
    valor: { source: { sha256: string; repo_head: string } };
  };
  const grid = rec.archivos.find((a) => a.ruta === "src/geo/grid.py");
  if (!grid) return "data/integrity.json no registra src/geo/grid.py";
  if (snap.sha256 !== grid.sha256 || snap.valor.source.sha256 !== grid.sha256) {
    return `sha256 de grid.py en el snapshot (${snap.sha256}) ≠ registrado (${grid.sha256})`;
  }
  if (snap.fuente.sha_origen !== rec.sha_origen || snap.valor.source.repo_head !== rec.sha_origen) {
    return `SHA de origen del snapshot (${snap.fuente.sha_origen}) ≠ registrado (${rec.sha_origen})`;
  }
  return null;
}

function main(): number {
  const { values } = parseArgs({
    options: {
      strict: { type: "boolean", default: false },
      ref: { type: "string" },
      record: { type: "boolean", default: false },
    },
  });
  const rec = loadIntegrity();
  const problems: string[] = [];

  const snapErr = checkSnapshotGridHash(rec);
  if (snapErr) problems.push(`C7 ${snapErr}`);
  else console.log("C7 snapshot sapi-risk-cells: sha256 de grid.py = registrado ✔");

  const git = new ReadOnlyGit(academicRepoPath());
  if (!git.available()) {
    const msg = `repo académico no disponible en ${git.repo}: verificación contra git OMITIDA`;
    if (values.strict) problems.push(msg);
    else console.log(`::warning title=integrity::${msg}`);
  } else {
    const ref = values.ref ?? rec.ref_vigilada;
    const origin = git.resolveCommit(rec.sha_origen);
    const live = git.resolveCommit(ref);
    console.log(`repo ${git.repo} · origen ${origin} · ${ref} = ${live}`);
    for (const f of rec.archivos) {
      for (const [label, commit] of [
        ["origen", origin],
        [ref, live],
      ] as const) {
        let actual: string;
        let bytes: number;
        try {
          const b = git.showBlob(commit, f.ruta);
          actual = sha256(b);
          bytes = b.length;
        } catch {
          problems.push(`${f.ruta} no existe en ${label} (${commit.slice(0, 7)})`);
          continue;
        }
        if (values.record) console.log(`  ${f.ruta} @${label}: ${actual} (${bytes} B)`);
        if (actual !== f.sha256 || bytes !== f.bytes) {
          problems.push(`${f.ruta} @${label}: ${actual} (${bytes} B) ≠ registrado ${f.sha256} (${f.bytes} B)`);
        } else {
          console.log(`  ✔ ${f.ruta} @${label} ${actual.slice(0, 16)}… (${bytes} B)`);
        }
      }
    }
  }

  if (problems.length > 0) {
    console.error(`INTEGRIDAD FALLIDA (${problems.length}):\n  ${problems.join("\n  ")}`);
    return 1;
  }
  console.log("integridad OK");
  return 0;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("tools/integrity/verify.ts")) {
  process.exitCode = main();
}
