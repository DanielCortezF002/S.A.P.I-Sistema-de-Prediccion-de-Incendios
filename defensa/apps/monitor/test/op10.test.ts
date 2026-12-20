import { describe, expect, it } from "vitest";
import { CAPAS, capaDe, rotuloGrupo } from "../capas.ts";
import { DATA, NARR } from "../datos.ts";
import { fichaEstacion, fichaEvento, numerar } from "../fichas.ts";
import { parseT, windUV } from "../model.ts";
import { evMs } from "../narrative.ts";
import { anguloCorto, haciaDe, vientoEn } from "../territorio.ts";

const t = parseT("2024-02-02T18:00Z");

describe("acontecimientos numerados y fichas", () => {
  const num = numerar(NARR);
  it("numeración cronológica sin huecos; lo sin hora va aparte y no recibe hora", () => {
    const conHora = NARR.eventos.filter((e) => e.t !== null).sort((a, b) => Number(num.get(a.id)) - Number(num.get(b.id)));
    conHora.forEach((e, i) => {
      expect(num.get(e.id)).toBe(String(i + 1));
      if (i) expect(evMs(e)).toBeGreaterThanOrEqual(evMs(conHora[i - 1]!));
    });
    for (const e of NARR.eventos.filter((x) => x.t === null)) {
      expect(num.get(e.id)).toMatch(/^S\d+$/);
      const f = fichaEvento(NARR, DATA, e.id)!;
      expect(f.filas.find((x) => x.rotulo === "Hora")!.valor).toBe("sin hora acreditada");
      expect(f.filas.map((x) => x.rotulo)).not.toContain("UTC");
    }
  });
  it("la ficha trae fecha, Chile, UTC, categoría, sector, celda, meteo, detecciones, fuente y verificación", () => {
    const f = fichaEvento(NARR, DATA, "d-goes")!;
    expect(f.filas.map((x) => x.rotulo)).toEqual(["Hora de Chile", "UTC", "Categoría", "Sector", "Celda", "Meteorología (estación DMC)", "Detecciones cercanas en el tiempo", "Fuente", "Verificación", "Publicación", "Coordenadas", "Topografía", "Método de adquisición", "Limitaciones", "Identificador", "Título en el registro", "Descripción original"]);
    expect(f.filas.find((x) => x.rotulo === "Celda")!.valor).toBe("EXT r-2 c1");
    expect(f.sobretitulo).toBe(`Acontecimiento ${num.get("d-goes")}`);
    expect(fichaEstacion(NARR, "Rodelillo", "330007", t).filas.find((x) => x.rotulo === "Ráfagas")!.valor).toContain("no las registra");
  });
  it("los reportes de prensa no cuentan como respuesta institucional acreditada", () => {
    for (const e of NARR.eventos.filter((x) => x.evidencia === "reportado-prensa")) expect(capaDe(e), e.id).not.toBe("respuesta");
    expect(NARR.eventos.filter((e) => e.t !== null && capaDe(e) === "respuesta")).toHaveLength(0);
    expect(CAPAS.map((c) => c.id)).toEqual(["meteo", "regla", "inicio", "detecciones", "territorio", "impacto", "respuesta"]);
  });
});

describe("conversión angular del viento", () => {
  it("para cualquier dirección, aguja, flechas y partículas van hacia procedencia + 180°", () => {
    for (let d = 0; d < 360; d += 5) {
      const { u, v } = windUV(10, d);
      const va = (Math.atan2(u, v) * 180) / Math.PI;
      expect((va + 360) % 360, `desde ${d}`).toBeCloseTo(haciaDe(d), 6);
      expect(Math.abs(anguloCorto(haciaDe(d), haciaDe((d + 10) % 360)) - haciaDe(d))).toBeCloseTo(10, 6);
    }
  });
  it("la rosa declara ráfaga solo cuando la fuente la mide y la cobertura de la lectura", () => {
    expect(vientoEn(NARR, null, "dmc", t)).toMatchObject({ rafagaKmh: null, cobertura: "un punto: la estación" });
    const era = vientoEn(NARR, "VP-017", "era5", t);
    expect(era.rafagaKmh).toBeGreaterThan(0);
    expect(era.cobertura).toContain("valor del nodo");
    expect(vientoEn(NARR, "EXT r-2 c1", "era5", t).cobertura).toBe("sin cobertura");
  });
});

describe("rótulo de marcadores agrupados", () => {
  it("primer número y cuántos agrupa", () => {
    expect(rotuloGrupo([4])).toBe("4");
    expect(rotuloGrupo([19, 18])).toBe("18 ×2");
    expect(rotuloGrupo([2, 3, 5, 12])).toBe("2 ×4");
  });
});
