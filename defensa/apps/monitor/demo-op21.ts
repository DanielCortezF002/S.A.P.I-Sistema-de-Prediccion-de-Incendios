import type { NarrEvent } from "./narrative.ts";
import { evMs } from "./narrative.ts";
import { CONTEXTO_DESDE, NARRACION_HASTA } from "./ritmo.ts";

export const DEMO_OP21_NARRATIVA_S = 270;
export const DEMO_OP21_TOTAL_S = 300;
export const DEMO_OP21_CIERRE_S = DEMO_OP21_TOTAL_S - DEMO_OP21_NARRATIVA_S;
export const EVENTO_CERO_OP22 = "op22-a0";

export interface DemoOP21Item {
  eventId: string;
  t: number;
  inicio: number;
  fin: number;
  peso: number;
}

export interface DemoOP21Plan {
  items: DemoOP21Item[];
  narrativaHasta: number;
  fin: number;
}

const PESO_CLAVE = new Set([
  "m-temp-30", "i-t0", "m-303030", "d-goes", "d-firms-paso1", "d-pico",
  "metric-count-snp-max-pass", "metric-frp-snp-max", "a-perimetro",
]);

/** Asigna una ventana de lectura a cada elemento; los resultados sin hora se mantienen al final y sin fecha inventada. */
export function programaDemoOP21(events: readonly NarrEvent[], incluirIntroduccion = false): DemoOP21Plan {
  if (events.length === 0) throw new Error("La demostración OP21 requiere acontecimientos");
  const weights = events.map((event) => 7 + (PESO_CLAVE.has(event.id) ? 6 : 0) + (event.importante && !PESO_CLAVE.has(event.id) ? 3 : 0));
  const introSeconds = incluirIntroduccion ? 14 : 0;
  const eventSeconds = DEMO_OP21_NARRATIVA_S - introSeconds;
  const scheduled = incluirIntroduccion
    ? [{ eventId: EVENTO_CERO_OP22, t: CONTEXTO_DESDE, weight: 1, intro: true }, ...events.map((event, index) => ({ eventId: event.id, t: event.t === null ? NARRACION_HASTA : Math.max(CONTEXTO_DESDE, evMs(event)), weight: weights[index]!, intro: false }))]
    : events.map((event, index) => ({ eventId: event.id, t: event.t === null ? NARRACION_HASTA : Math.max(CONTEXTO_DESDE, evMs(event)), weight: weights[index]!, intro: false }));
  const scheduleWeight = scheduled.slice(incluirIntroduccion ? 1 : 0).reduce((sum, item) => sum + item.weight, 0);
  let elapsed = 0;
  let prior = CONTEXTO_DESDE;
  const items = scheduled.map((item, index) => {
    const start = elapsed;
    elapsed = index === 0 && incluirIntroduccion
      ? introSeconds
      : index === scheduled.length - 1
      ? DEMO_OP21_NARRATIVA_S
      : elapsed + eventSeconds * item.weight / scheduleWeight;
    const t = item.intro ? CONTEXTO_DESDE : Math.max(prior, item.t);
    prior = t;
    return { eventId: item.eventId, t, inicio: start, fin: elapsed, peso: item.weight };
  });
  return { items, narrativaHasta: DEMO_OP21_NARRATIVA_S, fin: DEMO_OP21_TOTAL_S };
}

export function instanteDemoOP21(plan: DemoOP21Plan, seconds: number) {
  const s = Math.max(0, Math.min(plan.fin, seconds));
  const item = plan.items.find((candidate) => s < candidate.fin) ?? plan.items.at(-1)!;
  const narrativaCompleta = s >= plan.narrativaHasta;
  return {
    t: narrativaCompleta ? NARRACION_HASTA : item.t,
    eventId: narrativaCompleta ? "a-perimetro" : item.eventId,
    indice: plan.items.indexOf(item) + 1,
    total: plan.items.length,
    restanteEvento: Math.max(0, item.fin - s),
    narrativaCompleta,
    completa: s >= plan.fin,
    restante: Math.max(0, plan.fin - s),
  };
}
