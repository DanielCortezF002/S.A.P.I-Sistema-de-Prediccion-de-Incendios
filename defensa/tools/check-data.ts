/**
 * npm run check:data — puerta de datos previa al build (prebuild).
 *
 * Falla si: un snapshot no tiene `fuente` o no cumple su contrato; un archivo
 * de data/snapshots/ no está en MANIFEST; un sha256 no coincide; una
 * evidencia falta o cambió; el ledger es inconsistente; un snapshot proviene
 * de resultados ML-01/02/03; falta un rótulo obligatorio.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Ledger, Manifest, Snapshot } from "../shared/schemas/types.ts";
import { validateLedger, validateManifest, validateSnapshotDeep } from "../shared/schemas/validate.ts";
import { ROOT, sha256 } from "./lib/util.ts";

const MODEL_D_REQUIRED = [/ranking relativo/i, /no (una )?probabilidad calibrada/i];
const ML_RESULTS = /\bML-0[123]\b|\bml0[123]_/i;
export const LSTM_FORBIDDEN = /\bLSTM\b[^.]{0,60}\b(entrenada|validada)\b/i;

const FORBIDDEN_KEYS = new Set<string>(["_valores_historicos_fabricados_no_usar"]);
const NEEDS_DECISION_T = new Set(["sapi-ranking-t", "station-t"]);

/** Rutas de claves prohibidas en cualquier nivel del objeto. */
export function findForbiddenKeys(v: unknown, path = ""): string[] {
  if (Array.isArray(v)) return v.flatMap((x, i) => findForbiddenKeys(x, `${path}[${i}]`));
  if (v === null || typeof v !== "object") return [];
  return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => [
    ...(FORBIDDEN_KEYS.has(k) ? [`${path}/${k}`] : []),
    ...findForbiddenKeys(x, `${path}/${k}`),
  ]);
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const relPath = (root: string, p: string) => relative(root, p).split(sep).join("/");

export function checkData(root: string = ROOT): string[] {
  const problems: string[] = [];
  const manifestPath = join(root, "data/MANIFEST.json");
  if (!existsSync(manifestPath)) return ["falta data/MANIFEST.json"];
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
  const mv = validateManifest(manifest);
  if (!mv.ok) problems.push(...mv.errors.map((e) => `MANIFEST ${e}`));

  const listed = new Set<string>();
  for (const entry of manifest.snapshots ?? []) {
    listed.add(entry.archivo);
    const p = join(root, entry.archivo);
    if (!existsSync(p)) {
      problems.push(`${entry.archivo}: no existe`);
      continue;
    }
    const bytes = readFileSync(p);
    if (sha256(bytes) !== entry.sha256_archivo) problems.push(`${entry.archivo}: sha256 distinto al de MANIFEST`);
  }

  // Todo archivo de data/snapshots/ debe estar en MANIFEST y llevar fuente.
  for (const p of walk(join(root, "data/snapshots"))) {
    const r = relPath(root, p);
    if (!r.endsWith(".json")) {
      problems.push(`${r}: solo se admiten snapshots .json`);
      continue;
    }
    if (!listed.has(r)) problems.push(`${r}: no está registrado en data/MANIFEST.json`);
    let snap: Snapshot;
    try {
      snap = JSON.parse(readFileSync(p, "utf8")) as Snapshot;
    } catch (e) {
      problems.push(`${r}: JSON inválido (${(e as Error).message})`);
      continue;
    }
    const v = validateSnapshotDeep(snap);
    if (!v.ok) problems.push(...v.errors.map((e) => `${r}: ${e}`));
    if (!snap || typeof snap !== "object" || !("fuente" in snap) || !snap.fuente) {
      problems.push(`${r}: snapshot sin fuente`);
      continue;
    }
    const entry = manifest.snapshots?.find((s) => s.archivo === r);
    if (entry && (entry.id !== snap.id || entry.clase !== snap.clase || entry.sha256 !== snap.sha256 ||
      JSON.stringify(entry.fuente) !== JSON.stringify(snap.fuente))) {
      problems.push(`${r}: id/clase/fuente/sha256 no coinciden con MANIFEST`);
    }
    if (ML_RESULTS.test(`${snap.fuente.repo} ${snap.fuente.ruta}`)) {
      problems.push(`${r}: proviene de ML-01/02/03; resultados ML pendientes de ML-05, no se admiten en snapshots`);
    }
    if (snap.contrato?.startsWith("prototype-model-d-metadata")) {
      if (!snap.rotulo || !MODEL_D_REQUIRED.every((re) => re.test(snap.rotulo ?? ""))) {
        problems.push(`${r}: falta el rótulo del Modelo D ("ranking relativo, no probabilidad calibrada")`);
      }
    }
    if (snap.clase === "simulado" && !/SIMULAD/i.test(snap.rotulo ?? "")) {
      problems.push(`${r}: clase simulado sin rótulo SIMULADO`);
    }
    if (LSTM_FORBIDDEN.test(JSON.stringify(snap))) problems.push(`${r}: describe la LSTM como entrenada/validada`);
    for (const k of findForbiddenKeys(snap)) problems.push(`${r}: clave prohibida ${k}`);
    const contrato = snap.contrato?.split("@")[0] ?? "";
    if (NEEDS_DECISION_T.has(contrato) && !("decision_t" in snap)) {
      problems.push(`${r}: el contrato ${contrato} exige decision_t (instante T documentado)`);
    }
    if (contrato === "sapi-ranking-t" && !/no probabilidad calibrada/i.test(snap.rotulo ?? "")) {
      problems.push(`${r}: el ranking exige el rótulo "score relativo, no probabilidad calibrada"`);
    }
  }

  for (const e of manifest.evidencias ?? []) {
    const p = join(root, e.ruta);
    if (!existsSync(p)) {
      problems.push(`${e.ruta}: evidencia no existe`);
      continue;
    }
    const b = readFileSync(p);
    if (sha256(b) !== e.sha256 || b.length !== e.bytes) problems.push(`${e.ruta}: sha256/bytes distintos a MANIFEST`);
  }

  // Ledger
  const ledgerPath = join(root, "data/ledger.json");
  if (!existsSync(ledgerPath)) problems.push("falta data/ledger.json");
  else {
    const ledger = JSON.parse(readFileSync(ledgerPath, "utf8")) as Ledger;
    const lv = validateLedger(ledger);
    if (!lv.ok) problems.push(...lv.errors.map((e) => `ledger ${e}`));
    const facts = new Map((ledger.facts ?? []).map((f) => [f.id, f]));
    const ids = new Set([...(manifest.snapshots ?? []).map((s) => s.id), ...(manifest.evidencias ?? []).map((s) => s.id)]);
    for (const f of ledger.facts ?? []) {
      if (f.snapshot && !ids.has(f.snapshot)) problems.push(`ledger ${f.id}: snapshot ${f.snapshot} no está en MANIFEST`);
    }
    for (const c of ledger.claims ?? []) {
      for (const fid of c.facts) {
        const f = facts.get(fid);
        if (!f) problems.push(`ledger ${c.id}: fact ${fid} no existe`);
        else if (c.estado === "VERIFICADO" && f.estado !== "VERIFICADO") {
          problems.push(`ledger ${c.id}: VERIFICADO apoyado en ${fid} que está ${f.estado}`);
        }
      }
      if (LSTM_FORBIDDEN.test(c.texto)) problems.push(`ledger ${c.id}: describe la LSTM como entrenada/validada`);
    }
  }
  return problems;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("tools/check-data.ts")) {
  const problems = checkData();
  if (problems.length > 0) {
    console.error(`check:data FALLÓ (${problems.length} problemas):\n  ${problems.join("\n  ")}`);
    process.exitCode = 1;
  } else {
    const m = JSON.parse(readFileSync(join(ROOT, "data/MANIFEST.json"), "utf8")) as Manifest;
    const l = JSON.parse(readFileSync(join(ROOT, "data/ledger.json"), "utf8")) as Ledger;
    console.log(
      `check:data OK · ${m.snapshots.length} snapshots · ${m.evidencias.length} evidencias · ledger ${l.facts.length} facts / ${l.claims.length} claims`,
    );
  }
}
