import { describe, expect, it } from "vitest";
import { claro, naturaleza, sectorClaro } from "../claro.ts";
import { DATA, NARR } from "../datos.ts";
import { EVOLUCION } from "../evolucion.ts";
import { fichaEvento, fichaGoes } from "../fichas.ts";
import { CIERRE_SEGUNDOS, DEMO_SEGUNDOS, factorCronometrado, minutosDeGrupo, paradaCruzada, paradas, pasadaCritica, pasadaMaxFrp, pasadas, sinGoes, pausasSegundos, reproduccionCronometrada } from "../paradas.ts";
import { CONTEXTO_DESDE, NARRACION_HASTA, avanzar } from "../ritmo.ts";
import { evMs } from "../narrative.ts";

const P = paradas(NARR, DATA);
const evento = (id: string) => NARR.eventos.find((e) => e.id === id)!;

describe("OP14 · pausas narrativas", () => {
  it("están en orden, dentro de la narración, y ninguna muestra algo posterior al reloj", () => {
    expect(P.map((p) => p.id)).toEqual(["calor", "inicio", "goes", "respuesta", "pasada", "viento", "critico"]);
    for (const [i, p] of P.entries()) {
      if (i) expect(p.t).toBeGreaterThan(P[i - 1]!.t);
      expect(p.t).toBeGreaterThan(CONTEXTO_DESDE);
      expect(p.t).toBeLessThan(NARRACION_HASTA);
      for (const id of p.eventos) expect(evMs(evento(id)), `${p.id}/${id}`).toBeLessThanOrEqual(p.t);
      if (p.id === "goes") expect(p.t).toBe(EVOLUCION.goes[0]![0]);
    }
  });
  it("un grupo conserva la hora original de cada acontecimiento", () => {
    const inicio = P.find((p) => p.id === "inicio")!;
    expect(inicio.eventos.map((id) => evento(id).t)).toEqual(inicio.eventos.map((id) => NARR.eventos.find((e) => e.id === id)!.t));
    expect(new Set(inicio.eventos.map((id) => evento(id).t)).size).toBeGreaterThan(1);
  });
  it("cada pausa ocurre una sola vez aunque el reloj vuelva a pasar", () => {
    const vistas = new Set<string>();
    const p = paradaCruzada(P, CONTEXTO_DESDE, NARRACION_HASTA, vistas)!;
    expect(p.id).toBe("calor");
    vistas.add(p.id);
    expect(paradaCruzada(P, CONTEXTO_DESDE, NARRACION_HASTA, vistas)!.id).toBe("inicio");
    expect(paradaCruzada(P, p.t, p.t + 1000, vistas)).toBeNull();
  });
  it("la demostración cronometrada suma cinco minutos con pausas y cierre", () => {
    const repro = reproduccionCronometrada(P);
    expect(repro + pausasSegundos(P) + CIERRE_SEGUNDOS).toBe(DEMO_SEGUNDOS);
    expect(DEMO_SEGUNDOS).toBe(300);
    // Reproducir ese tiempo con el factor lleva el reloj exactamente al final de la narración.
    expect(avanzar(CONTEXTO_DESDE, repro * factorCronometrado(P))).toBeCloseTo(NARRACION_HASTA, -3);
  });
  it("solo se acerca a un punto cuando la fuente lo ubica", () => {
    for (const p of P) {
      if (p.vista === "punto") expect(p.punto, p.id).not.toBeNull();
      else expect(p.punto, p.id).toBeNull();
    }
  });
});

describe("OP14 · cierre: GOES ocultable, dos máximos y grupos", () => {
  it("sin GOES se salta solo su pausa y la demostración sigue sumando cinco minutos", () => {
    const q = sinGoes(P);
    expect(q.map((p) => p.id)).toEqual(P.map((p) => p.id).filter((id) => id !== "goes"));
    expect(reproduccionCronometrada(q) + pausasSegundos(q) + CIERRE_SEGUNDOS).toBe(DEMO_SEGUNDOS);
    expect(q.flatMap((p) => p.eventos)).not.toContain("d-goes");
  });
  it("el máximo de detecciones y el de potencia radiativa son pasadas distintas", () => {
    const frp = pasadaMaxFrp(DATA);
    expect(new Date(frp.t).toISOString()).toBe("2024-02-03T18:19:00.000Z");
    expect(frp.t).not.toBe(pasadaCritica(DATA).t);
    expect(frp.n).toBeLessThan(pasadaCritica(DATA).n);
  });
  it("la separación de cada grupo sale de las horas originales", () => {
    const m = Object.fromEntries(P.map((p) => [p.id, minutosDeGrupo(NARR, p)]));
    expect(m).toEqual({ calor: 0, inicio: 10, goes: 0, respuesta: 5, pasada: 51, viento: 0, critico: 0 });
  });
});

describe("OP14 · momento crítico", () => {
  it("es la pasada S-NPP con más detecciones, calculada de los datos", () => {
    const c = pasadaCritica(DATA);
    expect(new Date(c.t).toISOString()).toBe("2024-02-03T05:56:00.000Z");
    expect(c.n).toBe(224);
    expect(new Set(pasadas(DATA).map((p) => p.sat)).size).toBe(1);
    expect(pasadas(DATA).reduce((a, p) => a + p.n, 0)).toBe(DATA.firms.length);
    expect(P.find((p) => p.id === "critico")!.t).toBe(c.t);
  });
});

describe("OP14 · fichas en lenguaje claro", () => {
  it("todos los acontecimientos tienen texto claro, sin identificadores internos ni hashes", () => {
    for (const e of NARR.eventos) {
      const x = claro(e);
      const visible = [x.titulo, x.que, x.porque, naturaleza(e), sectorClaro(e) ?? ""].join(" ");
      expect(x.porque, e.id).not.toContain("Sin explicación resumida");
      expect(visible, e.id).not.toMatch(/SHA|\.csv|\.json|EXT r|dataset|V2\.|clase V|VP-0/i);
    }
  });
  it("la información técnica conserva la trazabilidad", () => {
    const f = fichaEvento(NARR, DATA, "d-goes")!;
    const v = (r: string) => f.filas.find((x) => x.rotulo === r)!.valor;
    expect(v("Fuente")).toContain("SHA-256");
    expect(v("Descripción original")).toContain("Operación 06");
    expect(v("Coordenadas")).toBe("-33.1968, -71.5207");
    expect(v("Limitaciones")).toContain("No es la ignición");
    expect(f.principal!.map((x) => x.rotulo)).toEqual(["Cuándo", "Dónde", "Fuente", "Tipo de evidencia"]);
  });
  it("un píxel GOES se consulta solo con lo que la copia trae", () => {
    const g = EVOLUCION.goes[0]!;
    const f = fichaGoes(g[0], g[1], g[2])!;
    expect(f.principal!.find((x) => x.rotulo === "Píxeles con señal en esa imagen")!.valor).toBe("1");
    expect(f.filas.find((x) => x.rotulo === "Potencia radiativa")!.valor).toBe(`${g[3]} MW`);
    expect(fichaGoes(CONTEXTO_DESDE, g[1], g[2])).toBeNull();
  });
});
