import { describe, expect, it } from "vitest";
import { deck } from "../../apps/presentacion/contenido/deck.ts";
import {
  avisoSeccion,
  cronoAlternar,
  cronoNuevo,
  cronoReiniciar,
  cronoSeccion,
  desfase,
  formatoTiempo,
  leerDuracion,
  presupuestos,
  sugerenciasRecorte,
  tiempoSeccion,
  transcurrido,
} from "../../apps/presentacion/motor/cronometro.ts";
import { clasificarGesto } from "../../apps/presentacion/motor/gestos.ts";
import {
  borrarRetorno,
  crearRetorno,
  destinoDemo,
  guardarRetorno,
  leerRetorno,
  leerVolver,
  urlDemo,
} from "../../apps/presentacion/motor/retorno.ts";
import { estadoInicial, reducir } from "../../apps/presentacion/motor/estado.ts";

const MIN = 60_000;

describe("cronómetro", () => {
  it("acumula solo mientras corre y por sección", () => {
    let c = cronoNuevo("1");
    c = cronoAlternar(c, 0);
    c = cronoSeccion(c, "2", 10_000);
    expect(tiempoSeccion(c, "1", 10_000)).toBe(10_000);
    c = cronoAlternar(c, 15_000); // pausa
    expect(transcurrido(c, 99_000)).toBe(15_000);
    c = cronoSeccion(c, "3", 20_000); // en pausa no imputa
    c = cronoAlternar(c, 30_000);
    expect(tiempoSeccion(c, "3", 31_000)).toBe(1_000);
    expect(transcurrido(c, 31_000)).toBe(16_000);
    expect(transcurrido(cronoReiniciar(c), 40_000)).toBe(0);
  });

  it("sin duración no hay presupuesto en minutos (nada fijo)", () => {
    expect(presupuestos(deck, null)).toBeNull();
    expect(desfase(deck, cronoNuevo(), 0, null, "1")).toBeNull();
    expect(sugerenciasRecorte(deck, "5", 10 * MIN, null)).toEqual([]);
  });

  it("presupuesto = duración × peso", () => {
    const p = presupuestos(deck, 20)!;
    expect(p["11"]).toBe(20 * MIN * 0.12);
    expect(Object.values(p).reduce((a, b) => a + b, 0)).toBeCloseTo(20 * MIN, 6);
  });

  it("desfase: adelantado y atrasado", () => {
    const p = presupuestos(deck, 20)!;
    let c = cronoAlternar(cronoNuevo("1"), 0);
    const t1 = p["1"]! + 30_000; // 30 s de más en la sección 1
    c = cronoSeccion(c, "2", t1);
    expect(desfase(deck, c, t1, 20, "2")).toBeCloseTo(30_000, 6);
    // dentro de la 2, antes de agotar su presupuesto, el desfase no cambia
    expect(desfase(deck, c, t1 + 10_000, 20, "2")).toBeCloseTo(30_000, 6);
    // adelantado: salta a 3 enseguida
    let c2 = cronoAlternar(cronoNuevo("1"), 0);
    c2 = cronoSeccion(c2, "2", 1_000);
    expect(desfase(deck, c2, 1_000, 20, "2")).toBeCloseTo(1_000 - p["1"]!, 6);
  });

  it("avisos al 80 % y al 100 %", () => {
    expect(avisoSeccion(79, 100)).toBe("ok");
    expect(avisoSeccion(80, 100)).toBe("80");
    expect(avisoSeccion(100, 100)).toBe("100");
    expect(avisoSeccion(500, null)).toBe("ok");
  });

  it("sugerencias de recorte: D3 primero, luego C pendientes en orden; nunca E", () => {
    expect(sugerenciasRecorte(deck, "5", 1 * MIN, 20)).toEqual([]); // 5 % < 10 %
    const s = sugerenciasRecorte(deck, "5", 5 * MIN, 20);
    expect(s[0]).toMatchObject({ clave: "11", accion: "anexo-D3" });
    const comp = s.filter((x) => x.accion === "comprimir").map((x) => x.clave);
    expect(comp[0]).toBe("6"); // la 4 ya pasó
    for (const c of comp) expect(deck.secciones.find((x) => x.clave === c)?.prioridad).toBe("C");
    expect(comp).not.toContain("4");
    // pasada la 11, ya no se sugiere D3
    expect(sugerenciasRecorte(deck, "12", 5 * MIN, 20).some((x) => x.accion === "anexo-D3")).toBe(false);
  });

  it("?dur= válido / inválido y formato", () => {
    expect(leerDuracion("?dur=25")).toBe(25);
    expect(leerDuracion("?dur=12,5")).toBe(12.5);
    expect(leerDuracion("?dur=0")).toBeNull();
    expect(leerDuracion("?dur=abc")).toBeNull();
    expect(leerDuracion("")).toBeNull();
    expect(formatoTiempo(65_000)).toBe("1:05");
    expect(formatoTiempo(-5_000, true)).toBe("−0:05");
    expect(formatoTiempo(5_000, true)).toBe("+0:05");
  });

  it("el reductor imputa tiempo a la sección al navegar", () => {
    let e = estadoInicial(deck);
    e = reducir(deck, e, { tipo: "crono" }, 0).estado;
    e = reducir(deck, e, { tipo: "seccion", clave: "5" }, 5_000).estado;
    expect(tiempoSeccion(e.crono, "1", 5_000)).toBe(5_000);
    expect(e.crono.seccion).toBe("5");
  });
});

describe("retorno de demo", () => {
  it("URL de demo: query antes del hash", () => {
    const r = crearRetorno(deck, { s: 10, d: 1, b: 0 });
    expect(r).toEqual({ pos: { s: 10, d: 1, b: 0 }, zoom: "Z2", hash: "#s/11/2/1" });
    expect(urlDemo("/dashboard/#celda/VP-038", r)).toBe("/dashboard/?volver=%23s%2F11%2F2%2F1&zoom=Z2#celda/VP-038");
    expect(urlDemo("/laboratorio/", r)).toBe("/laboratorio/?volver=%23s%2F11%2F2%2F1&zoom=Z2");
    expect(urlDemo("/x/?a=1", r)).toBe("/x/?a=1&volver=%23s%2F11%2F2%2F1&zoom=Z2");
    expect(leerVolver(deck, "?volver=%23s%2F11%2F2%2F1&zoom=Z2")).toEqual(r);
    expect(leerVolver(deck, "?dur=20")).toBeNull();
  });

  it("sessionStorage con try/catch (almacén que lanza → sin error)", () => {
    const mapa = new Map<string, string>();
    const ok = { getItem: (k: string) => mapa.get(k) ?? null, setItem: (k: string, v: string) => void mapa.set(k, v), removeItem: (k: string) => void mapa.delete(k) };
    const r = crearRetorno(deck, { s: 6, d: 1, b: 0 });
    expect(guardarRetorno(ok, r)).toBe(true);
    expect(leerRetorno(deck, ok)).toEqual(r);
    borrarRetorno(ok);
    expect(leerRetorno(deck, ok)).toBeNull();
    const roto = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); } };
    expect(guardarRetorno(roto, r)).toBe(false);
    expect(leerRetorno(deck, roto)).toBeNull();
    expect(() => borrarRetorno(roto)).not.toThrow();
  });

  it("destino: rutas existentes de la base y pendientes declaradas", () => {
    const rutas = Object.fromEntries(deck.demos.map((d) => [d.id, destinoDemo(d)]));
    expect(rutas).toEqual({
      risk: "/dashboard/#celda/VP-038",
      spread: null,
      lab: "/laboratorio/",
      arquitectura: null,
      evidencias: "/evidencias/",
      "lab-ilustrativo": null,
    });
    const ev = deck.demos.find((d) => d.id === "evidencias")!;
    expect(destinoDemo(ev, "modelo-d-metadata")).toBe("/evidencias/#modelo-d-metadata");
    for (const d of deck.demos) if (d.clase === "simulado") expect(d.rotulo).toMatch(/SIMULADO/);
  });
});

describe("gestos táctiles", () => {
  const base = { x0: 200, y0: 300, ancho: 400, dt: 200 };
  it("deslizar, tocar mitades y mantener", () => {
    expect(clasificarGesto({ ...base, x1: 100, y1: 310 })).toBe("siguiente");
    expect(clasificarGesto({ ...base, x1: 320, y1: 290 })).toBe("anterior");
    expect(clasificarGesto({ ...base, x0: 300, x1: 302, y1: 301, dt: 120 })).toBe("siguiente");
    expect(clasificarGesto({ ...base, x0: 50, x1: 52, y1: 301, dt: 120 })).toBe("anterior");
    expect(clasificarGesto({ ...base, x1: 202, y1: 301, dt: 700 })).toBe("indice");
  });
  it("sin conflicto: desplazamiento vertical, zona libre (mapa/demo) o dos dedos → nada", () => {
    expect(clasificarGesto({ ...base, x1: 150, y1: 450 })).toBeNull();
    expect(clasificarGesto({ ...base, x1: 100, y1: 300, zonaLibre: true })).toBeNull();
    expect(clasificarGesto({ ...base, x1: 100, y1: 300, multiToque: true })).toBeNull();
    // Un deslizamiento lento pero claro sigue siendo navegación.
    expect(clasificarGesto({ ...base, x1: 100, y1: 300, dt: 2000 })).toBe("siguiente");
  });
});
