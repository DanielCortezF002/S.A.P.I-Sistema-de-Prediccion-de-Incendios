/**
 * FULLSTACK-04: sonda HTTP contra los servicios REALES levantados en local.
 *
 * No es un mock: hace fetch a 127.0.0.1 (puertos del proyecto aislado) y
 * valida cada respuesta con los parsers del contrato (`shared/platform`).
 * Guarda en evidencia cuerpo, código HTTP, sha256 del cuerpo crudo y el
 * veredicto de validación. Uso:
 *   node tools/integration/probe.ts [backendUrl] [mlUrl] [outDir]
 * Defaults: http://127.0.0.1:18080 http://127.0.0.1:18000 tmp/fullstack04/evidence
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseApiError, parseBackendHealth, parseMlHealth, parseRankingResult } from "../../shared/platform/validate.ts";

const backend = (process.argv[2] ?? "http://127.0.0.1:18080").replace(/\/$/, "");
const ml = (process.argv[3] ?? "http://127.0.0.1:18000").replace(/\/$/, "");
const outDir = resolve(process.argv[4] ?? "tmp/fullstack04/evidence");
mkdirSync(outDir, { recursive: true });

interface ProbeResult {
  name: string;
  method: string;
  url: string;
  httpStatus: number | null;
  ok: boolean;
  validation: string;
  sha256Body: string | null;
  summary: Record<string, unknown>;
}

async function probe(
  name: string,
  method: string,
  url: string,
  body: unknown,
  validate: (b: unknown) => { ok: boolean; text: string; summary: Record<string, unknown> },
): Promise<ProbeResult> {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method,
      headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(90_000),
    });
    const text = await res.text();
    const sha256Body = createHash("sha256").update(text).digest("hex");
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const v = validate(parsed);
    const result: ProbeResult = {
      name,
      method,
      url,
      httpStatus: res.status,
      ok: v.ok,
      validation: v.text,
      sha256Body,
      summary: { ...v.summary, durationMs: Date.now() - started },
    };
    writeFileSync(resolve(outDir, `${name}.json`), text.length ? text : "null");
    writeFileSync(resolve(outDir, `${name}.meta.json`), JSON.stringify(result, null, 2));
    console.log(`${name} HTTP ${res.status} ok=${v.ok} ${v.text}`);
    return result;
  } catch (err) {
    const result: ProbeResult = {
      name,
      method,
      url,
      httpStatus: null,
      ok: false,
      validation: `fetch failed: ${err instanceof Error ? err.message : String(err)}`,
      sha256Body: null,
      summary: { durationMs: Date.now() - started },
    };
    writeFileSync(resolve(outDir, `${name}.meta.json`), JSON.stringify(result, null, 2));
    console.log(`${name} FETCH-FAILED ${result.validation}`);
    return result;
  }
}

function rankingSummary(b: unknown): Record<string, unknown> {
  const r = parseRankingResult(b);
  if (!r.ok) return { errors: r.errors.slice(0, 3) };
  const v = r.value;
  const byDisplay = new Map<number, number>();
  for (const c of v.cells) byDisplay.set(c.score, c.display_rank);
  const tiedGroups = [...new Set(v.cells.filter((c) => c.tie_group_size > 1).map((c) => c.display_rank))];
  return {
    model_version: v.model_version,
    schema_version: v.schema_version,
    forecast_time: v.forecast_time,
    weather_timestamp: v.weather_timestamp ?? null,
    freshness: v.freshness ?? null,
    age_hours: v.age_hours ?? null,
    horizon_hours: v.horizon_hours ?? null,
    scientific_model_validation: v.scientific_model_validation,
    score_semantics: v.score_semantics,
    inputs_fingerprint: v.inputs_fingerprint,
    firms_origin: v.firms_origin ?? null,
    firms_status: v.firms_status ?? null,
    station_id: v.station_id ?? null,
    cells: v.cells.length,
    uniqueScores: new Set(v.cells.map((c) => c.score)).size,
    tiedDisplayRanks: tiedGroups,
    ordinalVsSharedDiffer: v.cells.some((c) => c.rank !== c.display_rank),
    firstCell: v.cells[0] ?? null,
    lastCell: v.cells[v.cells.length - 1] ?? null,
  };
}

const results: ProbeResult[] = [];
results.push(
  await probe("ml-health", "GET", `${ml}/health`, undefined, (b) => {
    const r = parseMlHealth(b);
    return r.ok
      ? { ok: r.value.status === "ok", text: `MlHealth ${r.value.status}`, summary: { status: r.value.status, model_version: r.value.model_version } }
      : { ok: false, text: r.errors.join("; "), summary: { errors: r.errors } };
  }),
);
results.push(
  await probe("backend-health", "GET", `${backend}/health`, undefined, (b) => {
    const r = parseBackendHealth(b);
    return r.ok
      ? { ok: r.value.status === "UP", text: `BackendHealth ${r.value.status}`, summary: { status: r.value.status } }
      : { ok: false, text: r.errors.join("; "), summary: { errors: r.errors } };
  }),
);
results.push(
  await probe("ml-predict", "POST", `${ml}/predict`, {}, (b) => {
    const r = parseRankingResult(b);
    return r.ok
      ? { ok: true, text: "RankingResult válido (50 celdas)", summary: rankingSummary(b) }
      : { ok: false, text: r.errors.slice(0, 3).join("; "), summary: rankingSummary(b) };
  }),
);
results.push(
  await probe("backend-ranking", "GET", `${backend}/api/v1/ranking`, undefined, (b) => {
    const r = parseRankingResult(b);
    return r.ok
      ? { ok: true, text: "RankingResult válido (50 celdas)", summary: rankingSummary(b) }
      : { ok: false, text: r.errors.slice(0, 3).join("; "), summary: rankingSummary(b) };
  }),
);
results.push(
  await probe(
    "backend-ranking-repro-20260901",
    "GET",
    `${backend}/api/v1/ranking?forecast_time=${encodeURIComponent("2026-09-01T00:00:00Z")}`,
    undefined,
    (b) => {
      const r = parseRankingResult(b);
      return r.ok
        ? { ok: true, text: "RankingResult válido (50 celdas)", summary: rankingSummary(b) }
        : { ok: false, text: r.errors.slice(0, 3).join("; "), summary: rankingSummary(b) };
    },
  ),
);
results.push(
  await probe("backend-ranking-invalid-422", "GET", `${backend}/api/v1/ranking?forecast_time=ayer`, undefined, (b) => {
    const r = parseApiError(b);
    return r.ok
      ? { ok: r.value.error_type === "invalid_request", text: `ErrorBody ${r.value.error_type}`, summary: { error_type: r.value.error_type, message: r.value.message } }
      : { ok: false, text: r.errors.join("; "), summary: { errors: r.errors } };
  }),
);

const allOk = results.every((r) => r.ok);
writeFileSync(resolve(outDir, "probe-summary.json"), JSON.stringify({ backend, ml, at: new Date().toISOString(), allOk, results }, null, 2));
console.log(allOk ? "PROBE ALL OK" : "PROBE FAILURES PRESENT");
process.exitCode = allOk ? 0 : 1;
