/** Snapshots del dashboard/laboratorio (DEF-02-IMPL-F1 «Pedidos a Release» 1–6). */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import {
  experimentAbcdH6,
  lstmViability,
  megaevento20240203,
  rankingT,
  station330007T,
  xgboostMetrics,
} from "../../shared/data/index.ts";
import type { Fuente } from "../../shared/schemas/types.ts";
import { validateSnapshotDeep } from "../../shared/schemas/validate.ts";
import { LSTM_FORBIDDEN, checkData, findForbiddenKeys } from "../../tools/check-data.ts";
import {
  DASHBOARD_SOURCES,
  Sha256MismatchError,
  assertBlobSha,
  buildExperiment,
  buildLstm,
  buildMegaevento,
  buildRanking,
  buildStation,
  buildXgboost,
  chooseRecordAtOrBefore,
  fixMojibake,
  parseMeasure,
} from "../../tools/import/dashboard.ts";
import { ReadOnlyGit, academicRepoPath } from "../../tools/lib/util.ts";

const SNAPS = {
  "data/snapshots/modelo-d/ranking-t.json": ["modelo-d-ranking-t", "retrospectivo", rankingT],
  "data/snapshots/meteo/estacion-330007-t.json": ["estacion-330007-t", "real", station330007T],
  "data/snapshots/laboratorio/experiment-abcd-h6.json": ["experimento-abcd-h6", "retrospectivo", experimentAbcdH6],
  "data/snapshots/laboratorio/lstm-viabilidad.json": ["lstm-viabilidad-sapi63", "pendiente_validacion", lstmViability],
  "data/snapshots/laboratorio/metrics-xgboost.json": ["metricas-xgboost", "pendiente_validacion", xgboostMetrics],
  "data/snapshots/laboratorio/megaevento-2024-02-03.json": ["megaevento-2024-02-03", "retrospectivo", megaevento20240203],
} as const;

describe("los 6 snapshots: contrato, clase y accessor tipado", () => {
  test.each(Object.entries(SNAPS))("%s", (path, [id, clase, accessor]) => {
    const s = JSON.parse(readFileSync(path, "utf8")) as { id: string; clase: string };
    expect(validateSnapshotDeep(s).errors).toEqual([]);
    expect(s.id).toBe(id);
    expect(s.clase).toBe(clase);
    expect(accessor).toEqual(s);
  });
});

describe("pedido 1 · ranking T", () => {
  test("solo campos pedidos; age_hours, freshness y firms_status excluidos", () => {
    const keys = Object.keys(rankingT.valor);
    for (const k of ["age_hours", "freshness", "firms_status"]) {
      expect(keys).not.toContain(k);
      expect(rankingT.campos_excluidos?.map((c) => c.campo)).toContain(k);
    }
    expect(rankingT.valor.cells).toHaveLength(50);
    expect(Object.keys(rankingT.valor.cells[0]!)).toEqual(["cell_id", "score", "rank", "display_rank", "tie_group_size"]);
    expect(rankingT.rotulo).toBe("RETROSPECTIVO · no representa riesgo actual; score relativo, no probabilidad calibrada.");
  });

  test("mojibake corregido solo por codificación y registrado", () => {
    expect(rankingT.valor.disclaimer).toContain("metodológico");
    expect(rankingT.valor.disclaimer).not.toMatch(/Ã/);
    expect(rankingT.transformaciones).toHaveLength(1);
    const t = rankingT.transformaciones![0]!;
    expect(t.campo).toBe("disclaimer");
    expect(String(t.original).replace("metodolÃ³gico", "metodológico")).toBe(t.resultado);
  });

  test("decision_t pendiente de Dirección", () => {
    expect(rankingT.decision_t?.instante_t).toBe("2026-09-01T00:00:00Z");
    expect(rankingT.decision_t?.estado).toBe("PENDIENTE_CONFIRMACION_DIRECCION");
    expect(rankingT.valor.forecast_time).toBe(rankingT.valor.weather_timestamp);
  });
});

describe("pedido 2 · estación 330007 en T", () => {
  test("registro elegido ≤ T, en UTC, con unidad del viento explícita", () => {
    const v = station330007T.valor;
    expect(v.momento_utc <= rankingT.valor.forecast_time).toBe(true);
    expect(v.momento_utc).toBe("2026-09-01T00:00:00Z");
    expect(v.viento_unidad).toBe("kt");
    expect(station330007T.decision_t?.zona_horaria).toBe("UTC");
    expect(station330007T.decision_t?.evidencia.some((e) => e.includes('"timezone": "UTC"'))).toBe(true);
    expect(station330007T.decision_t?.estado).toBe("PENDIENTE_CONFIRMACION_DIRECCION");
  });

  test("chooseRecordAtOrBefore no mira hacia adelante", () => {
    const datos = [{ momento: "2026-09-01 00:01:00" }, { momento: "2026-08-31 23:59:00" }, { momento: "2026-08-31 23:00:00" }];
    expect(chooseRecordAtOrBefore(datos, "2026-09-01T00:00:00Z", "UTC")).toEqual({ index: 1, momento: "2026-08-31 23:59:00" });
    expect(chooseRecordAtOrBefore([{ momento: "2026-09-01 00:01:00" }], "2026-09-01T00:00:00Z", "UTC")).toBeNull();
  });

  test("parseMeasure", () => {
    expect(parseMeasure("13.5 °C")).toEqual({ valor: 13.5, unidad: "°C" });
    expect(parseMeasure("0.0 kt")).toEqual({ valor: 0, unidad: "kt" });
    expect(parseMeasure(null)).toEqual({ valor: null, unidad: null });
  });
});

describe("pedido 5 · métricas xgboost", () => {
  test("null se mantiene null y no hay valores fabricados", () => {
    expect(xgboostMetrics.valor.xgboost).toEqual({ recall: null, auc_roc: null });
    expect(xgboostMetrics.valor.baseline).toEqual({ recall: null });
    expect(findForbiddenKeys(xgboostMetrics)).toEqual([]);
    expect(xgboostMetrics.valor._nota).toMatch(/^recall\/auc_roc en null = sin corrida real/);
  });

  test("findForbiddenKeys detecta la clave en cualquier nivel", () => {
    expect(findForbiddenKeys({ a: [{ b: { _valores_historicos_fabricados_no_usar: 1 } }] })).toEqual([
      "/a[0]/b/_valores_historicos_fabricados_no_usar",
    ]);
  });

  describe("check:data rechaza la clave prohibida", () => {
    const dir = mkdtempSync(join(tmpdir(), "sapi-forbidden-"));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    cpSync("data", join(dir, "data"), { recursive: true });
    cpSync("evidence", join(dir, "evidence"), { recursive: true });
    test("si aparece en un snapshot, check:data falla", () => {
      const p = join(dir, "data/snapshots/laboratorio/metrics-xgboost.json");
      const s = JSON.parse(readFileSync(p, "utf8")) as { valor: Record<string, unknown> };
      s.valor._valores_historicos_fabricados_no_usar = { xgboost_recall: 0.78 };
      writeFileSync(p, JSON.stringify(s));
      expect(checkData(dir).some((x) => x.includes("clave prohibida /valor/_valores_historicos_fabricados_no_usar"))).toBe(true);
    });
  });
});

describe("pedido 4 · LSTM", () => {
  test("el snapshot no dispara LSTM_FORBIDDEN de forma legítima", () => {
    expect(LSTM_FORBIDDEN.test(JSON.stringify(lstmViability))).toBe(false);
    expect(JSON.stringify(lstmViability)).not.toMatch(/\b(entrenada|validada)\b/i);
  });
  test("la regla sigue activa para el resto", () => {
    expect(LSTM_FORBIDDEN.test("La LSTM fue entrenada con 5 años")).toBe(true);
  });
});

describe("importador", () => {
  test("fixMojibake: latin-1, cp1252 y texto sano", () => {
    expect(fixMojibake("metodolÃ³gico")).toEqual({ text: "metodológico", changed: true });
    expect(fixMojibake("DATOS HISTÃ“RICOS")).toEqual({ text: "DATOS HISTÓRICOS", changed: true });
    expect(fixMojibake("Dirección Meteorológica")).toEqual({ text: "Dirección Meteorológica", changed: false });
  });

  test("assertBlobSha detiene la importación si el sha256 no coincide", () => {
    expect(() => assertBlobSha("megaevento", new TextEncoder().encode("{}"))).toThrow(Sha256MismatchError);
  });

  const git = new ReadOnlyGit(academicRepoPath());
  test.skipIf(!git.available())("reimportar desde 9e70867 reproduce los snapshots byte a byte (determinismo, solo lectura)", () => {
    const sha = "9e70867bc303e954f03f06964ba505bf839a7957";
    const fuente = (ruta: string): Fuente => ({ repo: "Proyecto SAPI (repo académico)", ruta, sha_origen: sha });
    const blob = (k: keyof typeof DASHBOARD_SOURCES) => {
      const b = git.showBlob(sha, DASHBOARD_SOURCES[k].ruta);
      assertBlobSha(k, b);
      return b;
    };
    const r = buildRanking(blob("ranking"), fuente);
    expect(r).toEqual(rankingT);
    expect(buildStation(blob("station"), fuente, r.valor.forecast_time)).toEqual(station330007T);
    expect(buildExperiment(blob("experiment"), fuente)).toEqual(experimentAbcdH6);
    expect(buildLstm(blob("lstm"), fuente)).toEqual(lstmViability);
    expect(buildXgboost(blob("xgboost"), fuente)).toEqual(xgboostMetrics);
    expect(buildMegaevento(blob("megaevento"), fuente)).toEqual(megaevento20240203);
  });
});
