import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sellado from "../../../data/monitor/narrativa.json";
import { DATA, FIN_DETECCIONES, NARR, PREVIA } from "../datos.ts";
import { EVOLUCION, envolventesEn, goesEn } from "../evolucion.ts";
import { EXPERIMENTAL, cobertura, comoCeldas } from "../experimental.ts";
import { IMPACTO, visibles } from "../impacto.ts";
import { HOUR, parseT, timebase } from "../model.ts";
import type { NarrCell, NarrData } from "../narrative.ts";
import { publicadaEn, publicadoHasta } from "../publicado.ts";
import { estadosEn, evaluar, persistencia, resumen, serieCelda } from "../semaforo.ts";

const tb = timebase(DATA);
const t = (s: string) => parseT(s);

// -------- Datos SINTÉTICOS: existen solo dentro de estas pruebas; nunca se escriben en data/ ni los importa la app.
function sintetico(temps: (number | null)[], rhs: (number | null)[], winds: (number | null)[]): { narr: NarrData; celda: NarrCell } {
  const celda = { id: "SINT-1", lat: -33, lon: -71.4, nodos: { dmc: { nodo: "x", km: 0 }, era5: null, era5land: null, noaa: null } } as unknown as NarrCell;
  const dmc15 = { inicio: "2000-01-01T00:00Z", pasoMin: 15, n: temps.length, tempC: temps, rh: rhs, windKmh: winds, wind10Kmh: winds, windDirFrom: winds.map(() => 0) };
  return { narr: { meteo: { dmc15, inicio: { era5: dmc15.inicio, era5land: dmc15.inicio }, era5: [], era5land: [], noaa: [] }, celdas: [celda] } as unknown as NarrData, celda };
}

describe("motor general del semáforo (datos sintéticos de prueba)", () => {
  it.each([
    [29.9, 30.1, 29.9, 0, "verde"],
    [30, 30.1, 29.9, 1, "amarillo"],
    [29.9, 30, 29.9, 1, "amarillo"],
    [29.9, 30.1, 30, 1, "amarillo"],
    [30, 30, 29.9, 2, "naranja"],
    [30, 30.1, 30, 2, "naranja"],
    [29.9, 30, 30, 2, "naranja"],
    [30, 30, 30, 3, "rojo"],
    [45, 5, 90, 3, "rojo"],
  ])("T %s · HR %s · viento %s → %s de 3 (%s)", (temp, rh, wind, n, estado) => {
    expect(evaluar(temp, rh, wind)).toMatchObject({ n, estado });
  });
  it.each([[null, 10, 50], [40, null, 50], [40, 10, null], [null, null, null]])("faltante (%s, %s, %s) → gris", (a, b, c) => {
    expect(evaluar(a, b, c).estado).toBe("gris");
  });
  it("un 3/3 legítimo se propaga a mapa, resumen, rachas y primera hora", () => {
    const { narr, celda } = sintetico([20, 31, 31, 31, 20], [60, 20, 20, 20, 60], [5, 40, 40, 40, 5]);
    const s = serieCelda(narr, celda, "dmc")!;
    expect(resumen(s)).toMatchObject({ maxN: 3, primeraMaxMs: s.muestras[1]!.ms });
    expect(resumen(s).horas.rojo).toBeCloseTo(0.75);
    expect(resumen(s).maxRachaH.h3).toBeCloseTo(0.75);
    expect(persistencia(s, 3)).toMatchObject({ mismoEstadoH: 0.75, h3: 0.75 });
    expect(estadosEn(narr, "dmc", s.muestras[2]!.ms).get("SINT-1")).toEqual({ estado: "rojo", n: 3 });
  });
  it("el generador no prohíbe un 3/3", () => {
    expect(readFileSync("tools/monitor/build-narrative-data.ts", "utf8")).not.toMatch(/throw new Error\([^)]*3\/3/);
  });
});

describe("regresión e integridad del dataset histórico", () => {
  it("ninguna celda de ninguna malla ni fuente alcanza 3 de 3 entre el 26-ene y el fin de la ventana", () => {
    for (const c of [...NARR.celdas, ...comoCeldas(NARR)]) for (const f of ["dmc", "era5", "era5land"] as const) expect(resumen(serieCelda(NARR, c, f)!).horas.rojo, `${c.id} ${f}`).toBe(0);
  });
  it("288 h desde el 26-ene: tramos añadidos antes y después, las series selladas no cambian", () => {
    const S = sellado as unknown as NarrData;
    const antes = PREVIA.dmc15.tempC.length;
    expect([antes, PREVIA.post.dmc15.tempC.length]).toEqual([480, 96]);
    expect(NARR.meteo.dmc15.n).toBe(1152);
    expect(NARR.meteo.dmc15.tempC.slice(antes, antes + S.meteo.dmc15.n)).toEqual(S.meteo.dmc15.tempC);
    expect(NARR.meteo.dmc15.wind10Kmh.slice(antes, antes + S.meteo.dmc15.n)).toEqual(S.meteo.dmc15.wind10Kmh);
    for (const f of ["era5", "era5land"] as const)
      NARR.meteo[f].forEach((x, k) => {
        expect(x.tempC, x.id).toHaveLength(288);
        expect(x.tempC.slice(120, 264), x.id).toEqual(S.meteo[f][k]!.tempC);
      });
    expect([tb.startMs, tb.endMs, tb.steps]).toEqual([t("2024-01-26T00:00Z"), t("2024-02-06T23:00Z"), 288]);
    expect(DATA.estacion.serie.tempC).toHaveLength(288);
    for (const x of DATA.era5.nodos) expect(x.windKmh).toHaveLength(288);
    // La hora i de la serie horaria es la muestra :00 de la estación en el mismo instante.
    for (const i of [0, 119, 120, 263, 264, 287]) expect(DATA.estacion.serie.tempC[i], `hora ${i}`).toBe(NARR.meteo.dmc15.tempC[i * 4]);
    expect(parseT(DATA.firms[0]!.t)).toBeGreaterThanOrEqual(t("2024-01-31T00:00Z"));
    expect(parseT(DATA.firms[DATA.firms.length - 1]!.t)).toBeLessThanOrEqual(FIN_DETECCIONES);
  });
  it("DMC en 288 h: 13 muestras con 2 de 3 (igual que el recuento de Reserve A)", () => {
    expect(serieCelda(NARR, NARR.celdas[0]!, "dmc")!.muestras.filter((m) => m.n === 2)).toHaveLength(13);
  });
});

describe("matriz experimental: evaluable donde hay datos y sin observaciones inventadas", () => {
  const celdas = comoCeldas(NARR);
  it("207 celdas; DMC 1 serie, ERA5 84 evaluables con 4 o menos series, ERA5-Land ninguna evaluable", () => {
    expect(cobertura(NARR, celdas, "dmc")).toEqual({ celdas: 207, evaluables: 207, conDatos: 207, series: 1 });
    const era = cobertura(NARR, celdas, "era5");
    expect(era.evaluables).toBe(EXPERIMENTAL.celdas.filter((c) => c.cobertura.era5).length);
    expect(era.evaluables).toBe(84);
    expect(era.series).toBeLessThanOrEqual(4);
    expect(EXPERIMENTAL.celdas.filter((c) => c.categoria === "parcial")).toHaveLength(115);
    const land = cobertura(NARR, celdas, "era5land");
    expect(land.evaluables).toBe(0);
    expect(land.conDatos).toBe(EXPERIMENTAL.celdas.filter((c) => c.cobertura.era5land).length);
  });
});

describe("evolución representada en la reproducción", () => {
  it("los 1.489 píxeles GOES de 122 imágenes se muestran en algún instante del reloj", () => {
    const vistos = new Set<unknown>();
    for (let x = tb.startMs; x <= tb.endMs; x += HOUR / 4) for (const g of goesEn(x)) vistos.add(g);
    expect(EVOLUCION.goes).toHaveLength(1489);
    expect(vistos.size).toBe(1489);
    expect(new Set(EVOLUCION.goes.map((g) => g[0])).size).toBe(122);
  });
  it("los 54 grupos temporales FIRMS tienen envolvente visible en algún instante", () => {
    const vistos = new Set<string>();
    for (let x = tb.startMs; x <= tb.endMs; x += HOUR) for (const e of envolventesEn(x, 12)) vistos.add(e.grupo);
    expect(PREVIA.grupos).toHaveLength(54);
    expect(vistos.size).toBe(54);
    expect(PREVIA.grupos.reduce((a, g) => a + g.n, 0)).toBe(519);
  });
});

describe("impacto publicado hasta un instante", () => {
  const con = (iso: string) => Object.fromEntries(publicadoHasta(Date.parse(iso)).filter((p) => p.balance).map((p) => [p.indicador.id, p.balance!]));
  it("antes de la primera publicación acreditada no hay ningún balance", () => {
    expect(Object.keys(con("2024-02-04T11:00-03:00"))).toEqual([]);
  });
  it("cada cifra aparece solo después de su publicación", () => {
    expect(Object.keys(con("2024-02-04T12:00-03:00"))).toEqual(["A-JARDIN-BOTANICO"]);
    expect(con("2024-02-04T18:00-03:00")["H-FALLECIDOS"]).toMatchObject({ valor: "99", certeza: "REPORTED" });
    const d5 = con("2024-02-05T08:00-03:00");
    expect(d5["T-SUPERFICIE"]!.valor).toBe("8.500");
    expect(d5["V-MINVU-CATASTRO"]).toMatchObject({ valor: "3.000–6.000" });
    expect(d5["V-MINVU-CATASTRO"]!.emisor).toContain("CONAF");
    expect(d5["V-EMSN188"]).toBeUndefined();
    expect(d5["P-FIBE"]).toBeUndefined();
  });
  it("al final de la ventana aparece lo publicado hasta entonces y nada posterior", () => {
    const fin = Object.values(Object.fromEntries(publicadoHasta(tb.endMs).filter((p) => p.balance).map((p) => [p.indicador.id, p.balance!.valor])));
    expect(fin).not.toContain("138");
    // El 6-feb 10:41 (Chile) el SML publicó 123 y la ventana de 288 h llega a las 20:00 de ese día.
    expect(fin).toContain("123");
    expect(publicadoHasta(Date.parse("2026-01-01T00:00Z")).find((p) => p.indicador.id === "H-FALLECIDOS")!.balance!.valor).toBe("138");
  });
  it("fechas sin hora o solo con mes se admiten al final del período; sin fecha, nunca", () => {
    expect(publicadaEn("2024-02-08")).toBe(Date.parse("2024-02-08T23:59:59-03:00"));
    expect(publicadaEn("2024-12")).toBeGreaterThan(Date.parse("2024-12-31T00:00Z"));
    expect(publicadaEn(null)).toBeNull();
  });
});

describe("P2-1: una revisión sin certeza propia no hereda la del indicador", () => {
  const en = (iso: string, id: string) => publicadoHasta(Date.parse(iso)).find((p) => p.indicador.id === id)!;
  it("la estimación preliminar de CONAF es REPORTED y se titula con su unidad y emisor, no con el catastro MINVU", () => {
    const { indicador: i, balance: b } = en("2024-02-05T08:00-03:00", "V-MINVU-CATASTRO");
    expect(i.certeza).toBe("VERIFIED");
    expect(b).toMatchObject({ valor: "3.000–6.000", certeza: "REPORTED", titulo: "Viviendas con daño (preliminar) · CONAF Reporte 010" });
    expect(b!.titulo).not.toMatch(/MINVU|Ficha 2/);
  });
  it("la cifra de SENAPRED citada por OPS tampoco hereda VERIFIED", () => {
    expect(en("2024-02-09T00:00-03:00", "V-MINVU-CATASTRO").balance).toMatchObject({ valor: "1.500", certeza: "REPORTED", titulo: "Viviendas destruidas, Región de Valparaíso · SENAPRED, citado por OPS" });
  });
  it("la cifra vigente del catastro conserva su certeza y su título cuando ya está publicada", () => {
    const { indicador: i, balance: b } = en("2025-10-01T00:00-03:00", "V-MINVU-CATASTRO");
    expect(b).toMatchObject({ valor: "4.609", certeza: "VERIFIED", titulo: i.etiqueta });
  });
  it("en cualquier instante, VERIFIED solo aparece en la cifra vigente o en una alternativa que el contrato marca VERIFIED", () => {
    const instantes = IMPACTO.fuentes.map((f) => publicadaEn(f.publicada)).filter((x): x is number => x !== null);
    for (const x of instantes)
      for (const { indicador: i, balance: b } of publicadoHasta(x)) {
        if (!b || b.certeza !== "VERIFIED") continue;
        const vigente = b.titulo === i.etiqueta;
        const alternativa = i.alternativas?.some((a) => a.certeza === "VERIFIED" && b.titulo.endsWith(a.emisor));
        expect(vigente || alternativa, `${i.id} ${b.valor} ${b.titulo}`).toBe(true);
      }
  });
});

describe("P3-7 y P3-8", () => {
  it("las imágenes servidas coinciden con el hash registrado en los datos", () => {
    for (const m of IMPACTO.imagenes) expect(createHash("sha256").update(readFileSync(`public${m.web}`)).digest("hex"), m.id).toBe(m.reducida_sha256);
  });
  it("el panel sigue mostrar_en_panel del contrato, no una lista fija", () => {
    expect(visibles()).toHaveLength(14);
    const cambiados = IMPACTO.indicadores.map((i) => ({ ...i, mostrar_en_panel: i.id === "A-FAUNA" }));
    expect(visibles(cambiados).map((i) => i.id)).toEqual(["A-FAUNA"]);
  });
});
