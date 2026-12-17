import { describe, expect, it } from "vitest";
import places from "../../../data/monitor/places.json";
import { ventanaEstable } from "../capas.ts";
import { DATA, NARR } from "../datos.ts";
import { HOUR, parseT, windUV } from "../model.ts";
import { indicador } from "../impacto.ts";
import { publicadoHasta } from "../publicado.ts";
import { anguloCorto, buscar, cifrasCobertura, describirCelda, haciaDe, vientoEn } from "../territorio.ts";

const t = parseT("2024-02-02T18:00Z");
const caja = (): [number, number, number, number] => [-71.5, -33.1, -71.4, -33];

describe("línea temporal: la escala no se desliza bajo el cursor", () => {
  const a = parseT("2024-01-26T00:00Z");
  const z = parseT("2024-02-06T23:00Z");
  it("mientras la hora siga visible se conserva la ventana; al salir se recoloca", () => {
    const w = ventanaEstable(a, z, t, 24, null);
    for (let x = w[0]; x <= w[1]; x += HOUR) expect(ventanaEstable(a, z, x, 24, w)).toBe(w);
    const fuera = ventanaEstable(a, z, w[1] + HOUR, 24, w);
    expect(fuera).not.toBe(w);
    expect(w[1] + HOUR).toBeGreaterThanOrEqual(fuera[0]);
    expect(w[1] + HOUR).toBeLessThanOrEqual(fuera[1]);
    expect(ventanaEstable(a, z, t, 6, w)[1] - ventanaEstable(a, z, t, 6, w)[0]).toBe(6 * HOUR);
  });
});

describe("rosa de los vientos", () => {
  it("procedencia y desplazamiento son opuestos: viento del sur se desplaza al norte", () => {
    expect(haciaDe(180)).toBe(0);
    expect(haciaDe(270)).toBe(90);
    const { u, v } = windUV(10, 180);
    expect(Math.abs(u)).toBeLessThan(1e-9);
    expect(v).toBeGreaterThan(0); // las partículas y flechas avanzan hacia el norte
  });
  it("sin celda usa la estación; con celda y DMC la declara referencia regional", () => {
    const a = vientoEn(NARR, null, "dmc", t);
    expect(a.referencia).toContain("Rodelillo");
    expect(a.haciaDeg).toBe(haciaDe(a.desdeDeg!));
    expect(vientoEn(NARR, "VP-017", "dmc", t).referencia).toContain("no medida en la celda");
  });
  it("fuera de cobertura o sin viento en la fuente: datos insuficientes, sin valores", () => {
    for (const [id, f] of [["EXT r-2 c1", "era5"], ["VP-017", "era5land"]] as const) {
      const x = vientoEn(NARR, id, f, t);
      expect(x.insuficiente, `${id} ${f}`).toBeTruthy();
      expect([x.kmh, x.desdeDeg, x.haciaDeg]).toEqual([null, null, null]);
    }
    const dentro = vientoEn(NARR, "VP-017", "era5", t);
    expect(dentro.insuficiente).toBeNull();
    expect(dentro.referencia).toContain("nodo");
  });
});

describe("tooltip, búsqueda y cobertura", () => {
  it("el tooltip dice criterios, fuente y cobertura sin llamar medición local a la estación", () => {
    const d = describirCelda(NARR, places, "VP-017", "dmc", t)!;
    expect(d.criterios).toHaveLength(3);
    expect(d.criterios[1]!.txt).toContain("HR del aire");
    expect(d.cobertura).toContain("referencia regional");
    expect(describirCelda(NARR, places, "EXT r-2 c1", "era5", t)!.cobertura).toContain("fuera de cobertura");
    expect(describirCelda(NARR, places, "V3-r3c8", "era5land", t)!.cobertura).toContain("sin viento");
  });
  it("busca por identificador (con variantes) y por lugar", () => {
    expect(buscar(NARR, places, "vp-017", caja)!.id).toBe("VP-017");
    expect(buscar(NARR, places, "17", caja)!.id).toBe("VP-017");
    expect(buscar(NARR, places, "ext r-2 c1", caja)!.id).toBe("EXT r-2 c1");
    expect(buscar(NARR, places, "v3-r3c8", caja)!.id).toBe("V3-r3c8");
    expect(buscar(NARR, places, "quilpue", caja)!.etiqueta).toBe("Quilpué");
    expect(buscar(NARR, places, "nada que exista", caja)).toBeNull();
  });
  it("cifras acreditadas de las 207 celdas", () => {
    expect(cifrasCobertura()).toEqual({ total: 207, temperatura: 199, humedad: 199, viento: 92, tresEra5: 84, soloNoaa: 8, parcial: 115, sinInformacion: 8 });
  });
});

describe("delta del auditor", () => {
  it("rosa y estación leen la misma dirección: el promedio de 10 min en las 288 h", () => {
    for (let i = 0; i < DATA.estacion.serie.windDirFrom.length; i++) {
      const x = Date.parse("2024-01-26T00:00Z") + i * HOUR;
      const v = vientoEn(NARR, null, "dmc", x);
      if (v.insuficiente) continue;
      expect(v.desdeDeg, `hora ${i}`).toBe(DATA.estacion.serie.windDirFrom[i]);
    }
  });
  it("electricidad usa una sola unidad en todas las vistas", () => {
    expect(publicadoHasta(Date.parse("2026-01-01T00:00Z")).find((p) => p.indicador.id === "U-ELECTRICIDAD")!.balance!.unidad).toBe("empalmes (clientes)");
    expect(indicador("U-ELECTRICIDAD").unidad).toBe("clientes");
  });
  it("la flecha gira por el lado corto", () => {
    expect(anguloCorto(350, 10)).toBe(370);
    expect(anguloCorto(10, 350)).toBe(-10);
    expect(anguloCorto(370, 0)).toBe(360);
    for (let a = -720; a <= 720; a += 37) for (let b = 0; b < 360; b += 29) expect(Math.abs(anguloCorto(a, b) - a)).toBeLessThanOrEqual(180);
  });
});
