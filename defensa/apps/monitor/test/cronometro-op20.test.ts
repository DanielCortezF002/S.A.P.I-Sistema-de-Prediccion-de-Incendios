import { describe, expect, it } from "vitest";
import { DATA, NARR } from "../datos.ts";
import { instanteOP20, programaOP20 } from "../cronometro-op20.ts";
import { op19Narrative } from "../op19.ts";
import { paradas } from "../paradas.ts";
import { CONTEXTO_DESDE, NARRACION_HASTA } from "../ritmo.ts";

const lista = op19Narrative(NARR, paradas(NARR, DATA)).paradas;

describe("programa OP20", () => {
  it("reserva las ocho pausas y 30 s de cierre dentro de 300 s exactos", () => {
    const plan = programaOP20(CONTEXTO_DESDE, lista, new Set());
    expect(plan.agenda).toHaveLength(8);
    expect(plan.cierre).toBeCloseTo(270, 8);
    expect(plan.fin).toBeCloseTo(300, 8);
    for (const item of plan.agenda) {
      const entrada = instanteOP20(plan, item.entrada);
      expect(entrada.t).toBe(item.parada.t);
      expect(entrada.restante).toBe(item.parada.segundos);
      expect(instanteOP20(plan, item.salida - 0.001).t).toBe(item.parada.t);
      expect(instanteOP20(plan, item.salida + 0.001).t).toBeGreaterThan(item.parada.t);
    }
    expect(instanteOP20(plan, plan.cierre).t).toBe(NARRACION_HASTA);
    expect(instanteOP20(plan, plan.fin).t).toBe(NARRACION_HASTA);
  });

  it("entra en el instante actual sin repetir las pausas ya vistas", () => {
    const { id, t } = lista[2]!;
    const plan = programaOP20(t, lista, new Set([id]));
    expect(plan.agenda).toHaveLength(5);
    expect(instanteOP20(plan, 0).t).toBe(t);
    expect(instanteOP20(plan, 1).t).toBeGreaterThan(t);
  });
});
