import { describe, expect, it } from "vitest";
import { NARR } from "../datos.ts";
import { PASOS_GUIA, pasoGuia, primerCumplimiento, relativo } from "../guion.ts";
import { HOUR } from "../model.ts";
import { estadosEn } from "../semaforo.ts";
import { CONTEXTO_DESDE, NARRACION_HASTA } from "../ritmo.ts";

describe("recorrido guiado", () => {
  it("los pasos son crecientes, empiezan con la narración y dependen solo de la hora", () => {
    expect(PASOS_GUIA[0]!.desde).toBe(CONTEXTO_DESDE);
    PASOS_GUIA.slice(1).forEach((p, i) => expect(p.desde).toBeGreaterThan(PASOS_GUIA[i]!.desde));
    expect(PASOS_GUIA[PASOS_GUIA.length - 1]!.desde).toBeLessThan(NARRACION_HASTA);
    expect(pasoGuia(CONTEXTO_DESDE - HOUR).id).toBe("contexto");
    expect(pasoGuia(Date.parse("2024-02-02T15:30Z")).vista).toBe("origen");
    expect(pasoGuia(Date.parse("2024-02-02T17:00Z")).vista).toBe("general");
  });
  it("la anticipación de la estación sale de los datos y no promete una ventana que no existe", () => {
    expect(primerCumplimiento(NARR, 1)).toBe(-26);
    expect(primerCumplimiento(NARR, 2)).toBe(4);
    expect(primerCumplimiento(NARR, 3)).toBeNull();
    expect(relativo(-26)).toBe("26 minutos antes del inicio reportado");
    expect(relativo(4)).toBe("4 minutos después del inicio reportado");
    expect(relativo(null)).toBe("no ocurrió en el día");
  });
  it("con la estación como fuente todas las celdas tienen el mismo valor: por eso no se tiñen", () => {
    const s = estadosEn(NARR, "dmc", Date.parse("2024-02-02T15:00Z"));
    expect(new Set([...s.values()].map((v) => v.estado)).size).toBe(1);
  });
});
