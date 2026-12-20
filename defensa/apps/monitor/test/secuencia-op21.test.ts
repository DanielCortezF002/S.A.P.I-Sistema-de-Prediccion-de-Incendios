import { describe, expect, it } from "vitest";
import { DATA } from "../datos.ts";
import { NARR } from "../datos.ts";
import { evMs } from "../narrative.ts";
import { actualizarColaOP21, ETAPAS_OP21, etapaOP21, paradasOP21, secuenciaOP21 } from "../secuencia-op21.ts";
import { paradas } from "../paradas.ts";

const sequence = secuenciaOP21(NARR, DATA);

describe("secuencia narrativa OP21", () => {
  it("ordena de forma determinista y conserva eventos simultáneos como elementos distintos", () => {
    expect(sequence.conHora).toHaveLength(22);
    expect(sequence.sinHora).toHaveLength(5);
    expect(sequence.conHora.map((event) => event.id)).toEqual([...sequence.conHora]
      .sort((a, b) => evMs(a) - evMs(b) || a.id.localeCompare(b.id)).map((event) => event.id));
    const same = sequence.conHora.filter((event) => event.t === "2024-02-02T14:56Z");
    expect(same.map((event) => event.id)).toEqual(["crono-00", "i-t0"]);
    expect(new Set(same.map((event) => event.id)).size).toBe(2);
  });

  it("deriva el máximo FRP directamente de la pasada fuente y no lo confunde con el conteo", () => {
    const event = sequence.conHora.find((item) => item.id === "metric-frp-snp-max")!;
    expect(event.t).toBe("2024-02-03T18:19:00.000Z");
    expect(event.texto).toContain("6569.82 MW");
    expect(event.texto).toContain("no coincide");
    const countPass = sequence.conHora.find((item) => item.id === "metric-count-snp-max-pass")!;
    expect(countPass.t).toBe("2024-02-03T05:56:00.000Z");
    expect(countPass.texto).toContain("224 detecciones");
    expect(countPass.t).not.toBe(NARR.eventos.find((item) => item.id === "d-pico")?.t);
  });

  it("encola todos los acontecimientos cruzados y reconstruye la cola al retroceder", () => {
    const from = Date.parse("2024-02-02T14:55:00Z");
    const to = Date.parse("2024-02-03T19:00:00Z");
    const queued = actualizarColaOP21([], sequence.conHora, from, to);
    expect(queued).toContain("crono-00");
    expect(queued).toContain("i-t0");
    expect(queued).toContain("metric-frp-snp-max");
    expect(new Set(queued).size).toBe(queued.length);
    const rewound = actualizarColaOP21(queued, sequence.conHora, to, Date.parse("2024-02-02T15:03:00Z"));
    expect(rewound).toContain("crono-00");
    expect(rewound).not.toContain("metric-frp-snp-max");
  });

  it("define exactamente cinco etapas con límites continuos y cubre el período de defensa", () => {
    expect(ETAPAS_OP21.map((stage) => stage.id)).toEqual(["A", "B", "C", "D", "E"]);
    for (let i = 1; i < ETAPAS_OP21.length; i++) expect(ETAPAS_OP21[i]!.desde).toBe(ETAPAS_OP21[i - 1]!.hasta);
    for (const stage of ETAPAS_OP21) expect(etapaOP21(stage.desde).id).toBe(stage.id);
    const stops = paradasOP21(NARR, DATA, paradas(NARR, DATA));
    expect(stops).toHaveLength(5);
    expect(stops.reduce((sum, stop) => sum + stop.segundos, 0)).toBe(50);
    expect(stops.map((stop) => etapaOP21(stop.t).id)).toEqual(["A", "B", "C", "D", "E"]);
  });
});
