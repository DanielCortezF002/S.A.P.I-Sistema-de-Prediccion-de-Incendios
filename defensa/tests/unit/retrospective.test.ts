import { describe, expect, it } from "vitest";
import { rankingT, station330007T } from "../../shared/data/index.ts";
import { historicalRanking, parseUtcInput, retrospectiveQuery } from "../../shared/platform/retrospective.ts";
import { validateSnapshotDeep } from "../../shared/schemas/validate.ts";

describe("corte retrospectivo UTC", () => {
  it("acepta precisión de minuto o segundo sin aplicar la zona local", () => {
    expect(parseUtcInput("2024-02-03T05:56")).toBe("2024-02-03T05:56:00Z");
    expect(parseUtcInput("2026-09-01T00:00:01")).toBe("2026-09-01T00:00:01Z");
    for (const invalid of ["", "2026-02-29T00:00", "2026-09-01T24:00", "2026-09-01T00:60", "2026-09-01T00:00-03:00"]) {
      expect(parseUtcInput(invalid)).toBeNull();
    }
  });

  it("acota VP a las 50 celdas y devuelve T y H6 explícitos", () => {
    for (const cell of ["VP-001", "VP-050"]) {
      expect(retrospectiveQuery(cell, "2026-09-01T00:00")).toEqual({
        cell_id: cell, forecast_time: "2026-09-01T00:00:00Z", horizon_hours: 6,
      });
    }
    for (const cell of ["VP-000", "VP-051", "VP-100", "SP-038"]) {
      expect(retrospectiveQuery(cell, "2026-09-01T00:00")).toBeNull();
    }
  });

  it("solo admite el ranking en su instante y horizonte versionados", () => {
    const cut = { forecast_time: "2026-09-01T00:00:00Z", horizon_hours: 6 } as const;
    expect(historicalRanking(rankingT, cut)).toBe(rankingT);
    expect(historicalRanking(rankingT, { ...cut, forecast_time: "2026-09-01T00:00:01Z" })).toBeNull();
    expect(historicalRanking(rankingT, { ...cut, forecast_time: "2024-02-03T00:00:00Z" })).toBeNull();
    expect(historicalRanking({ ...rankingT, valor: { ...rankingT.valor, horizon_hours: 12 } }, cut)).toBeNull();
  });
});

describe("contrato regional DMC", () => {
  it("preserva unidad, observación y decisión provisional", () => {
    expect(validateSnapshotDeep(station330007T).ok).toBe(true);
    expect(station330007T.valor).toMatchObject({ station_id: "330007", viento_unidad: "kt", viento_valor: 0 });
    expect(station330007T.decision_t?.estado).toBe("PENDIENTE_CONFIRMACION_DIRECCION");
    expect(station330007T.fuente.ruta).toContain("dmc_meteo_2026-09-01.json");
  });

  it("rechaza la imputación por celda, el tiempo posterior, la falta de unidad y la omisión de la decisión", () => {
    const { decision_t: _decision, ...withoutDecision } = station330007T;
    expect(validateSnapshotDeep(withoutDecision).ok).toBe(false);
    for (const patch of [{ cell_id: "VP-001" }, { momento_utc: "2026-09-01T00:00:01Z" }, { viento_unidad: "" }]) {
      expect(validateSnapshotDeep({ ...station330007T, valor: { ...station330007T.valor, ...patch } }).ok).toBe(false);
    }
  });
});
