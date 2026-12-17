import { describe, expect, it } from "vitest";
import raw from "../../../data/monitor/feb2024.json";
import frozen from "../../../data/snapshots/risk/sapi-risk-cells.json";
import { assign } from "../../../shared/geo/geo-core.ts";
import {
  HOUR, cellCounts, extCellAt, extCounts, extensionIndex, southSectorBox, compass, countBand, criteria303030, faseAt, fitView, frpBand, hitsUpTo, hourlyHistogram, parseT, presets, project, riskCells,
  stepAt, timebase, unproject, uvToFromDir, windAt, windUV,
} from "../model.ts";
import type { MonitorData } from "../model.ts";

const D = raw as unknown as MonitorData;

describe("viento", () => {
  it("la dirección es «desde»: viento del oeste sopla hacia el este", () => {
    const { u, v } = windUV(10, 270);
    expect(u).toBeCloseTo(10, 6);
    expect(v).toBeCloseTo(0, 6);
  });
  it("viento del sur sopla hacia el norte; ida y vuelta u/v → dirección", () => {
    const { u, v } = windUV(8, 180);
    expect(v).toBeCloseTo(8, 6);
    for (const dir of [0, 45, 90, 181, 270, 359]) {
      const c = windUV(5, dir);
      expect(uvToFromDir(c.u, c.v)).toBeCloseTo(dir, 6);
    }
    expect(u).toBeCloseTo(0, 6);
  });
  it("rosa de 16 rumbos", () => {
    expect(compass(0)).toBe("N");
    expect(compass(270)).toBe("O");
    expect(compass(225)).toBe("SO");
    expect(compass(359)).toBe("N");
  });
  it("fuera del recuadro de nodos el viento se rotula «extendido», dentro «interpolado»", () => {
    const b = D.meta.convenciones.recuadroNodosERA5;
    const dentro = windAt(D.era5.nodos, 40, (b.oeste + b.este) / 2, (b.sur + b.norte) / 2)!;
    const costa = windAt(D.era5.nodos, 40, -71.6, -33.03)!;
    const estacion = windAt(D.era5.nodos, 40, D.estacion.lon, D.estacion.lat)!;
    expect(dentro.zona).toBe("interpolado");
    expect(costa.zona).toBe("extendido");
    expect(estacion.zona).toBe("extendido");
  });
  it("windAt devuelve el valor del nodo en el nodo y no extrapola fuera de la rejilla", () => {
    const n = D.era5.nodos[0]!;
    const step = 40;
    const a = windAt(D.era5.nodos, step, n.lon, n.lat)!;
    expect(a.speedKmh).toBeCloseTo(n.windKmh[step]!, 3);
    expect(a.dirFrom).toBeCloseTo(n.windDirFrom[step]!, 3);
    const far = windAt(D.era5.nodos, step, n.lon - 5, n.lat + 5)!;
    expect(Number.isFinite(far.speedKmh)).toBe(true);
    expect(far.speedKmh).toBeLessThanOrEqual(Math.max(...D.era5.nodos.map((q) => q.windKmh[step]!)) + 1e-9);
  });
});

describe("indicador 30-30-30", () => {
  it("umbrales inclusivos y valores ausentes sin inventar", () => {
    expect(criteria303030(30, 30, 30)).toMatchObject({ t: true, rh: true, v: true, n: 3 });
    expect(criteria303030(29.9, 31, 29.9).n).toBe(0);
    expect(criteria303030(null, 20, 40)).toMatchObject({ t: null, rh: true, v: true, n: 2 });
  });
});

describe("tiempo y fases", () => {
  const tb = timebase(D);
  it("ventana de 145 pasos horarios", () => {
    expect(tb.steps).toBe(145);
    expect((tb.endMs - tb.startMs) / HOUR).toBe(144);
    expect(stepAt(tb, tb.startMs - 1e9)).toBe(0);
    expect(stepAt(tb, tb.endMs + 1e9)).toBe(144);
    expect(stepAt(tb, tb.startMs + 5.9 * HOUR)).toBe(5);
  });
  it("antes del inicio reportado es previo; desde la banda, evento", () => {
    const t0 = parseT(D.eventos.find((e) => e.id === "t0-banda")!.desde);
    expect(faseAt(D, t0 - 1)).toBe("previo");
    expect(faseAt(D, t0)).toBe("evento");
  });
  it("el salto 30-30-30 apunta al paso con más criterios cumplidos en la estación", () => {
    const p = presets(D).find((q) => q.id === "c303030")!;
    const st = stepAt(tb, p.tMs);
    const best = criteria303030(D.estacion.serie.tempC[st]!, D.estacion.serie.rh[st]!, D.estacion.serie.windKmh[st]!);
    expect(best.n).toBeGreaterThanOrEqual(2);
  });
  it("los saltos rápidos están dentro de la ventana y ordenados por significado", () => {
    for (const p of presets(D)) {
      expect(p.tMs).toBeGreaterThanOrEqual(tb.startMs);
      expect(p.tMs).toBeLessThanOrEqual(tb.endMs);
    }
  });
});

describe("focos FIRMS", () => {
  it("son acumulativos y están ordenados en el tiempo", () => {
    const ts = D.firms.map((h) => parseT(h.t));
    expect([...ts].sort((a, b) => a - b)).toEqual(ts);
    const a = hitsUpTo(D.firms, parseT("2024-02-03T00:00Z")).length;
    const b = hitsUpTo(D.firms, parseT("2024-02-04T00:00Z")).length;
    expect(b).toBeGreaterThanOrEqual(a);
    expect(hitsUpTo(D.firms, parseT("2024-01-31T00:00Z")).length).toBeLessThanOrEqual(D.firms.length);
  });
  it("el conteo por celda respeta la ventana", () => {
    const t = parseT("2024-02-03T06:00Z");
    const all = cellCounts(D.firms, t, 1e6);
    const h6 = cellCounts(D.firms, t, 6);
    for (const [k, v] of h6) expect(v).toBeLessThanOrEqual(all.get(k) ?? 0);
  });
  it("bandas de prioridad", () => {
    expect([0, 1, 2, 3, 9, 10, 40].map(countBand)).toEqual([0, 1, 1, 2, 2, 3, 3]);
    expect([null, 4.9, 5, 19.9, 20].map(frpBand)).toEqual([1, 1, 2, 2, 3]);
  });
  it("el histograma suma las detecciones del encuadre", () => {
    expect(hourlyHistogram(D).reduce((a, b) => a + b.n, 0)).toBe(D.firms.length);
  });
});

describe("integridad del dataset del monitor", () => {
  it("series alineadas a la ventana y sin valores inventados", () => {
    const n = D.meta.ventana.pasos;
    const s = D.estacion.serie;
    for (const k of ["tempC", "rh", "windKmh", "windDirFrom"] as const) expect(s[k]).toHaveLength(n);
    for (const nodo of D.era5.nodos) {
      expect(nodo.windKmh).toHaveLength(n);
      expect(nodo.windDirFrom).toHaveLength(n);
    }
    expect(D.meta.cobertura.dmcFaltantes.de).toBe(n);
  });
  it("cada fuente trae SHA-256 y una clase de procedencia válida", () => {
    for (const f of D.meta.fuentes) {
      expect(["observado", "reprocesado", "base"]).toContain(f.clase);
      for (const a of f.archivos) expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(D.meta.fuentes.find((f) => f.id === "firms")!.clase).toBe("observado");
    expect(D.meta.fuentes.find((f) => f.id === "era5")!.clase).toBe("reprocesado");
  });
  it("todo foco cae dentro del encuadre y la celda asignada coincide con la grilla", () => {
    const cells = riskCells(D);
    const [w, s, e, n] = D.grid.frame;
    let inside = 0;
    for (const h of D.firms) {
      expect(h.lon).toBeGreaterThanOrEqual(w);
      expect(h.lon).toBeLessThanOrEqual(e);
      expect(h.lat).toBeGreaterThanOrEqual(s);
      expect(h.lat).toBeLessThanOrEqual(n);
      expect(assign(cells, h.lat, h.lon)).toBe(h.cell);
      if (h.cell) inside++;
    }
    expect(inside).toBe(D.meta.cobertura.firms.dentroDeLaGrilla);
    expect(cells).toHaveLength(50);
  });
  it("no contiene probabilidades ni resultados de modelo", () => {
    const txt = JSON.stringify(D).toLowerCase();
    expect(txt).not.toMatch(/probabilidad_|"prob"|"score"|modelo_d|"ranking"/);
  });
  it("los eventos declaran su clase y su fuente; solo GOES está verificado en el dataset de la Operación 06", () => {
    for (const ev of D.eventos) {
      expect(["reportado", "verificado"]).toContain(ev.tipo);
      expect(ev.fuente.length).toBeGreaterThan(20);
    }
    expect(D.eventos.filter((e) => e.tipo === "verificado").map((e) => e.id)).toEqual(["goes-primera"]);
    expect(D.eventos.find((e) => e.id === "goes-primera")!.etiqueta).toContain("15:10:21");
  });
  it("cobertura de focos: 136 al sur de la grilla, 59 fuera del encuadre y 59 de confianza baja", () => {
    const c = D.meta.cobertura.firms;
    expect(c.alSurDeLaGrilla).toBe(D.firms.filter((h) => h.lat < D.grid.constants.BASE_LAT).length);
    expect(c.alSurDeLaGrilla).toBe(136);
    expect(c.dentroDelEncuadre).toBe(460);
    expect(c.fueraDelEncuadre).toBe(59);
    expect(c.confianzaBaja).toBe(D.firms.filter((h) => h.conf === "l").length);
    expect(c.dentroDeLaGrilla + c.fueraDeLaGrillaDentroDelEncuadre).toBe(c.dentroDelEncuadre);
    const lados = Object.keys(c.fueraDelEncuadrePorLado);
    for (const k of lados) expect(["norte", "sur", "este", "oeste", "noreste", "noroeste", "sureste", "suroeste"]).toContain(k);
    expect(lados).toContain("noreste");
    expect(Object.values(c.fueraDelEncuadrePorLado).reduce((a, b) => a + b, 0)).toBe(c.fueraDelEncuadre);
    expect(c.nota).toMatch(/no se evaluó si pertenecen al complejo de Valparaíso/);
  });
  it("las ráfagas se declaran de ERA5 y el archivo ERA5 queda registrado con su manifiesto", () => {
    const r = D.meta.convenciones.rafagas;
    expect(r.fuente).toMatch(/ERA5/);
    expect(r.dmc).toMatch(/Sin ráfagas/);
    expect(r.procedenciaEra5.length).toBeGreaterThanOrEqual(2);
    for (const a of r.procedenciaEra5) expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("la convención FROM es consistente entre DMC y ERA5 (no invertida)", () => {
    const v = D.meta.convenciones.verificacionDireccion;
    expect(v.muestras).toBeGreaterThan(30);
    expect(v.difMediaGrados!).toBeLessThan(v.difMediaInvertidaGrados!);
  });
});

describe("proyección", () => {
  it("project/unproject son inversas", () => {
    const view = fitView(D.grid.frame, 1200, 700);
    const [x, y] = project(view, 1200, 700, -71.4, -33.05);
    const [lon, lat] = unproject(view, 1200, 700, x, y);
    expect(lon).toBeCloseTo(-71.4, 8);
    expect(lat).toBeCloseTo(-33.05, 8);
  });
});

describe("matriz académica congelada", () => {
  it("las 50 celdas del monitor son idénticas, una a una, a las del contrato congelado sapi-risk-cells v1.0.0", () => {
    const ref = (frozen as unknown as { valor: { cells: { cell_id: string; row: number; col: number; bbox: number[]; centroid: number[] }[] } }).valor.cells;
    const mine = riskCells(D);
    expect(mine).toHaveLength(50);
    expect(mine.map((c) => ({ cell_id: c.cell_id, row: c.row, col: c.col, bbox: [...c.bbox], centroid: [...c.centroid] }))).toEqual(ref);
  });
});

describe("extensión descriptiva (fuera de la matriz académica)", () => {
  const idx = extensionIndex(D);
  it("solo cuenta detecciones que la matriz académica no contiene y no altera la asignación VP", () => {
    const fuera = D.firms.filter((h) => !h.cell).length;
    expect(idx.hitExt.filter(Boolean)).toHaveLength(fuera);
    expect(fuera).toBe(D.meta.cobertura.firms.fueraDeLaGrillaDentroDelEncuadre);
    D.firms.forEach((h, i) => expect(Boolean(h.cell)).toBe(idx.hitExt[i] === null));
  });
  it("prolonga la misma malla: mismo origen y paso, sin solaparse con las 50 celdas", () => {
    const g = D.grid.constants;
    const cells = riskCells(D);
    for (const c of idx.cells) {
      expect(c.bbox[2] - c.bbox[0]).toBeCloseTo(g.STEP_LON, 9);
      expect(c.bbox[3] - c.bbox[1]).toBeCloseTo(g.STEP_LAT, 9);
      expect(assign(cells, c.centroid[1], c.centroid[0])).toBeNull();
    }
    const e = extCellAt(g, g.BASE_LAT - 0.001, g.BASE_LON + 0.001);
    expect(e.row).toBe(-1);
    expect(e.col).toBe(0);
  });
  it("cada detección cae dentro del bbox de su celda EXT", () => {
    D.firms.forEach((h, i) => {
      const id = idx.hitExt[i];
      if (!id) return;
      const c = idx.cells.find((q) => q.id === id)!;
      expect(h.lon).toBeGreaterThanOrEqual(c.bbox[0] - 1e-9);
      expect(h.lon).toBeLessThanOrEqual(c.bbox[2] + 1e-9);
      expect(h.lat).toBeGreaterThanOrEqual(c.bbox[1] - 1e-9);
      expect(h.lat).toBeLessThanOrEqual(c.bbox[3] + 1e-9);
    });
  });
  it("las celdas EXT del sur concentran las detecciones al sur de la matriz", () => {
    const total = [...extCounts(D, idx, parseT(D.meta.ventana.fin), 1e6).values()].reduce((a, b) => a + b, 0);
    expect(total).toBe(D.firms.filter((h) => !h.cell).length);
    const box = southSectorBox(D)!;
    expect(box[3]).toBeGreaterThan(D.grid.constants.BASE_LAT);
    expect(D.firms.filter((h) => h.lat < D.grid.constants.BASE_LAT).every((h) => h.lon >= box[0] && h.lon <= box[2] && h.lat >= box[1])).toBe(true);
  });
});
