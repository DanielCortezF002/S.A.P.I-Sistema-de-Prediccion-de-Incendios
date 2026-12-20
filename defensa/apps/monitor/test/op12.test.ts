import { describe, expect, it } from "vitest";
import { DATA, NARR } from "../datos.ts";
import { fichaDeteccion, fichaEvento, fichaPaso, horasFirms } from "../fichas.ts";
import { HOUR, parseT } from "../model.ts";
import { CONTEXTO_DESDE, INICIO_REPORTADO, NARRACION_HASTA, NARRACION_SEGUNDOS, TRAMOS, avanzar, horasPorSegundo, segundosEn, velocidadExplicita } from "../ritmo.ts";

describe("narración de 300 s con un solo reloj", () => {
  it("empieza 48 h antes del inicio reportado, dura 300 s y los tramos son contiguos", () => {
    expect(INICIO_REPORTADO - CONTEXTO_DESDE).toBe(48 * HOUR);
    expect(NARRACION_SEGUNDOS).toBe(300);
    expect(TRAMOS[0]!.desde).toBe(CONTEXTO_DESDE);
    expect(TRAMOS[TRAMOS.length - 1]!.hasta).toBe(NARRACION_HASTA);
    TRAMOS.slice(1).forEach((t, i) => expect(t.desde).toBe(TRAMOS[i]!.hasta));
  });
  it("avanzando cuadro a cuadro llega al final en 300 s, sin saltos ni retrocesos", () => {
    let t = CONTEXTO_DESDE;
    for (let i = 0; i < 300 * 60; i++) {
      const n = avanzar(t, 1 / 60);
      expect(n).toBeGreaterThan(t);
      expect(n - t).toBeLessThan(0.05 * HOUR);
      t = n;
    }
    expect(Math.abs(t - NARRACION_HASTA)).toBeLessThan(60_000);
    expect(avanzar(CONTEXTO_DESDE, 300)).toBeCloseTo(NARRACION_HASTA, -2);
    expect(segundosEn(NARRACION_HASTA)).toBeCloseTo(300, 6);
  });
  it("el período principal recibe más tiempo por hora histórica que cualquier otro", () => {
    const principal = TRAMOS[2]!;
    for (const t of TRAMOS) if (t !== principal) expect(horasPorSegundo(t), t.titulo).toBeGreaterThan(horasPorSegundo(principal));
    expect(principal.segundos).toBeGreaterThan(100);
    expect(velocidadExplicita(horasPorSegundo(principal))).toBe("1 s = 6 min históricos");
  });
  it("a ese ritmo cada imagen GOES permanece más de 1 s", () => {
    expect(10 / 60 / horasPorSegundo(TRAMOS[2]!)).toBeGreaterThan(1.5);
  });
});

describe("detecciones consultables y categorías sin hora", () => {
  it("las horas con FIRMS suman todas las detecciones y su ficha no habla de propagación", () => {
    const h = horasFirms(DATA);
    expect(h.reduce((a, x) => a + x.n, 0)).toBe(DATA.firms.length);
    const paso = h.find((x) => x.ms === parseT("2024-02-02T18:00Z"))!;
    const f = fichaPaso(NARR, DATA, paso.ms);
    expect(f.titulo).toBe("62 detecciones térmicas");
    expect(f.texto[0]).toContain("no representan propagación");
    expect(f.filas.find((x) => x.rotulo === "Celdas")!.valor).toContain("VP-017: 13");
    expect(fichaDeteccion(NARR, DATA, 0)!.filas.map((x) => x.rotulo)).toContain("Potencia radiativa");
    expect(fichaDeteccion(NARR, DATA, 999999)).toBeNull();
  });
  it("sin hora: retrospectivo y pendiente se distinguen; el estado 30-30-30 solo acompaña a lo que tiene hora", () => {
    const cat = (id: string) => fichaEvento(NARR, DATA, id)!.filas.find((x) => x.rotulo === "Categoría")!.valor;
    expect(cat("a-perimetro")).toBe("Resultado retrospectivo (sin hora)");
    expect(cat("r-control")).toBe("Pendiente de evidencia (sin hora)");
    expect(fichaEvento(NARR, DATA, "a-perimetro")!.estado).toBeUndefined();
    expect(fichaEvento(NARR, DATA, "m-hr-30")!.estado).toBe("naranja");
  });
});
