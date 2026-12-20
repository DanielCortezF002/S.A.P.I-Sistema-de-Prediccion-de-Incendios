/**
 * FULLSTACK-04 (sin red): adaptación conectado→snapshot del dashboard y la
 * regla de quintiles (scores idénticos ⇒ misma banda). Las pruebas contra
 * servicios reales viven en tools/integration/probe.ts + evidencia HTTP.
 */
import { describe, expect, it } from "vitest";
import { rankingT, riskCells } from "../../shared/data/index.ts";
import { cellsFeatureCollection } from "../../apps/operaciones/model.ts";
import { rankBand, withTieGroups } from "../../apps/dashboard/ranking.ts";
import { provenanceFromRanking, rankingDataToSnapshot, type RankingData } from "../../shared/platform/providers.ts";
import { backendBase } from "../../tools/integration/serve-connected.ts";

const data: RankingData = {
  schema_version: "sapi-ranking-v0",
  model_version: "prototype_model_d_v1",
  forecast_time: "2026-09-01T00:00:00Z",
  inputs_fingerprint: "b".repeat(64),
  score_semantics: "relative_rank",
  scientific_model_validation: false,
  horizon_hours: 6,
  weather_timestamp: "2026-09-01T00:00:00Z",
  cells: rankingT.valor.cells,
};

describe("rankingDataToSnapshot (modo conectado)", () => {
  it("conserva las 50 celdas y usa el fingerprint como sha256 de la evaluación", () => {
    const prov = provenanceFromRanking(
      { mode: "conectado", providerId: "backend", source: "backend http://127.0.0.1:18080/api/v1/ranking", clase: null },
      data,
    );
    const snap = rankingDataToSnapshot(data, prov);
    expect(snap.id).toBe("ranking-conectado");
    expect(snap.clase).toBe("real");
    expect(snap.sha256).toBe(data.inputs_fingerprint);
    expect(snap.valor.cells).toHaveLength(50);
    expect(snap.valor.model_version).toBe("prototype_model_d_v1");
    expect(snap.valor.horizon_hours).toBe(6);
    expect(prov.mode).toBe("conectado");
    expect(prov.scientificModelValidation).toBe(false);
  });

  it("sin opcionales no inventa horizonte ni estación (quedan vacíos en la forma)", () => {
    const sinHub = { ...data, horizon_hours: undefined, weather_timestamp: undefined, station_id: undefined, station_name: undefined };
    const prov = provenanceFromRanking({ mode: "conectado", providerId: "backend", source: "backend", clase: null }, sinHub);
    const snap = rankingDataToSnapshot(sinHub, prov);
    expect(prov.horizonHours).toBeNull();
    expect(prov.observedAt).toBe(data.forecast_time);
    expect(snap.valor.horizon_hours).toBe(0);
    expect(snap.valor.station_id).toBe("");
  });
});

describe("capa de integración: destinos autorizados (solo loopback)", () => {
  it("acepta loopback y rechaza destinos externos o con credenciales de host", () => {
    expect(backendBase({ SAPI_BACKEND_PROXY_URL: "http://127.0.0.1:18080/" })).toBe("http://127.0.0.1:18080");
    expect(backendBase({})).toBe("http://127.0.0.1:18080");
    expect(() => backendBase({ SAPI_BACKEND_PROXY_URL: "https://api.example.org" })).toThrow(/no autorizado/);
    expect(() => backendBase({ SAPI_BACKEND_PROXY_URL: "ftp://127.0.0.1:21" })).toThrow(/no autorizado/);
  });
});

describe("quintiles: scores idénticos nunca reciben bandas distintas", () => {
  it("en el snapshot real, toda pareja con igual score comparte display_rank y banda", () => {
    const ranked = withTieGroups(rankingT.valor.cells);
    const byScore = new Map<number, number[]>();
    for (const r of ranked) {
      const bands = byScore.get(r.score) ?? [];
      bands.push(rankBand(r.display_rank, ranked.length));
      byScore.set(r.score, bands);
    }
    for (const bands of byScore.values()) {
      expect(new Set(bands).size).toBe(1);
    }
    expect(ranked.some((r) => r.tieSize > 1)).toBe(true);
  });

  it("cellsFeatureCollection (mapa operacional) respeta la misma regla", () => {
    const fc = cellsFeatureCollection(riskCells.valor.cells, rankingT.valor, []);
    const scoreByBand = new Map<number, Set<number>>();
    const cellsById = new Map(rankingT.valor.cells.map((c) => [c.cell_id, c.score]));
    for (const f of fc.features) {
      const s = cellsById.get(f.properties.cell_id)!;
      const set = scoreByBand.get(f.properties.band) ?? new Set<number>();
      set.add(s);
      scoreByBand.set(f.properties.band, set);
    }
    // La inversa no se exige (bandas distintas pueden compartir score por el
    // redondeo de quintil), pero dos scores iguales jamás caen en bandas distintas:
    const bandByScore = new Map<number, number>();
    for (const f of fc.features) {
      const s = cellsById.get(f.properties.cell_id)!;
      const prev = bandByScore.get(s);
      if (prev !== undefined) expect(f.properties.band).toBe(prev);
      bandByScore.set(s, f.properties.band);
    }
    expect(fc.features).toHaveLength(50);
  });
});
