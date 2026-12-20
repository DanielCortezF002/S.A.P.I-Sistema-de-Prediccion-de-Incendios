/**
 * Reglas duras de contenido del deck (DEF-01 + ADENDA-1): fuentes, rótulos y frases prohibidas.
 */
import { describe, expect, it } from "vitest";
import { deck, NOMBRE_SISTEMA, ROTULO_MODELO_D, ROTULO_SPREAD, textosVisibles } from "../../apps/presentacion/contenido/deck.ts";
import { EVIDENCIA_POR_ID, EVIDENCIAS } from "../../apps/presentacion/contenido/evidencias.ts";
import { todasLasSecciones } from "../../apps/presentacion/motor/motor.ts";

const todas = todasLasSecciones(deck).flatMap((s) => s.diapositivas.map((d) => ({ s, d })));
const texto = textosVisibles().join("\n");
const notas = todas.map(({ d }) => d.notas).join("\n");

describe("fuentes", () => {
  it("toda afirmación, tabla y plano cita al menos una evidencia del catálogo", () => {
    for (const { s, d } of todas) {
      for (const a of d.afirmaciones ?? []) {
        expect(a.ev.length, `${s.clave}/${d.id}: «${a.texto}» sin fuente`).toBeGreaterThan(0);
        for (const id of a.ev) expect(EVIDENCIA_POR_ID.has(id), `${s.clave}/${d.id}: ${id} no está en el catálogo`).toBe(true);
      }
      for (const bloque of [d.tabla, d.plano]) {
        if (!bloque) continue;
        expect(bloque.ev.length).toBeGreaterThan(0);
        for (const id of bloque.ev) expect(EVIDENCIA_POR_ID.has(id)).toBe(true);
      }
      for (const i of d.imagenes ?? []) for (const id of i.ev) expect(EVIDENCIA_POR_ID.has(id)).toBe(true);
    }
    for (const s of todasLasSecciones(deck)) for (const id of s.evidencias) expect(EVIDENCIA_POR_ID.has(id), `${s.clave}: ${id}`).toBe(true);
  });

  it("catálogo: IDs únicos, SHA-256 de 64 hex (o null solo para registros en línea)", () => {
    expect(new Set(EVIDENCIAS.map((e) => e.id)).size).toBe(EVIDENCIAS.length);
    for (const e of EVIDENCIAS) {
      if (e.sha256 === null) expect(e.ruta).toMatch(/Jira/);
      else expect(e.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("EX-01 (metrics.json) solo se cita para el relato de su corrección", () => {
    const usos = todas.filter(({ d }) => (d.afirmaciones ?? []).some((a) => a.ev.includes("EX-01")));
    expect(usos.map(({ s }) => s.clave)).toEqual(["12"]);
    expect(texto).not.toMatch(/_valores_historicos/);
  });
});

describe("rótulos obligatorios", () => {
  it("nombre del sistema en un solo campo", () => {
    expect(NOMBRE_SISTEMA).toBe("S.A.P.I. — Sistema de Alerta y Priorización de Incendios");
    expect(deck.portada.nombreSistema).toBe(NOMBRE_SISTEMA);
  });

  it("docentes sin cargo de profesor guía", () => {
    expect(deck.portada.docentes).toEqual(["César Cheuque", "Matías Vargas"]);
    expect(texto).not.toMatch(/profesor gu[ií]a/i);
  });

  it("Modelo D: rótulo literal en todas las diapositivas de la sección 7", () => {
    expect(ROTULO_MODELO_D).toBe("Prototipo exploratorio; ranking relativo, no probabilidad calibrada.");
    for (const d of deck.secciones[6]!.diapositivas) expect(d.rotulos?.some((r) => r.texto === ROTULO_MODELO_D)).toBe(true);
  });

  it("Spread y piloto: EXPERIMENTAL · RETROSPECTIVO y «no es un modelo de propagación entrenado»", () => {
    for (const { d } of todas) {
      if (d.escenario?.capa === "spread") expect(d.rotulos?.some((r) => r.texto === ROTULO_SPREAD), d.id).toBe(true);
    }
    expect(texto).toContain("No es un modelo de propagación entrenado");
  });

  it("simulaciones: rótulo SIMULADO visible", () => {
    for (const { d } of todas) {
      const simulada = (d.afirmaciones ?? []).some((a) => a.clase === "simulado");
      if (simulada) expect(d.rotulos?.some((r) => r.tipo === "simulado" && /SIMULADO/.test(r.texto)), d.id).toBe(true);
    }
  });

  it("textos fijos de FIRMS, ignición y terreno", () => {
    expect(texto).toContain("FIRMS detecta anomalías térmicas; no confirma incendios.");
    expect(texto).toContain("La hora de ignición no se conoce; GOES da una cota superior (≤ 15:10 UTC).");
    expect(texto).toContain("no constituye validación institucional. La sesión de usabilidad (SUS) está pendiente.");
  });
});

describe("frases prohibidas en lo visible y en las notas", () => {
  const todo = `${texto}\n${notas}`;
  const frases = todo.split(/(?<=[.;:!?»])\s+|\n/);

  it("sin métricas PR-AUC / ROC-AUC / hit@K / AUC / F1 en diapositivas", () => {
    expect(texto).not.toMatch(/PR-AUC|ROC-AUC|ROC AUC|hit@K|\bAUC\b|\bF1\b|precisi[oó]n de|exactitud/i);
  });

  it("LSTM nunca «entrenada» ni «validada» sin negación", () => {
    for (const f of frases) {
      if (/\bLSTM\b/.test(f) && /\b(entrenad[ao]|validad[ao])\b/i.test(f)) {
        expect(f, f).toMatch(/\b(no|ni|nunca|sin)\b/i);
      }
    }
  });

  it("Modelo D nunca como probabilidad calibrada", () => {
    for (const f of frases) if (/probabilidad calibrada/i.test(f)) expect(f, f).toMatch(/\bno\b/i);
  });

  it("piloto ML-03 nunca «modelo de propagación entrenado» afirmado", () => {
    for (const f of frases) if (/modelo de propagaci[oó]n entrenado/i.test(f)) expect(f, f).toMatch(/\bno\b/i);
  });

  it("terreno: nunca validación institucional afirmada ni resultados SUS", () => {
    for (const f of frases) {
      if (/validaci[oó]n institucional/i.test(f)) expect(f, f).toMatch(/\bno\b/i);
      if (/\bSUS\b/.test(f)) expect(f, f).toMatch(/pendiente|no realizada|vac[ií]a/i);
    }
    expect(todo).not.toMatch(/validad[oa] por (bomberos|la cruz|conaf)/i);
  });

  it("sin rúbricas de Hito 2 / Hito 3 ni criterios inventados", () => {
    expect(texto).not.toMatch(/r[uú]brica|M[1-8]\b.*criterio/i);
  });

  it("sin valores de ejemplo: los pendientes se rotulan, no se rellenan", () => {
    expect(texto).not.toMatch(/lorem|ipsum|ejemplo:|XX|TBD|\?\?\?/i);
  });
});
