import { describe, expect, it } from "vitest";
import raw from "../../../data/monitor/feb2024.json";
import narr from "../../../data/monitor/narrativa.json";
import per from "../../../data/monitor/perimetro.json";
import afe from "../../../data/monitor/afectacion.json";
import placesRaw from "../../../data/monitor/places.json";
import { assign } from "../../../shared/geo/geo-core.ts";
import { lonLatToUtm, utmToLonLat } from "../../../tools/monitor/utm.ts";
import { HOUR, extensionIndex, hitsUpTo, parseT, riskCells, timebase } from "../model.ts";
import type { MonitorData } from "../model.ts";
import {
  CONFIRMADOS, annotationAlpha, dmcAt, esConfirmado, eventsNear, narrStart, nextEvent, nodeAt, prevEvent, previewAt, sectorActivo, DANO_EMSN188, timedEvents, usoExcedeQuemado,
} from "../narrative.ts";
import type { NarrData } from "../narrative.ts";

/** Umbrales del contrato sellado de Reserve A (> y <): solo para recontar sus propias cifras; el semáforo V3 usa ≥ y ≤. */
const criteriaStrict = (t: number | null, h: number | null, v: number | null) => ({ n: [t !== null && t > 30, h !== null && h < 30, v !== null && v > 30].filter(Boolean).length });

const D = raw as unknown as MonitorData;
const N = narr as unknown as NarrData;
const places = placesRaw as { name: string; lon: number; lat: number }[];
const ext = extensionIndex(D);
const tb = timebase(D);

describe("UTM 19 S", () => {
  it("ida y vuelta con error < 1 mm en la zona de estudio", () => {
    for (const [lon, lat] of [[-71.55, -33.05], [-71.5, -33.2], [-71.3, -32.95]] as const) {
      const [e, n] = lonLatToUtm(lon, lat);
      const [lo, la] = utmToLonLat(e, n);
      expect(Math.abs(lo - lon)).toBeLessThan(1e-8);
      expect(Math.abs(la - lat)).toBeLessThan(1e-8);
    }
  });
  it("un punto de daño EMSN188 cae en la matriz (contrato: en_matriz = True)", () => {
    const [lon, lat] = utmToLonLat(263888.328308, 6338929.433105);
    expect(assign(riskCells(D), lat, lon)).not.toBeNull();
  });
});

describe("datos narrativos (contrato de Reserve A)", () => {
  it("57 celdas: las 50 de la matriz y las 7 de la extensión con los mismos ids que el monitor", () => {
    expect(N.celdas.filter((c) => c.tipo === "matriz")).toHaveLength(50);
    const e = N.celdas.filter((c) => c.tipo === "extension").map((c) => c.id).sort();
    expect(e).toHaveLength(7);
    // Las 7 casillas del contrato son las que tienen detecciones en el monitor.
    expect(e).toEqual(ext.cells.map((c) => c.id).sort());
  });
  it("las hectáreas por celda suman las del manifiesto (matriz y extensión)", () => {
    const sum = (t: string) => N.celdas.filter((c) => c.tipo === t).reduce((a, c) => a + (c.ha.emsr715Del ?? 0), 0);
    expect(sum("matriz")).toBeCloseTo(N.meta.superficie.matriz_50_celdas.del_ha_dentro!, 0);
    expect(sum("extension")).toBeCloseTo(N.meta.superficie.extension_7_celdas.del_ha_dentro!, 0);
  });
  it("los 7275 puntos de daño están en las celdas y los contados por celda coinciden", () => {
    expect(afe.puntos.length / 3).toBe(7275);
    const tot = N.celdas.reduce((a, c) => a + c.dano.posible + c.dano.danado + c.dano.destruido, 0);
    expect(tot).toBe(7275);
  });
  it("el DMC de 15 min es contiguo (576 muestras) y T/HR coinciden con la serie horaria del monitor", () => {
    expect(N.meteo.dmc15.n).toBe(576);
    for (let h = 0; h < 144; h++) {
      expect(N.meteo.dmc15.tempC[h * 4]).toBeCloseTo(D.estacion.serie.tempC[h]!, 1);
      expect(N.meteo.dmc15.rh[h * 4]).toBeCloseTo(D.estacion.serie.rh[h]!, 0);
    }
  });
  it("el perímetro es posterior al evento: sin tiempo, 1016 polígonos de origen y ≥ 99 % dibujados", () => {
    expect(per.meta.poligonosFuente).toBe(1016);
    expect(per.meta.anillosDibujados / per.meta.poligonosFuente).toBeGreaterThan(0.99);
    expect(JSON.stringify(per)).not.toMatch(/"t":|timestamp/);
  });
  it("ningún instante cumple 30-30-30 estricto en el DMC (contrato) y el evento lo dice", () => {
    let todos = 0;
    for (let i = 0; i < N.meteo.dmc15.n; i++) if (criteriaStrict(N.meteo.dmc15.tempC[i] ?? null, N.meteo.dmc15.rh[i] ?? null, N.meteo.dmc15.windKmh[i] ?? null).n === 3) todos++;
    expect(todos).toBe(0);
    const ev = N.eventos.find((e) => e.id === "m-303030")!;
    expect(ev.titulo).toMatch(/nunca coinciden/);
  });
});

describe("evidencia y anotaciones", () => {
  it("lo pendiente del investigador no tiene hora, no tiene fuente y no es un hecho", () => {
    const p = N.eventos.filter((e) => e.evidencia === "pendiente-investigador");
    expect(p.map((e) => e.id).sort()).toEqual(["r-control", "r-hito"]);
    for (const e of p) {
      expect(e.t).toBeNull();
      expect(e.fuente).toBeNull();
      expect(annotationAlpha(e, tb.endMs)).toBe(0);
    }
  });
  it("solo están confirmados los 5 acontecimientos del CONFIRMADOS del dataset V2.1; prensa, reportado, pendiente y lecturas del monitor nunca", () => {
    expect([...CONFIRMADOS].sort()).toEqual(["a-conaf", "a-danos", "a-perimetro", "d-firms-paso1", "d-goes"]);
    for (const e of N.eventos) {
      if (e.evidencia === "reportado-prensa" || e.evidencia === "reportado" || e.evidencia === "pendiente-investigador" || e.id.startsWith("m-") || e.id.startsWith("s-")) expect(esConfirmado(e.id), e.id).toBe(false);
    }
  });
  it("cada acontecimiento con hora cita una fuente, salvo lo reportado que cita el informe", () => {
    for (const e of timedEvents(N)) expect(e.fuente).not.toBeNull();
  });
  it("opacidad: 0 antes, rampa de entrada, plena, y se desvanece al final", () => {
    const ev = N.eventos.find((e) => e.id === "d-goes")!;
    const t = parseT(ev.t!);
    expect(annotationAlpha(ev, t - 1)).toBe(0);
    expect(annotationAlpha(ev, t)).toBe(0);
    expect(annotationAlpha(ev, t + HOUR / 6)).toBeCloseTo(0.5, 5);
    expect(annotationAlpha(ev, t + 2 * HOUR)).toBe(1);
    expect(annotationAlpha(ev, t + 4.5 * HOUR)).toBeCloseTo(0.5, 5);
    expect(annotationAlpha(ev, t + 6 * HOUR)).toBe(0);
  });
});

describe("línea temporal: vista previa sin inventar resolución", () => {
  it("dmcAt devuelve la última muestra de 15 min (no interpola) y null fuera de la serie", () => {
    const t = Date.UTC(2024, 1, 2, 15, 7, 30);
    const s = dmcAt(N, t)!;
    expect(s.sampleMs).toBe(Date.UTC(2024, 1, 2, 15, 0));
    expect(s.sampleMs % (15 * 60_000)).toBe(0);
    expect(s.sampleMs).toBeLessThanOrEqual(t);
    expect(dmcAt(N, narrStart(N) - 1)).toBeNull();
    expect(dmcAt(N, Date.UTC(2024, 1, 6, 0, 0))).toBeNull();
  });
  it("ERA5 horario: nodo y muestra vigente, ERA5-Land sin viento", () => {
    const t = Date.UTC(2024, 1, 2, 15, 40);
    const e = nodeAt(N.meteo.era5, N.meteo.era5[0]!.id, t, narrStart(N))!;
    expect(e.sampleMs).toBe(Date.UTC(2024, 1, 2, 15, 0));
    const l = nodeAt(N.meteo.era5land, N.meteo.era5land[0]!.id, t, narrStart(N))!;
    expect(l.windKmh).toBeNull();
    expect(l.tempC).not.toBeNull();
  });
  it("previewAt agrega solo datos disponibles y cuenta detecciones sin interpolar", () => {
    const t = Date.UTC(2024, 1, 2, 19, 0);
    const p = previewAt(D, N, ext, places, t);
    expect(p.firmsTotal).toBe(hitsUpTo(D.firms, t).length);
    expect(p.firmsUltimas6h).toBeLessThanOrEqual(p.firmsTotal);
    expect(p.dmc!.sampleMs).toBeLessThanOrEqual(t);
    expect(p.fase).toBe("evento");
    expect(previewAt(D, N, ext, places, Date.UTC(2024, 1, 1, 12, 0)).fase).toBe("previo");
  });
  it("navegación entre acontecimientos: siguiente y anterior son estrictos y ordenados", () => {
    const ts = timedEvents(N).map((e) => parseT(e.t!));
    expect([...ts].sort((a, b) => a - b)).toEqual(ts);
    let t = tb.startMs;
    let guard = 0;
    for (let e = nextEvent(N, t); e && guard < 50; e = nextEvent(N, t), guard++) {
      expect(parseT(e.t!)).toBeGreaterThan(t);
      t = parseT(e.t!);
    }
    expect(nextEvent(N, tb.endMs)).toBeNull();
    expect(prevEvent(N, tb.startMs)).toBeNull();
    const goes = parseT(N.eventos.find((e) => e.id === "d-goes")!.t!);
    expect(eventsNear(N, goes, 0).map((e) => e.id)).toContain("d-goes");
  });
});

describe("evolución progresiva: las detecciones activas no crecen de forma monótona", () => {
  it("el conteo de detecciones en las últimas 6 h sube y baja a lo largo de la ventana", () => {
    let ups = 0;
    let downs = 0;
    let prev = 0;
    for (let t = tb.startMs; t <= tb.endMs; t += HOUR) {
      const n = D.firms.filter((h) => {
        const ms = parseT(h.t);
        return ms <= t && t - ms <= 6 * HOUR;
      }).length;
      if (n > prev) ups++;
      if (n < prev) downs++;
      prev = n;
    }
    expect(ups).toBeGreaterThan(0);
    expect(downs).toBeGreaterThan(0);
  });
  it("sectorActivo es null sin detecciones y cita un lugar OSM solo como referencia", () => {
    expect(sectorActivo(D, ext, places, tb.startMs)).toBeNull();
    const s = sectorActivo(D, ext, places, Date.UTC(2024, 1, 3, 6, 0))!;
    expect(s.n).toBeGreaterThan(0);
    expect(s.id).toMatch(/^(VP-\d{3}|EXT r-?\d+ c-?\d+)$/);
  });
});

describe("V2.1 · hallazgos del auditor", () => {
  const ev = (id: string) => N.eventos.find((e) => e.id === id)!;
  it("CONAF Las Tablas es una capa retrospectiva sin hora: no está en la línea temporal ni lleva meteorología", () => {
    const e = ev("a-conaf");
    expect(e.t).toBeNull();
    expect(timedEvents(N).map((x) => x.id)).not.toContain("a-conaf");
    expect(e.ancla).not.toBeNull();
    expect(e.texto).toMatch(/sin hora/);
    expect(e.texto).not.toMatch(/°C|km\/h|humedad/i);
    expect(annotationAlpha(e, tb.endMs)).toBe(0);
  });
  it("el primer paso S-NPP es un empate: N simultáneas, conteo por celda y sin «primera» celda ni detección única", () => {
    expect(N.eventos.some((e) => e.id === "d-firms-primera" || e.id === "d-firms-grilla")).toBe(false);
    const e = ev("d-firms-paso1");
    const t1 = D.firms[0]!.t;
    const simult = D.firms.filter((h) => h.t === t1);
    expect(e.titulo).toContain("73 detecciones simultáneas");
    expect(e.titulo).toContain(`${simult.length} en el encuadre`);
    expect(simult.length).toBe(62);
    expect(N.meta.firms.primerPasoRegional).toBe(73);
    const porCelda = new Map<string, number>();
    D.firms.forEach((h, i) => {
      if (h.t === t1) porCelda.set(h.cell ?? ext.hitExt[i]!, (porCelda.get(h.cell ?? ext.hitExt[i]!) ?? 0) + 1);
    });
    for (const [id, n] of porCelda) expect(e.texto).toMatch(new RegExp(`${id}: [0-9]+ / ${n} / [0-9]+`));
    expect(porCelda.get("VP-017")).toBe(13);
    expect(e.texto).toMatch(/VP-017 \(13\), VP-007 \(2\), VP-048 \(1\)/);
    expect(e.texto).toMatch(/No hay una «primera» detección ni una «primera» celda/);
    expect(e.ancla).toBeNull();
  });
  it("la serie FIRMS rotula su denominador: 519 regionales, 460 en el encuadre y el perímetro, con la cifra del auditor como reportada", () => {
    expect(N.meta.firms.regionalEnVentana).toBe(519);
    expect(N.meta.firms.enEncuadre).toBe(460);
    expect(D.firms).toHaveLength(460);
    expect(N.meta.firms.dentroDelPerimetroFinal).toBe(271);
    expect(N.meta.firms.primerPasoEnPerimetro).toBe(56);
    expect(N.meta.firms.nota).toMatch(/no es la evolución del evento/);
  });
  it("crono-02/04/08 son «reportado por prensa (fuente secundaria)» y no se confirman", () => {
    for (const id of ["crono-02", "crono-04", "crono-08"]) {
      expect(ev(id).evidencia).toBe("reportado-prensa");
      expect(ev(id).titulo).toMatch(/^Reportado por prensa \(fuente secundaria\)/);
      expect(esConfirmado(id)).toBe(false);
    }
    expect(N.eventos.some((e) => e.id === "crono-05" || e.id === "crono-06")).toBe(false);
  });
  it("m-temp-30 se rotula como estación meteorológica (no es foco) y su celda es VP-021", () => {
    expect(ev("m-temp-30").titulo).toMatch(/^Estación meteorológica \(no es foco\)/);
    expect(ev("m-temp-30").sector).toMatch(/no es un foco, una ignición ni una celda afectada/);
    expect(N.meta.estacionCelda).toBe("VP-021");
  });
  it("GOES y CONAF caen en EXT r-2 c1, al sur de la matriz; 30-30-30 menciona NOAA", () => {
    expect(ev("d-goes").sector).toMatch(/EXT r-2 c1/);
    expect(ev("a-conaf").sector).toMatch(/EXT r-2 c1/);
    const [lon, lat] = ev("d-goes").ancla!;
    expect(assign(riskCells(D), lat, lon)).toBeNull();
    expect(ev("m-303030").texto).toMatch(/NOAA/);
  });
  it("ninguna muestra del DMC llega a rojo (3 de 3) ni con el viento instantáneo ni con el de 10 min", () => {
    let rojos = 0;
    for (let i = 0; i < N.meteo.dmc15.n; i++) if (criteriaStrict(N.meteo.dmc15.tempC[i] ?? null, N.meteo.dmc15.rh[i] ?? null, N.meteo.dmc15.windKmh[i] ?? null).n === 3) rojos++;
    expect(rojos).toBe(0);
  });
  it("cada celda lee de verdad su nodo ERA5 y ERA5-Land (ids de cobertura resueltos contra las series)", () => {
    const start = narrStart(N);
    const t = Date.UTC(2024, 1, 3, 12, 0);
    for (const c of N.celdas) {
      expect(nodeAt(N.meteo.era5, c.nodos.era5!.nodo, t, start), `${c.id} ERA5`).not.toBeNull();
      expect(nodeAt(N.meteo.era5land, c.nodos.era5land!.nodo, t, start), `${c.id} ERA5-Land`).not.toBeNull();
    }
  });
  it("el conteo por celda del primer paso coincide con el contrato V2.1 (regional 73, encuadre 62, perímetro 56)", () => {
    const e = N.eventos.find((x) => x.id === "d-firms-paso1")!;
    expect(e.texto).toContain("EXT r-2 c1: 30 / 19 / 26");
    expect(e.texto).toContain("EXT r-1 c1: 25 / 25 / 19");
    expect(e.texto).toContain("VP-017: 13 / 13 / 9");
    expect(e.texto).toContain("VP-007: 2 / 2 / 2");
    expect(e.texto).toContain("VP-048: 1 / 1 / 0");
    expect(e.texto).toContain("56 dentro del perímetro final");
  });
  it("el semáforo por celda trae las 57 celdas × 3 fuentes y el resumen de la ventana coincide con las series", () => {
    expect(N.celdas).toHaveLength(57);
    const start = narrStart(N);
    for (const c of N.celdas) {
      expect(c.semaforo.era5land.gris, c.id).toBe(144);
      expect(c.semaforo.era5land.evaluables).toBe(2);
      expect(c.semaforo.dmc.rojo).toBe(0);
      expect(c.semaforo.dmc.ambarInst).toBe(11);
      expect(c.semaforo.dmc.estacionFisica).toBe(c.id === "VP-021");
      // ERA5: ámbar/rojo/verde recontados con las series horarias del nodo más cercano de la celda.
      const nd = N.meteo.era5.find((n) => n.id === c.nodos.era5!.nodo)!;
      let amb = 0;
      let roj = 0;
      for (let i = 0; i < nd.tempC.length; i++) {
        const n = criteriaStrict(nd.tempC[i] ?? null, nd.rh[i] ?? null, nd.windKmh![i] ?? null).n;
        if (n === 3) roj++;
        else if (n === 2) amb++;
      }
      expect(roj, `${c.id} rojo`).toBe(c.semaforo.era5.rojo);
      expect(amb, `${c.id} ámbar`).toBe(c.semaforo.era5.ambarInst);
      expect(nd.id).toBe(c.nodos.era5!.nodo);
      void start;
    }
  });
  it("DMC: las 11 muestras ámbar con viento instantáneo se recuentan desde la serie de 15 min", () => {
    let amb = 0;
    for (let i = 0; i < N.meteo.dmc15.n; i++) if (criteriaStrict(N.meteo.dmc15.tempC[i] ?? null, N.meteo.dmc15.rh[i] ?? null, N.meteo.dmc15.windKmh[i] ?? null).n === 2) amb++;
    expect(amb).toBe(N.celdas[0]!.semaforo.dmc.ambarInst);
  });
  it("el dataset está sellado (revisión 4) y las EXT del sur leen el nodo correcto (P2-2, P2-5)", () => {
    const m = N.meta as unknown as { sello: { sellado: boolean; noCoinciden: string[] } };
    expect(m.sello.sellado).toBe(true);
    expect(m.sello.noCoinciden).toEqual([]);
    const c = N.celdas.find((x) => x.id === "EXT r-2 c1")!;
    expect(c.nodos.era5!.nodo).toBe("-33.25,-71.5");
    expect(c.nodos.era5!.km).toBeCloseTo(6.618, 2);
    expect(c.nodos.era5land!.nodo).toBe("-33.2,-71.5");
    expect(c.nodos.era5land!.km).toBeCloseTo(1.9, 1);
    expect(N.eventos.find((e) => e.id === "d-firms-paso1")!.texto).toMatch(/el perímetro final se extiende al sur del encuadre/);
  });
  it("narrativa.json lleva el identificador literal del sello", () => {
    expect((N.meta as unknown as { id: string }).id).toBe("SAPI-OP07-NARRATIVA-V2.5-FINAL");
  });
  it("adenda V2.3: usos por celda recortados al perímetro; suman 8.718,17 ha y ninguna celda excede lo quemado", () => {
    const u = N.meta.usoDentroDelPerimetro;
    expect(u.sumaHa).toBeCloseTo(8718.17, 2);
    expect(u.bosqueHa).toBeCloseTo(2947.92, 2);
    let total = 0;
    let bosque = 0;
    for (const c of N.celdas) {
      expect(usoExcedeQuemado(c), c.id).toBe(0);
      total += Object.values(c.usoNatural).reduce((x, y) => x + y, 0);
      bosque += (c.usoNatural["Bosques"] ?? 0) + (c.usoNatural["Bosque de hoja ancha"] ?? 0);
    }
    expect(Math.abs(total - 8718.17)).toBeLessThan(0.5);
    expect(Math.abs(bosque - u.bosqueHa)).toBeLessThan(0.5);
    const de = (id: string) => Object.values(N.celdas.find((c) => c.id === id)!.usoNatural).reduce((x, y) => x + y, 0);
    expect(de("VP-037")).toBeCloseTo(191.86, 1);
    expect(de("VP-038")).toBe(0);
    expect(de("VP-043")).toBeCloseTo(51.31, 1);
    expect(N.celdas.find((c) => c.id === "VP-037")!.usoCapaCompletaHa).toBeCloseTo(624.43, 1);
    expect(N.celdas.reduce((x, c) => x + c.usoCapaCompletaHa, 0)).toBeCloseTo(9967.75, 0);
    expect(N.meta.adendaUsos.celdasCorregidas).toBe(8);
    // La salvaguarda sigue detectando una tabla sin recortar.
    expect(usoExcedeQuemado({ usoNatural: { Bosques: 100 }, ha: { emsr715Del: 10, emsr715Gra: 10 } })).toBeCloseTo(90, 5);
  });
  it("V2.2: cada nodo ERA5 declara la incertidumbre de la serie elegida", () => {
    for (const n of N.meteo.era5) expect(N.meta.era5Incertidumbre[n.id], n.id).toBeDefined();
    expect(Math.max(...Object.values(N.meta.era5Incertidumbre).map((x) => x.rangoMaxC))).toBeCloseTo(4.9, 1);
    expect(Object.values(N.meta.era5Incertidumbre).reduce((a, x) => a + x.horasCambianT30, 0)).toBe(37);
    expect((N.meta as unknown as { sello: { archivosListados: number; sellado: boolean } }).sello).toMatchObject({ archivosListados: 371, sellado: true });
  });
  it("daño EMSN188: 1 = posible daño, 2 = dañado, 3 = destruido, con los conteos de la Tabla 4-1 (no la equivalencia inversa)", () => {
    expect(Object.fromEntries(DANO_EMSN188.map((x) => [x.codigo, x.etiqueta]))).toEqual({ 1: "posible daño", 2: "dañado", 3: "destruido" });
    const tot = N.celdas.reduce((a, c) => ({ posible: a.posible + c.dano.posible, danado: a.danado + c.dano.danado, destruido: a.destruido + c.dano.destruido }), { posible: 0, danado: 0, destruido: 0 });
    expect(tot).toEqual({ posible: 1011, danado: 570, destruido: 5694 });
    const crudos = [0, 0, 0, 0];
    for (let k = 2; k < afe.puntos.length; k += 3) crudos[afe.puntos[k]!]!++;
    expect(crudos.slice(1)).toEqual([1011, 570, 5694]);
    expect(DANO_EMSN188.find((x) => x.etiqueta === "destruido")!.color).toBe("#D6372F");
    expect(N.eventos.find((e) => e.id === "a-danos")!.texto).toMatch(/5\.694 destruidas, 570 dañadas y 1\.011 con posible daño/);
  });
});
