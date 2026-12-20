import { describe, expect, it } from "vitest";
import { deck } from "../../apps/presentacion/contenido/deck.ts";
import {
  acotar,
  anterior,
  diapositivaSiguiente,
  fin,
  hashAPos,
  indicePlano,
  inicio,
  irASeccion,
  numBeats,
  ordinal,
  posAHash,
  siguiente,
  todasLasSecciones,
  zoomDe,
} from "../../apps/presentacion/motor/motor.ts";
import { estadoInicial, modoDe, reducir, type Accion, type EstadoApp } from "../../apps/presentacion/motor/estado.ts";
import { digitoASeccion, teclaAComando } from "../../apps/presentacion/motor/teclado.ts";
import type { Posicion } from "../../apps/presentacion/motor/tipos.ts";

const seq = (e: EstadoApp, acciones: Accion[], t = 0) => acciones.reduce((acc, a) => reducir(deck, acc, a, t).estado, e);

describe("estructura del deck", () => {
  it("16 secciones con claves 1..16, pesos que suman 100, y anexos fuera del tiempo", () => {
    expect(deck.secciones.map((s) => s.clave)).toEqual(Array.from({ length: 16 }, (_, i) => String(i + 1)));
    expect(deck.secciones.reduce((a, s) => a + s.peso, 0)).toBe(100);
    expect(deck.anexos.anexo).toBe(true);
    expect(deck.anexos.peso).toBe(0);
    for (const s of todasLasSecciones(deck)) {
      expect(s.diapositivas.length).toBeGreaterThan(0);
      for (const d of s.diapositivas) expect(d.notas.length, `${s.clave}/${d.id} sin notas`).toBeGreaterThan(0);
    }
  });

  it("prioridades según la narrativa §3", () => {
    const p = Object.fromEntries(deck.secciones.map((s) => [s.clave, s.prioridad]));
    for (const c of ["1", "2", "3", "5", "7", "8", "10", "11", "15", "16"]) expect(p[c]).toBe("E");
    for (const c of ["4", "6", "9", "12", "13", "14"]) expect(p[c]).toBe("C");
  });

  it("zoom por sección (Z0 portada y cierre, Z∅ arquitectura y gestión, Z4 pruebas)", () => {
    const z = (c: string) => deck.secciones.find((s) => s.clave === c)?.zoom;
    expect([z("1"), z("16"), z("6"), z("13"), z("12")]).toEqual(["Z0", "Z0", "ZS", "ZS", "Z4"]);
  });
});

describe("navegación sección › diapositiva › beat", () => {
  it("recorre todos los beats de la exposición con siguiente() y vuelve con anterior()", () => {
    const visitados: Posicion[] = [inicio()];
    let p = inicio();
    for (let i = 0; i < 500; i++) {
      const n = siguiente(deck, p);
      if (n.s === p.s && n.d === p.d && n.b === p.b) break;
      visitados.push(n);
      p = n;
    }
    const totalBeats = deck.secciones.flatMap((s) => s.diapositivas).reduce((a, d) => a + numBeats(d), 0);
    expect(visitados).toHaveLength(totalBeats);
    expect(p.s).toBe(15);
    // no entra en anexos avanzando
    expect(siguiente(deck, p)).toEqual(p);
    for (let i = visitados.length - 1; i > 0; i--) {
      p = anterior(deck, p);
      expect(p).toEqual(visitados[i - 1]);
    }
    expect(anterior(deck, inicio())).toEqual(inicio());
  });

  it("anterior() desde el beat 0 llega al último beat de la diapositiva previa", () => {
    const p = { s: 7, d: 1, b: 0 };
    const prev = anterior(deck, p);
    expect(prev.d).toBe(0);
    expect(prev.b).toBe(numBeats(deck.secciones[7]!.diapositivas[0]!) - 1);
  });

  it("inicio / fin / irASeccion", () => {
    expect(fin(deck)).toEqual({ s: 15, d: 0, b: 0 });
    expect(irASeccion(deck, "11")).toEqual({ s: 10, d: 0, b: 0 });
    expect(irASeccion(deck, "A")).toEqual({ s: 16, d: 0, b: 0 });
    expect(irASeccion(deck, "99")).toBeNull();
  });

  it("hash #s/<sección>/<diapositiva>/<beat> ida y vuelta, con acotado", () => {
    for (const e of indicePlano(deck)) {
      const h = posAHash(deck, e.pos);
      expect(hashAPos(deck, h)).toEqual(e.pos);
    }
    expect(hashAPos(deck, "#s/11/2/1")).toEqual({ s: 10, d: 1, b: 0 });
    expect(hashAPos(deck, "#s/7")).toEqual({ s: 6, d: 0, b: 0 });
    expect(hashAPos(deck, "#s/A/2")).toEqual({ s: 16, d: 1, b: 0 });
    expect(hashAPos(deck, "#s/3/99/99")).toEqual(acotar(deck, { s: 2, d: 99, b: 99 }));
    expect(hashAPos(deck, "#s/0")).toBeNull();
    expect(hashAPos(deck, "#celda/VP-038")).toBeNull();
  });

  it("zoom por diapositiva: 2 pasa de Z0 a Z1 y 7 de Z2 a Z3", () => {
    expect(zoomDe(deck, { s: 1, d: 0, b: 0 })).toBe("Z0");
    expect(zoomDe(deck, { s: 1, d: 1, b: 0 })).toBe("Z1");
    expect(zoomDe(deck, { s: 6, d: 1, b: 0 })).toBe("Z3");
  });

  it("ordinal y diapositiva siguiente", () => {
    const o = ordinal(deck, { s: 0, d: 0, b: 0 });
    expect(o.n).toBe(1);
    expect(o.total).toBe(deck.secciones.reduce((a, s) => a + s.diapositivas.length, 0));
    expect(diapositivaSiguiente(deck, { s: 0, d: 0, b: 0 })).toEqual({ s: 1, d: 0, b: 0 });
    expect(diapositivaSiguiente(deck, { s: 15, d: 1, b: 0 })).toBeNull();
  });
});

describe("teclado", () => {
  const k = (key: string, extra: Record<string, unknown> = {}) => ({ key, ...extra });
  it("clicker y flechas", () => {
    for (const key of ["ArrowRight", " ", "Enter", "PageDown"]) expect(teclaAComando(k(key), null)).toEqual({ tipo: "siguiente" });
    for (const key of ["ArrowLeft", "Backspace", "PageUp"]) expect(teclaAComando(k(key), null)).toEqual({ tipo: "anterior" });
    expect(teclaAComando(k("Home"), null)).toEqual({ tipo: "inicio" });
    expect(teclaAComando(k("End"), null)).toEqual({ tipo: "fin" });
  });
  it("F5 se ignora (no recarga); Ctrl+F5 queda nativo", () => {
    expect(teclaAComando(k("F5"), null)).toEqual({ tipo: "ignorar" });
    expect(teclaAComando(k("F5", { ctrlKey: true }), null)).toBeNull();
  });
  it("con foco en un campo de texto solo pasan AvPág/RePág/Esc", () => {
    expect(teclaAComando(k("ArrowRight"), "texto")).toBeNull();
    expect(teclaAComando(k("g"), "texto")).toBeNull();
    expect(teclaAComando(k("PageDown"), "texto")).toEqual({ tipo: "siguiente" });
    expect(teclaAComando(k("Escape"), "texto")).toEqual({ tipo: "escape" });
  });
  it("con foco en un botón, Espacio/Enter activan el botón", () => {
    expect(teclaAComando(k(" "), "boton")).toBeNull();
    expect(teclaAComando(k("Enter"), "boton")).toBeNull();
    expect(teclaAComando(k("ArrowRight"), "boton")).toEqual({ tipo: "siguiente" });
  });
  it("dígitos a secciones por code (independiente del teclado)", () => {
    expect(digitoASeccion({ key: "1", code: "Digit1" })).toBe("1");
    expect(digitoASeccion({ key: "0", code: "Digit0" })).toBe("10");
    expect(digitoASeccion({ key: "!", code: "Digit1", shiftKey: true })).toBe("11");
    expect(digitoASeccion({ key: "&", code: "Digit6", shiftKey: true })).toBe("16");
    expect(digitoASeccion({ key: "/", code: "Digit7", shiftKey: true })).toBeNull();
  });
  it("letras de control", () => {
    const m: Record<string, string> = { g: "indice", d: "demos", a: "anexos", t: "crono", s: "expositor", f: "pantalla-completa", b: "negro", ".": "negro", w: "blanco", r: "reiniciar", h: "hud", "?": "ayuda" };
    for (const [key, tipo] of Object.entries(m)) expect(teclaAComando(k(key), null)?.tipo).toBe(tipo);
    expect(teclaAComando(k("T", { shiftKey: true }), null)).toEqual({ tipo: "crono-reiniciar" });
  });
  it("en una demo abierta, Esc/Retroceso/clicker vuelven", () => {
    for (const key of ["Escape", "Backspace", "ArrowRight", "PageDown", "PageUp"]) {
      expect(teclaAComando(k(key), null, "demo-abierta")).toEqual({ tipo: "volver-demo" });
    }
  });
});

describe("reductor: menús, anexos, demos y retorno exacto", () => {
  it("G abre el índice en la diapositiva actual; flechas + Enter navegan", () => {
    let e = estadoInicial(deck, { s: 2, d: 1, b: 0 });
    e = seq(e, [{ tipo: "indice" }]);
    expect(modoDe(e)).toBe("indice");
    const actual = indicePlano(deck).findIndex((x) => x.pos.s === 2 && x.pos.d === 1);
    expect(e.selIndice).toBe(actual);
    e = seq(e, [{ tipo: "mover", dx: 1, dy: 0 }, { tipo: "elegir" }]);
    expect(e.menu).toBeNull();
    expect(e.pos).toEqual(indicePlano(deck)[actual + 1]!.pos);
  });

  it("A entra a anexos y Esc vuelve exactamente al origen", () => {
    let e = estadoInicial(deck, { s: 9, d: 1, b: 0 });
    e = seq(e, [{ tipo: "anexos" }, { tipo: "siguiente" }]);
    expect(e.pos.s).toBe(16);
    e = seq(e, [{ tipo: "escape" }]);
    expect(e.pos).toEqual({ s: 9, d: 1, b: 0 });
  });

  it("D → demo → volver: retorno exacto a {sección, diapositiva, beat, zoom} sin transición", () => {
    for (let i = 0; i < deck.demos.length; i++) {
      const origen = { s: 6, d: 1, b: 0 };
      let e = estadoInicial(deck, origen);
      e = seq(e, [{ tipo: "demos" }, { tipo: "elegir-demo", i }]);
      expect(e.demo?.id).toBe(deck.demos[i]!.id);
      expect(e.demo?.retorno).toEqual({ pos: origen, zoom: "Z3", hash: "#s/7/2/1" });
      const r = reducir(deck, e, { tipo: "volver-demo" }, 0);
      expect(r.estado.demo).toBeNull();
      expect(r.estado.pos).toEqual(origen);
      expect(r.estado.sinTransicion).toBe(true);
      expect(r.efectos).toContain("borrar-retorno");
    }
  });

  it("el beat «play» abre la demo con el clicker y vuelve al beat de acción", () => {
    let e = estadoInicial(deck, { s: 10, d: 0, b: 0 });
    const r = reducir(deck, e, { tipo: "siguiente" }, 0);
    expect(r.estado.demo?.id).toBe("risk");
    expect(r.estado.demo?.url).toBe("/dashboard/?volver=%23s%2F11%2F1%2F2&zoom=Z3#celda/VP-038");
    expect(r.efectos).toContain("guardar-retorno");
    e = seq(r.estado, [{ tipo: "volver-demo" }]);
    expect(e.pos).toEqual({ s: 10, d: 0, b: 1 });
    expect(e.demo).toBeNull();
    e = seq(e, [{ tipo: "siguiente" }]);
    expect(e.pos).toEqual({ s: 10, d: 1, b: 0 });
  });

  it("demo con ruta pendiente se abre con respaldo (url null)", () => {
    const e = seq(estadoInicial(deck), [{ tipo: "abrir-demo", demo: "spread" }]);
    expect(e.demo).toMatchObject({ id: "spread", url: null });
  });

  it("negro / blanco / HUD / reiniciar", () => {
    let e = seq(estadoInicial(deck, { s: 1, d: 0, b: 1 }), [{ tipo: "negro" }]);
    expect(modoDe(e)).toBe("pantalla");
    e = seq(e, [{ tipo: "siguiente" }]);
    expect(e.pos).toEqual({ s: 1, d: 0, b: 1 });
    e = seq(e, [{ tipo: "cerrar" }, { tipo: "blanco" }, { tipo: "blanco" }, { tipo: "hud" }, { tipo: "reiniciar" }]);
    expect(e.pantalla).toBeNull();
    expect(e.hud).toBe(true);
    expect(e.pos.b).toBe(0);
    expect(e.reinicio).toBe(1);
  });

  it("efectos de pantalla completa y expositor", () => {
    expect(reducir(deck, estadoInicial(deck), { tipo: "pantalla-completa" }, 0).efectos).toEqual(["pantalla-completa"]);
    expect(reducir(deck, estadoInicial(deck), { tipo: "expositor" }, 0).efectos).toEqual(["abrir-expositor"]);
  });
});
