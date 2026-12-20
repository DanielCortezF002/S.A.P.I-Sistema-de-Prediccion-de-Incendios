import { CIERRE_SEGUNDOS, factorCronometrado } from "./paradas.ts";
import type { Parada } from "./paradas.ts";
import { avanzar, CONTEXTO_DESDE, NARRACION_HASTA, segundosEn, tramoEn } from "./ritmo.ts";

interface PausaProgramada {
  parada: Parada;
  entrada: number;
  salida: number;
}

/** El programa usa segundos transcurridos de un solo reloj monotónico. */
export function programaOP20(desde: number, lista: readonly Parada[], vistas: ReadonlySet<string>) {
  const factor = factorCronometrado(lista);
  const base = tramoEn(CONTEXTO_DESDE);
  const origen = desde < CONTEXTO_DESDE
    ? (desde - CONTEXTO_DESDE) * base.segundos / (base.hasta - base.desde)
    : segundosEn(desde);
  let pausas = 0;
  const agenda: PausaProgramada[] = [];
  for (const parada of lista) {
    if (parada.t < desde || vistas.has(parada.id)) continue;
    const entrada = (segundosEn(parada.t) - origen) / factor + pausas;
    pausas += parada.segundos;
    agenda.push({ parada, entrada, salida: entrada + parada.segundos });
  }
  const cierre = (segundosEn(NARRACION_HASTA) - origen) / factor + pausas;
  return { desde, factor, agenda, cierre, fin: cierre + CIERRE_SEGUNDOS };
}

export function instanteOP20(programa: ReturnType<typeof programaOP20>, s: number) {
  let pausas = 0;
  for (const item of programa.agenda) {
    if (s < item.entrada) break;
    if (s < item.salida) {
      return { t: item.parada.t, parada: item.parada, restante: Math.ceil(item.salida - s), reproduccion: item.entrada - pausas, pausas: s - item.entrada + pausas };
    }
    pausas += item.parada.segundos;
  }
  const reproduccion = Math.max(0, Math.min(s, programa.cierre) - pausas);
  return { t: s >= programa.cierre ? NARRACION_HASTA : avanzar(programa.desde, reproduccion * programa.factor), parada: null, restante: 0, reproduccion, pausas };
}
