/**
 * tools/import — importación de SOLO LECTURA hacia data/snapshots/ y evidence/.
 *
 * - Repo académico: solo `git rev-parse` y `git show <sha>:<ruta>` (nunca
 *   checkout, stash ni fetch). SHA fijo en tools/import/config.json.
 * - DEF-02 (OUTBOX de coordinación): se copian como insumos byte a byte,
 *   registrando su sha256.
 * - Spread (ML-03): solo se convierte a una carpeta temporal fuera de
 *   data/snapshots/ (--spread-in/--spread-out); los datos ML siguen
 *   pendientes de ML-05. En data/snapshots/ solo hay un fixture SINTÉTICO.
 *
 * Determinista: mismo SHA + mismos insumos → mismos bytes (sin marcas de tiempo).
 *
 * Uso:
 *   npm run import                       # usa config.json
 *   npm run import -- --sha <sha> --repo <ruta>
 *   npm run import -- --dashboard-only  # actualiza solo el relevo y MANIFEST
 *   npm run import -- --spread-in "C:/SAPI-COORDINACION/OUTBOX/ML-03-SNAPSHOT-GEO-DEF02" --spread-out tmp/spread-import
 *   npm run import -- --allow-overwrite-verified  # opt-in: reemplaza snapshots ya verificados
 *
 * Guarda por defecto: si un snapshot coincide con su hash de data/MANIFEST.json,
 * el import no lo sobrescribe (rechaza si cambiaría el contenido; no reescribe si
 * es idéntico). Ver docs/import-guard.md.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import type { Evidence, Manifest, ManifestSnapshotEntry, Snapshot, Fuente, RiskCellsContract } from "../../shared/schemas/types.ts";
import { validateEvidence, validateManifest, validateSnapshotDeep } from "../../shared/schemas/validate.ts";
import { ROOT, ReadOnlyGit, sha256, stableJson, writeFileEnsured, academicRepoPath } from "../lib/util.ts";
import { diffCells, parseGridConstants, riskContract } from "./risk.ts";
import { dashboardSnapshots } from "./dashboard.ts";
import { syntheticSpread } from "./synthetic-spread.ts";
import {
  DASHBOARD_SOURCES,
  assertBlobSha,
  buildExperiment,
  buildLstm,
  buildMegaevento,
  buildRanking,
  buildStation,
  buildXgboost,
  type DashboardSourceKey,
} from "./dashboard.ts";
import {
  buildGridFile,
  csvToLayers,
  geojsonToSnapshot,
  readSpreadContract,
  stepsCsvToLayers,
  verifySha256Sums,
} from "./spread.ts";

interface Config {
  repo_label: string;
  sha: string;
  def02_dir: string;
}

const MODEL_D_ROTULO = "Prototipo exploratorio; ranking relativo, no probabilidad calibrada.";

function log(s: string): void {
  process.stdout.write(s + "\n");
}

function rel(p: string): string {
  return relative(ROOT, p).split(sep).join("/");
}

function writeSnapshot(path: string, s: Snapshot): ManifestSnapshotEntry {
  const v = validateSnapshotDeep(s);
  if (!v.ok) throw new Error(`snapshot ${s.id} inválido: ${v.errors.join("; ")}`);
  const text = stableJson(s);
  const archivo = rel(path);
  const newSha = sha256(text);
  const previousSha = existsSync(path) ? sha256(readFileSync(path)) : undefined;
  const verified = verifiedSnapshots.get(archivo);
  const decision = snapshotWriteDecision({
    previousSha,
    verifiedSha: verified?.sha256_archivo,
    newSha,
    allowOverwriteVerified,
  });
  if (decision === "reject") {
    throw new Error(
      `rechazado: ${archivo} está verificado en data/MANIFEST.json y el import cambiaría su contenido. ` +
        `Usa --allow-overwrite-verified solo si es intencional.`,
    );
  }
  if (decision === "skip") {
    log(`sin cambios: ${archivo} conserva su contenido verificado`);
    return verified!;
  }
  writeFileEnsured(path, text);
  return {
    id: s.id,
    archivo,
    sha256_archivo: newSha,
    clase: s.clase,
    fuente: s.fuente,
    sha256: s.sha256,
    ...(s.contrato ? { contrato: s.contrato } : {}),
  };
}

/** Entradas del MANIFEST vigente, por ruta relativa, para protegerlas de sobrescritura. */
let verifiedSnapshots = new Map<string, ManifestSnapshotEntry>();
/** Opt-in explícito para reemplazar un snapshot ya verificado. */
let allowOverwriteVerified = false;

/**
 * Decide si un snapshot puede escribirse. Un archivo que coincide con su hash del
 * MANIFEST está "verificado": si el import produciría bytes distintos, se rechaza
 * salvo opt-in; si produciría los mismos bytes, no se reescribe.
 */
export function snapshotWriteDecision(input: {
  previousSha: string | undefined;
  verifiedSha: string | undefined;
  newSha: string;
  allowOverwriteVerified: boolean;
}): "write" | "skip" | "reject" {
  const { previousSha, verifiedSha, newSha, allowOverwriteVerified } = input;
  if (verifiedSha !== undefined && previousSha === verifiedSha) {
    if (newSha === verifiedSha) return "skip";
    if (!allowOverwriteVerified) return "reject";
  }
  return "write";
}

function writeManifest(manifest: Manifest): void {
  const mv = validateManifest(manifest);
  if (!mv.ok) throw new Error(`MANIFEST inválido: ${mv.errors.join("; ")}`);
  writeFileEnsured(join(ROOT, "data/MANIFEST.json"), stableJson(manifest));
  log(`MANIFEST: ${manifest.snapshots.length} snapshots, ${manifest.evidencias.length} evidencias`);
}

function copyEvidence(
  src: string,
  dest: string,
  meta: Omit<Evidence, "ruta" | "sha256" | "bytes">,
): Evidence {
  writeFileEnsured(dest, readFileSync(src));
  const bytes = readFileSync(dest);
  const e: Evidence = { ...meta, ruta: rel(dest), sha256: sha256(bytes), bytes: bytes.length };
  const v = validateEvidence(e);
  if (!v.ok) throw new Error(`evidencia ${meta.id} inválida: ${v.errors.join("; ")}`);
  return e;
}

function main(): number {
  const { values } = parseArgs({
    options: {
      repo: { type: "string" },
      sha: { type: "string" },
      def02: { type: "string" },
      "dashboard-only": { type: "boolean" },
      "spread-in": { type: "string" },
      "spread-out": { type: "string" },
      "allow-overwrite-verified": { type: "boolean" },
    },
  });
  const cfg = JSON.parse(readFileSync(join(ROOT, "tools/import/config.json"), "utf8")) as Config;
  allowOverwriteVerified = values["allow-overwrite-verified"] === true;
  const currentManifestPath = join(ROOT, "data/MANIFEST.json");
  if (existsSync(currentManifestPath)) {
    const currentManifest = JSON.parse(readFileSync(currentManifestPath, "utf8")) as Manifest;
    verifiedSnapshots = new Map(currentManifest.snapshots.map((e) => [e.archivo, e]));
  }

  if (values["spread-in"]) return importSpread(values["spread-in"], values["spread-out"] ?? "tmp/spread-import");

  const git = new ReadOnlyGit(values.repo ?? academicRepoPath());
  if (!git.available()) {
    log(`ERROR: repo académico no disponible en ${git.repo}`);
    return 2;
  }
  const sha = git.resolveCommit(values.sha ?? cfg.sha);
  log(`repo académico: ${git.repo} @ ${sha} (solo lectura: git show)`);
  if (values["dashboard-only"] && sha !== cfg.sha) {
    throw new Error("--dashboard-only utiliza solo el commit académico fijado en config.json");
  }
  const dashboard = dashboardSnapshots(git);
  if (values["dashboard-only"]) {
    const manifest = JSON.parse(readFileSync(join(ROOT, "data/MANIFEST.json"), "utf8")) as Manifest;
    const imported = new Set(dashboard.map(({ snapshot }) => snapshot.id));
    const retained = manifest.snapshots.filter((entry) => !imported.has(entry.id));
    manifest.snapshots = [...retained, ...dashboard.map(({ archivo, snapshot }) => writeSnapshot(join(ROOT, archivo), snapshot))];
    writeManifest(manifest);
    return 0;
  }
  const fuente = (ruta: string): Fuente => ({ repo: cfg.repo_label, ruta, sha_origen: sha });

  const snapshots: ManifestSnapshotEntry[] = [];
  const evidencias: Evidence[] = [];

  // 1. Geometría de celdas desde src/geo/grid.py
  const gridBytes = git.showBlob(sha, "src/geo/grid.py");
  const gridSha = sha256(gridBytes);
  const constants = parseGridConstants(gridBytes.toString("utf8"));
  const contract = riskContract(constants, sha, gridSha);
  log(`grid.py sha256 ${gridSha} · constantes ${JSON.stringify(constants)}`);

  // 1b. Contraste con el borrador DEF-02 (insumo, no fuente de verdad)
  const def02 = values.def02 ?? cfg.def02_dir;
  const draftPath = join(def02, "sapi_risk_cells_v1.json");
  const draft = JSON.parse(readFileSync(draftPath, "utf8")) as RiskCellsContract;
  const diffs = diffCells(contract.cells, draft.cells);
  if (diffs.length > 0) {
    log(`ERROR: la geometría difiere del borrador DEF-02:\n  ${diffs.join("\n  ")}`);
    return 3;
  }
  log("geometría = borrador DEF-02 (50/50 celdas idénticas)");

  snapshots.push(
    writeSnapshot(join(ROOT, "data/snapshots/risk/sapi-risk-cells.json"), {
      id: "sapi-risk-cells",
      titulo: "Grilla SAPI Risk: 50 celdas (contrato v1.0.0)",
      clase: "real",
      fuente: fuente("src/geo/grid.py"),
      sha256: gridSha,
      contrato: "sapi-risk-cells@1.0.0",
      nota: "Geometría de análisis del sistema académico; no contiene resultados de modelo.",
      valor: contract,
    }),
  );

  // 2. Metadatos del Modelo D (evidencia + snapshot)
  const metaPath = "models/prototype_model_d_metadata.json";
  const metaBytes = git.showBlob(sha, metaPath);
  const metaSha = sha256(metaBytes);
  const metaDest = join(ROOT, "evidence/academico", metaPath);
  writeFileEnsured(metaDest, metaBytes);
  evidencias.push({
    id: "modelo-d-metadata",
    titulo: "Metadatos del Modelo D (prototype_model_d_metadata.json)",
    ruta: rel(metaDest),
    sha256: metaSha,
    bytes: metaBytes.length,
    tipo: "json",
    clase: "real",
    fuente: fuente(metaPath),
    rotulo: MODEL_D_ROTULO,
  });
  snapshots.push(
    writeSnapshot(join(ROOT, "data/snapshots/modelo-d/metadata.json"), {
      id: "modelo-d-metadata",
      titulo: "Modelo D: metadatos del artefacto congelado",
      clase: "real",
      fuente: fuente(metaPath),
      sha256: metaSha,
      contrato: "prototype-model-d-metadata@1.0.0",
      rotulo: MODEL_D_ROTULO,
      nota: "Metadatos del artefacto, no resultados. El modelo no se ejecuta ni se reentrena en esta plataforma.",
      valor: JSON.parse(metaBytes.toString("utf8")) as unknown,
    }),
  );

  // 2b. Snapshots del dashboard y laboratorio (DEF-02-IMPL-F1 §1–6).
  //     Primero se verifican los 6 sha256 de blob; si uno no coincide, se aborta sin escribir.
  const blobs = {} as Record<DashboardSourceKey, Buffer>;
  for (const key of Object.keys(DASHBOARD_SOURCES) as DashboardSourceKey[]) {
    const b = git.showBlob(sha, DASHBOARD_SOURCES[key].ruta);
    assertBlobSha(key, b);
    blobs[key] = b;
    log(`✔ sha256 ${DASHBOARD_SOURCES[key].ruta} = ${DASHBOARD_SOURCES[key].sha256.slice(0, 16)}…`);
  }
  const ranking = buildRanking(blobs.ranking, fuente);
  const dashboardSnaps: Array<[string, Snapshot]> = [
    ["data/snapshots/modelo-d/ranking-t.json", ranking],
    ["data/snapshots/meteo/estacion-330007-t.json", buildStation(blobs.station, fuente, ranking.valor.forecast_time)],
    ["data/snapshots/laboratorio/experiment-abcd-h6.json", buildExperiment(blobs.experiment, fuente)],
    ["data/snapshots/laboratorio/lstm-viabilidad.json", buildLstm(blobs.lstm, fuente)],
    ["data/snapshots/laboratorio/metrics-xgboost.json", buildXgboost(blobs.xgboost, fuente)],
    ["data/snapshots/laboratorio/megaevento-2024-02-03.json", buildMegaevento(blobs.megaevento, fuente)],
  ];
  for (const [path, s] of dashboardSnaps) snapshots.push(writeSnapshot(join(ROOT, path), s));

  // 3. Insumos DEF-02 (copias byte a byte con sha256)
  const def02Fuente = (f: string): Fuente => ({
    repo: "SAPI-COORDINACION/OUTBOX",
    ruta: `DEF-02-GEO/${f}`,
    sha_origen: "no-versionado",
  });
  const def02Files: Array<[string, Evidence["tipo"], string]> = [
    ["sapi_risk_cells_v1.json", "json", "Borrador DEF-02 del contrato de 50 celdas (JSON)"],
    ["sapi_risk_cells_v1.geojson", "geojson", "Borrador DEF-02 del contrato de 50 celdas (GeoJSON)"],
    ["verify_grid_contract.py", "python", "Script DEF-02 de verificación independiente de la grilla"],
    ["verify_grid_contract.txt", "texto", "Salida de verify_grid_contract.py (DEF-02)"],
  ];
  for (const [f, tipo, titulo] of def02Files) {
    evidencias.push(
      copyEvidence(join(def02, f), join(ROOT, "evidence/def02-geo", f), {
        id: `def02-${f.replace(/[_.]/g, "-")}`,
        titulo,
        tipo,
        clase: "real",
        fuente: def02Fuente(f),
        nota: "Insumo de DEF-02 copiado sin modificar.",
      }),
    );
  }

  // 4. Fixture sintético de Spread (formato), clase simulado
  for (const s of syntheticSpread()) {
    snapshots.push(writeSnapshot(join(ROOT, "data/snapshots/spread-fixture", `${s.id}.json`), s));
  }

  // 5. Relevo del dashboard, con blobs fijados independientemente de --sha.
  for (const { archivo, snapshot } of dashboard) {
    snapshots.push(writeSnapshot(join(ROOT, archivo), snapshot));
  }

  // La lectura DMC se importa desde el snapshot de Release ya versionado.
  // Se reemplaza la entrada previa (misma ruta) en vez de duplicarla: el
  // manifiesto tenía dos entradas idénticas de estacion-330007-t y la vista de
  // evidencias renderizaba dos secciones con el mismo id.
  const stationPath = join(ROOT, "data/snapshots/meteo/estacion-330007-t.json");
  const stationArchivo = rel(stationPath);
  const stationEntry = writeSnapshot(stationPath, JSON.parse(readFileSync(stationPath, "utf8")) as Snapshot);
  const stationIndex = snapshots.findIndex((entry) => entry.archivo === stationArchivo);
  if (stationIndex >= 0) snapshots[stationIndex] = stationEntry;
  else snapshots.push(stationEntry);

  // 6. MANIFEST
  const manifest: Manifest = {
    manifest: "sapi-defensa-data",
    version: "1.0.0",
    nota: "Generado por tools/import (determinista). No contiene resultados de ML-01/02/03.",
    origen: { repo: cfg.repo_label, sha, ref: values.sha ?? cfg.sha },
    snapshots,
    evidencias,
  };
  writeManifest(manifest);
  return 0;
}

/** Conversión ML-03 → formato app, fuera de data/snapshots/ (pendiente de ML-05). */
function importSpread(inDir: string, outDir: string): number {
  const out = resolve(ROOT, outDir);
  if (out.startsWith(resolve(ROOT, "data"))) {
    log("ERROR: los datos de Spread de ML-03 no se escriben en data/ hasta que ML-05 los apruebe.");
    return 4;
  }
  const sums = verifySha256Sums(inDir);
  log(`SHA256SUMS OK: ${sums.length} archivos`);
  const shaOf = new Map(sums.map((e) => [e.file, e.sha256]));
  const ml03 = JSON.parse(readFileSync(join(inDir, "MANIFEST.json"), "utf8")) as {
    capas: Record<string, { clase: string; clase_temporal?: string }>;
  };
  const contract = readSpreadContract(inDir);
  const grid = buildGridFile(contract);
  writeFileEnsured(join(out, "grid.json"), stableJson(grid));
  const fuente = (f: string): Fuente => ({ repo: "SAPI-COORDINACION/OUTBOX", ruta: `ML-03-SNAPSHOT-GEO-DEF02/${f}`, sha_origen: "no-versionado" });
  const capaOf: Record<string, "pre_incendio" | "dinamica_causal" | "validacion_posterior"> = {
    PRE_INCENDIO: "pre_incendio",
    DINAMICA_CAUSAL: "dinamica_causal",
    VALIDACION_POSTERIOR: "validacion_posterior",
  };
  let n = 0;
  for (const f of readdirSync(inDir).sort()) {
    const meta = ml03.capas[f];
    const sha = shaOf.get(f);
    if (!meta || !sha) continue;
    const text = readFileSync(join(inDir, f), "utf8");
    const clase = meta.clase as Snapshot["clase"];
    if (f.endsWith(".csv") && meta.clase_temporal) {
      const capa = capaOf[meta.clase_temporal];
      if (!capa) throw new Error(`clase_temporal desconocida en ${f}: ${meta.clase_temporal}`);
      const layers =
        capa === "dinamica_causal"
          ? stepsCsvToLayers(text, contract, { clase, fuente: fuente(f), sha256: sha, capa })
          : csvToLayers(text, contract, { clase, fuente: fuente(f), sha256: sha, capa });
      for (const l of layers) {
        const name = `${f.replace(/\.csv$/, "")}__${l.id.replace(/[^A-Za-z0-9_-]/g, "_")}.json`;
        writeFileEnsured(join(out, "layers", name), stableJson(l));
        n++;
      }
    } else if (f.endsWith(".geojson")) {
      const s = geojsonToSnapshot(text, f.replace(/\.geojson$/, ""), clase, fuente(f), sha);
      writeFileEnsured(join(out, "observations", f.replace(/\.geojson$/, ".json")), stableJson(s));
      n++;
    }
  }
  log(`Spread convertido en ${rel(out)}: grid.json + ${n} archivos (NO incorporado a data/snapshots/)`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(ROOT, "tools/import/import.ts")) {
  process.exitCode = main();
}

// Exportado para pruebas
export { importSpread };
