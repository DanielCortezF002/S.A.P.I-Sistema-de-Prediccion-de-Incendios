import { describe, expect, it } from "vitest";
import raw from "../../../data/monitor/feb2024.json";
import narr from "../../../data/monitor/narrativa.json";
import { HOUR, fmtChile, parseT, timebase } from "../model.ts";
import type { MonitorData } from "../model.ts";
import type { NarrData } from "../narrative.ts";
import { agrupar, capaDe, ventana, CAPAS } from "../capas.ts";
import { IMPACTO, fecha, indicador } from "../impacto.ts";
import { EVOLUCION, PERIMETRO_DESDE, envolventesEn, goesEn } from "../evolucion.ts";
import { EXPERIMENTAL, estadosExperimental } from "../experimental.ts";
import { celdaDe, dentroERA5, dentroERA5Land, estadosEn, evaluar, indiceEn, persistencia, resumen, serieCelda } from "../semaforo.ts";
import type { Muestra, Serie } from "../semaforo.ts";

const D = raw as unknown as MonitorData;
const N = narr as unknown as NarrData;
const cell = (id: string) => N.celdas.find((c) => c.id === id)!;

describe("semáforo: definición única", () => {
  it("umbrales inclusivos: exactamente 30 / 30 / 30 es rojo y un paso fuera no cumple", () => {
    expect(evaluar(30, 30, 30).estado).toBe("rojo");
    expect(evaluar(29.9, 30.1, 29.9).estado).toBe("verde");
    expect(evaluar(30, 31, 10).estado).toBe("amarillo");
    expect(evaluar(30, 30, 10).estado).toBe("naranja");
  });
  it("falta cualquier variable: gris, aunque las otras dos cumplan", () => {
    expect(evaluar(35, 10, null).estado).toBe("gris");
    expect(evaluar(null, 10, 50).estado).toBe("gris");
  });
  it("la ráfaga nunca entra en el estado, solo en la sensibilidad", () => {
    const s = serieCelda(N, cell("VP-017"), "era5")!;
    for (const m of s.muestras) expect(m.estado).toBe(evaluar(m.tempC, m.rhPct, m.windKmh).estado);
    expect(resumen(s).sensibilidadRafagaH).not.toBeNull();
  });
  it("el DMC usa el promedio de 10 min y no el instantáneo", () => {
    const s = serieCelda(N, cell("VP-021"), "dmc")!;
    expect(s.muestras.map((m) => m.windKmh)).toEqual(N.meteo.dmc15.wind10Kmh);
    expect(N.meteo.dmc15.wind10Kmh).not.toEqual(N.meteo.dmc15.windKmh);
  });
  it("ERA5-Land no trae viento: gris en las 57 celdas durante toda la ventana", () => {
    for (const c of N.celdas) expect(resumen(serieCelda(N, c, "era5land")!).evaluables, c.id).toBe(0);
  });
  it("ninguna celda ni fuente llega a 3 de 3", () => {
    for (const c of N.celdas) for (const f of ["dmc", "era5"] as const) expect(resumen(serieCelda(N, c, f)!).horas.rojo, `${c.id} ${f}`).toBe(0);
  });
  it("muestra vigente sin interpolar y fuera de la serie sin dato", () => {
    const s = serieCelda(N, cell("VP-017"), "era5")!;
    const t0 = s.muestras[0]!.ms;
    expect(indiceEn(s, t0 + 59 * 60_000)).toBe(0);
    expect(indiceEn(s, t0 - 1)).toBe(-1);
    expect(indiceEn(s, t0 + 144 * HOUR)).toBe(-1);
    expect(estadosEn(N, "dmc", t0 - 1).get("VP-021")!.estado).toBe("gris");
  });
  it("persistencia y horas consecutivas: una muestra gris corta la racha", () => {
    const m = (i: number, t: number | null): Muestra => ({ ms: i * HOUR, tempC: t, rhPct: 20, windKmh: 40, gustKmh: null, ...evaluar(t, 20, 40) });
    const s: Serie = { fuente: "era5", nodo: "x", km: 0, pasoMs: HOUR, muestras: [m(0, 35), m(1, null), m(2, 35), m(3, 35), m(4, 20)] };
    expect(persistencia(s, 3)).toEqual({ mismoEstadoH: 2, h3: 2, h2: 2, h1: 2 });
    expect(persistencia(s, 4)).toEqual({ mismoEstadoH: 1, h3: 0, h2: 3, h1: 3 });
    expect(resumen(s).maxRachaH.h3).toBe(2);
  });
  it("la celda del origen documentado es EXT r-2 c1 y se muestra sin alterar su máximo", () => {
    const punto = N.eventos.find((e) => e.id === "a-conaf")!.ancla!;
    expect(celdaDe(N, punto[0], punto[1])!.id).toBe("EXT r-2 c1");
    expect(resumen(serieCelda(N, cell("EXT r-2 c1"), "dmc")!).maxN).toBe(2);
    // Fuera del casco ERA5: no se extiende ningún valor.
    const era = serieCelda(N, cell("EXT r-2 c1"), "era5")!;
    expect(era.sinCobertura).toBe(true);
    expect(resumen(era).maxN).toBeNull();
    expect(era.muestras.every((m) => m.estado === "gris" && m.windKmh === null && m.tempC === null)).toBe(true);
  });
});

describe("línea temporal multicapa", () => {
  const tb = timebase(D);
  it("cada acontecimiento cae en una de las seis capas", () => {
    for (const e of N.eventos) expect(CAPAS.map((c) => c.id)).toContain(capaDe(e));
    expect(capaDe(N.eventos.find((e) => e.id === "crono-08")!)).toBe("inicio");
    expect(capaDe(N.eventos.find((e) => e.id === "d-goes")!)).toBe("detecciones");
    expect(capaDe(N.eventos.find((e) => e.id === "a-perimetro")!)).toBe("impacto");
  });
  it("el zoom nunca sale de los datos y contiene la hora actual", () => {
    for (const z of [48, 24, 12, 6]) for (let t = tb.startMs; t <= tb.endMs; t += 7 * HOUR) {
      const [a, b] = ventana(tb.startMs, tb.endMs, t, z);
      expect(a).toBeGreaterThanOrEqual(tb.startMs);
      expect(b).toBeLessThanOrEqual(tb.endMs);
      expect(t).toBeGreaterThanOrEqual(a);
      expect(t).toBeLessThanOrEqual(b);
    }
  });
  it("agrupa simultáneos y separa lo distante", () => {
    const ev = N.eventos.filter((e) => ["crono-02", "crono-03", "d-pico"].includes(e.id));
    expect(agrupar(ev, 0).map((g) => g.length)).toEqual([2, 1]);
  });
  it("hora de Chile = UTC−3 en febrero de 2024", () => {
    expect(fmtChile(parseT("2024-02-02T15:10Z"))).toBe("02 feb 2024 · 12:10 Chile");
  });
});

describe("matriz experimental V3-01", () => {
  it("207 celdas con id propio que no colisiona con la matriz académica", () => {
    expect(EXPERIMENTAL.celdas).toHaveLength(207);
    expect(EXPERIMENTAL.celdas.every((c) => /^V3-r\d+c\d+$/.test(c.id))).toBe(true);
  });
  it("la cobertura ERA5 del monitor coincide con la declarada por Reserve A (académica y experimental)", () => {
    for (const [id, cov] of Object.entries(EXPERIMENTAL.academica)) expect(dentroERA5(N, cell(id).lat, cell(id).lon), id).toBe(cov.era5);
    for (const c of EXPERIMENTAL.celdas) expect(dentroERA5(N, c.lat, c.lon), c.id).toBe(c.cobertura.era5);
    expect(EXPERIMENTAL.celdas.filter((c) => c.cobertura.era5)).toHaveLength(84);
  });
  it("la cobertura ERA5-Land coincide con la declarada y fuera de ella no hay T ni HR", () => {
    for (const [id, cov] of Object.entries(EXPERIMENTAL.academica)) expect(dentroERA5Land(N, cell(id).lat, cell(id).lon), id).toBe(cov.era5land);
    for (const c of EXPERIMENTAL.celdas) expect(dentroERA5Land(N, c.lat, c.lon), c.id).toBe(c.cobertura.era5land);
    const fuera = N.celdas.filter((c) => !dentroERA5Land(N, c.lat, c.lon));
    expect(fuera.length).toBeGreaterThanOrEqual(5);
    for (const c of fuera) expect(serieCelda(N, c, "era5land")!.muestras.every((m) => m.tempC === null && m.rhPct === null), c.id).toBe(true);
  });
  it("estados: ERA5 gris fuera de cobertura, ERA5-Land siempre gris", () => {
    const t = parseT("2024-02-02T18:00Z");
    const era = estadosExperimental(N, "era5", t);
    for (const c of EXPERIMENTAL.celdas) if (!c.cobertura.era5) expect(era.get(c.id)!.estado, c.id).toBe("gris");
    expect([...estadosExperimental(N, "era5land", t).values()].every((x) => x.estado === "gris")).toBe(true);
  });
});

describe("evolución (Frente D)", () => {
  const goes1 = parseT("2024-02-02T15:10:21Z");
  it("GOES: nada antes de la primera detección y solo la última hora después", () => {
    expect(goesEn(goes1 - 1)).toHaveLength(0);
    expect(goesEn(goes1).length).toBeGreaterThan(0);
    expect(goesEn(parseT("2024-02-04T12:00Z"))).toHaveLength(0);
  });
  it("las envolventes nunca muestran horas futuras", () => {
    for (let t = parseT("2024-02-02T12:00Z"); t < parseT("2024-02-04T00:00Z"); t += 5 * HOUR) {
      for (const e of envolventesEn(t, 12)) expect(e.t).toBeLessThanOrEqual(t);
    }
    expect(EVOLUCION.envolventes.length).toBeGreaterThan(0);
  });
  it("el perímetro final solo existe desde el 5 de febrero", () => {
    expect(new Date(PERIMETRO_DESDE).toISOString()).toBe("2024-02-05T14:50:20.000Z");
  });
});

describe("base temporal ERA5", () => {
  it("cada reanálisis declara su propio inicio, horario y alineado con la ventana del monitor", () => {
    const tb = timebase(D);
    for (const f of ["era5", "era5land"] as const) {
      expect(parseT(N.meteo.inicio[f]), f).toBe(tb.startMs);
      for (const n of N.meteo[f]) expect(n.tempC, `${f} ${n.id}`).toHaveLength(144);
    }
    const s = serieCelda(N, cell("VP-017"), "era5")!;
    expect(s.muestras[0]!.ms).toBe(parseT(N.meteo.inicio.era5));
    expect(s.muestras[1]!.ms - s.muestras[0]!.ms).toBe(HOUR);
  });
});

describe("panel de impacto (Frente E)", () => {
  it("16 indicadores, 14 en el panel, 2 imágenes satelitales y sin desaparecidos", () => {
    expect(IMPACTO.indicadores).toHaveLength(16);
    expect(IMPACTO.indicadores.filter((i) => i.mostrar_en_panel)).toHaveLength(14);
    expect(IMPACTO.imagenes.map((i) => i.id)).toEqual(["IMG01", "IMG02"]);
    expect(JSON.stringify(IMPACTO)).not.toMatch(/desaparecid/i);
  });
  it("valor nulo sigue nulo (nunca cero) y las unidades de vivienda no se mezclan", () => {
    expect(indicador("S-ESTABLECIMIENTOS").valor).toBeNull();
    expect(indicador("S-ESTABLECIMIENTOS").certeza).toBe("NOT VERIFIED");
    expect([indicador("V-EMSN188").unidad, indicador("V-MINVU-CATASTRO").unidad, indicador("P-FIBE").unidad]).toEqual(["edificaciones", "unidades", "hogares / personas"]);
  });
});

describe("fechas del panel", () => {
  it("muestra día-mes-año con hora legible", () => {
    expect(fecha("2024-02-05T15:12Z (imagen PNEO)")).toBe("05-02-2024 15:12 UTC (imagen PNEO)");
    expect(fecha("2024-02-12T13:30-03:00")).toBe("12-02-2024 13:30 Chile");
  });
});
