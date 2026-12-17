import { describe, expect, it } from "vitest";
import { DATA, NARR } from "../datos.ts";
import { instanteDemoOP21, programaDemoOP21 } from "../demo-op21.ts";
import { evMs } from "../narrative.ts";
import { CONTEXTO_DESDE, NARRACION_HASTA } from "../ritmo.ts";
import { secuenciaOP21 } from "../secuencia-op21.ts";

const sequence = secuenciaOP21(NARR, DATA);

describe("agenda narrativa OP21", () => {
  const plan = programaDemoOP21(sequence.todos);

  it("da una presentación individual y temporizada a los 27 acontecimientos dentro de 270 s", () => {
    expect(plan.items).toHaveLength(27);
    expect(plan.items.map((item) => item.eventId)).toEqual(sequence.todos.map((event) => event.id));
    expect(plan.items[0]?.inicio).toBe(0);
    expect(plan.items.at(-1)?.fin).toBe(270);
    expect(plan.items.every((item) => item.fin > item.inicio)).toBe(true);
    expect(Math.max(...plan.items.map((item) => item.fin - item.inicio))).toBeGreaterThan(Math.min(...plan.items.map((item) => item.fin - item.inicio)));
  });

  it("retiene el mismo instante de fuente al presentar observaciones simultáneas", () => {
    const same = sequence.conHora.filter((event) => evMs(event) === Date.parse("2024-02-02T14:56:00Z"));
    const slots = same.map((event) => plan.items.find((item) => item.eventId === event.id)!);
    expect(slots).toHaveLength(2);
    expect(slots[0]?.t).toBe(slots[1]?.t);
    expect(slots[1]!.inicio).toBeGreaterThanOrEqual(slots[0]!.fin);
  });

  it("mantiene resultados sin hora al final sin asignarles una hora de fuente", () => {
    const noTime = sequence.sinHora.map((event) => plan.items.find((item) => item.eventId === event.id)!);
    expect(noTime.every((item) => item.t === NARRACION_HASTA)).toBe(true);
    expect(sequence.sinHora.every((event) => event.t === null)).toBe(true);
    expect(instanteDemoOP21(plan, 270).t).toBe(NARRACION_HASTA);
    expect(instanteDemoOP21(plan, 300).completa).toBe(true);
  });

  it("el primer acontecimiento usa su instante observado y el reloj parte del contexto", () => {
    expect(plan.items[0]?.t).toBe(Date.parse("2024-02-02T14:30:00Z"));
    expect(CONTEXTO_DESDE).toBeLessThan(plan.items[0]!.t);
    expect(instanteDemoOP21(plan, 0).eventId).toBe(plan.items[0]?.eventId);
  });
});
