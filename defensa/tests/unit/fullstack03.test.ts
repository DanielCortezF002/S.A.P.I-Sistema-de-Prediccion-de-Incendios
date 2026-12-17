/**
 * FULLSTACK-03: helpers puros nuevos (filtros, laboratorio, centro de datos,
 * reconstrucción). Todo se deriva de snapshots reales; nada inventado.
 */
import { describe, expect, it } from "vitest";
import { experimentAbcdH6, megaevento20240203, rankingT, station330007T } from "../../shared/data/index.ts";
import { filterRankedRows, withTieGroups } from "../../apps/dashboard/ranking.ts";
import { experimentModelCards, experimentSeries, LAB_METRICS } from "../../apps/dashboard/lab/metrics.ts";
import { megaeventoClaves, reconstructionTimeline, sourceCatalog } from "../../apps/operaciones/model.ts";
import { TEXT_PAIRS, color, contrastRatio } from "../../shared/tokens/tokens.ts";

const ranked = withTieGroups(rankingT.valor.cells);

describe("tokens SAPI (grafito/petróleo/cian/naranja)", () => {
  it("los nuevos pares de texto miden ≥ 7:1", () => {
    for (const [fg, bg] of TEXT_PAIRS) {
      expect(contrastRatio(color[fg], color[bg]), `${fg}/${bg}`).toBeGreaterThanOrEqual(7);
    }
    expect(TEXT_PAIRS).toContainEqual(["naranjaSuave", "grafito"]);
    expect(TEXT_PAIRS).toContainEqual(["texto", "petroleo"]);
  });
});

describe("filterRankedRows: búsqueda y filtro de empates sin recalcular", () => {
  it("sin filtro devuelve las 50 en orden del servicio", () => {
    const out = filterRankedRows(ranked, "");
    expect(out).toHaveLength(50);
    expect(out.map((r) => r.rank)).toEqual(ranked.map((r) => r.rank));
  });

  it("busca por identificador sin importar mayúsculas", () => {
    expect(filterRankedRows(ranked, "vp-038").map((r) => r.cell_id)).toEqual(["VP-038"]);
    expect(filterRankedRows(ranked, "VP-999")).toEqual([]);
  });

  it("filtra solo empatadas / sin empate conservando los ranks originales", () => {
    const tied = filterRankedRows(ranked, "", "empatadas");
    expect(tied.length).toBeGreaterThan(0);
    expect(tied.every((r) => r.tieSize > 1)).toBe(true);
    const sin = filterRankedRows(ranked, "", "sin_empate");
    expect(sin.every((r) => r.tieSize === 1)).toBe(true);
    expect(tied.length + sin.length).toBe(50);
    // Ordinal único ≠ rango compartido en las empatadas.
    expect(tied.some((r) => r.rank !== r.display_rank)).toBe(true);
  });
});

describe("laboratorio: series y fichas desde el snapshot ABCD-H6", () => {
  it("cada métrica tiene un punto por fold y modelo, con valores en [0,1] o error", () => {
    for (const { key } of LAB_METRICS) {
      const series = experimentSeries(experimentAbcdH6.valor, key);
      expect(series).toHaveLength(experimentAbcdH6.valor.folds.length * 6);
      for (const p of series) {
        if (p.value === null) {
          expect(p.error).toBeTypeOf("string");
        } else {
          expect(p.value).toBeGreaterThanOrEqual(0);
          expect(p.value).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("ningún modelo A–D tiene métrica en los 5 folds (hay folds no entrenables)", () => {
    const cards = experimentModelCards(experimentAbcdH6.valor);
    expect(cards).toHaveLength(6);
    expect(cards.every((c) => c.claseEvidencia === "tecnico")).toBe(true);
    expect(cards.some((c) => c.foldsConMetrica < c.foldsTotales)).toBe(true);
    expect(cards.every((c) => c.foldsTotales === experimentAbcdH6.valor.folds.length)).toBe(true);
  });
});

describe("centro de datos: catálogo de fuentes sin simular conexión", () => {
  const catalog = sourceCatalog({ station: station330007T, megaevento: megaevento20240203 });

  it("DMC versionada con su propio timestamp; FIRMS disponible con ventana del snapshot", () => {
    const dmc = catalog.find((s) => s.id === "dmc")!;
    expect(dmc.estado).toBe("disponible");
    expect(dmc.timestamp).toBe(station330007T.valor.momento_utc);
    expect(dmc.refId).toBe(station330007T.id);
    const firms = catalog.find((s) => s.id === "firms")!;
    expect(firms.estado).toBe("disponible");
    expect(firms.cobertura).toContain("2024-02-03");
    expect(firms.timestamp).toContain(megaevento20240203.valor.primera_deteccion.slice(0, 10));
  });

  it("NOAA y Copernicus sin snapshot: no configurados, sin cobertura inventada", () => {
    for (const id of ["noaa", "copernicus"] as const) {
      const e = catalog.find((s) => s.id === id)!;
      expect(e.estado).toBe("no_configurado");
      expect(e.cobertura).toBe("—");
      expect(e.refId).toBeNull();
    }
  });

  it("sin snapshots, DMC y FIRMS quedan honestamente pendientes", () => {
    const empty = sourceCatalog({ station: null, megaevento: null });
    expect(empty.find((s) => s.id === "dmc")?.estado).toBe("pendiente");
    expect(empty.find((s) => s.id === "firms")?.estado).toBe("pendiente");
  });
});

describe("reconstrucción: snapshot satelital ≠ inicio del evento", () => {
  it("megaeventoClaves no afirma inicio y deshabilita la progresión horaria", () => {
    const claves = megaeventoClaves(megaevento20240203.valor);
    expect(claves.inicioEvento).toBeNull();
    expect(claves.progresionHorariaDisponible).toBe(false);
    expect(claves.snapshotFecha).toBe("2024-02-03");
    expect(claves.ventanaInicio).toBe(megaevento20240203.valor.primera_deteccion);
  });

  it("la timeline solo tiene los dos instantes del snapshot y lo dice así", () => {
    const t = reconstructionTimeline(megaevento20240203.valor);
    expect(t).toHaveLength(2);
    expect(t.every((x) => x.tipo === "snapshot")).toBe(true);
    expect(t[0]!.titulo).toContain("snapshot satelital");
    expect(t[0]!.detalle).toContain("No es el inicio del evento");
    expect(t.map((x) => x.momento)).toEqual([
      megaevento20240203.valor.primera_deteccion,
      megaevento20240203.valor.ultima_deteccion,
    ]);
  });
});
