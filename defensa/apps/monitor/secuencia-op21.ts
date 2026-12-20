import type { MonitorData } from "./model.ts";
import { evMs } from "./narrative.ts";
import type { NarrData, NarrEvent } from "./narrative.ts";
import { pasadaCritica, pasadaMaxFrp } from "./paradas.ts";
import { CONTEXTO_DESDE, INICIO_REPORTADO, NARRACION_HASTA } from "./ritmo.ts";
import type { Parada } from "./paradas.ts";

export interface EtapaOP21 {
  id: "A" | "B" | "C" | "D" | "E";
  titulo: string;
  desde: number;
  hasta: number;
  checkpoint: string;
  texto: string;
}

export const ETAPAS_OP21: readonly EtapaOP21[] = [
  { id: "A", titulo: "Condiciones previas", desde: CONTEXTO_DESDE, hasta: INICIO_REPORTADO, checkpoint: "m-temp-30", texto: "Meteorólogía observada en una estación y ranking H6 exploratorio. La regla 30-30-30 describe criterios meteorológicos; no es una probabilidad ni acredita por sí sola una alerta." },
  { id: "B", titulo: "Primeras evidencias", desde: INICIO_REPORTADO, hasta: Date.parse("2024-02-02T18:38:00Z"), checkpoint: "i-t0", texto: "Separamos el inicio reportado, los registros documentales, la primera señal GOES-16 y las detecciones FIRMS. Ninguno fija por sí solo la primera ignición." },
  { id: "C", titulo: "Evolución territorial", desde: Date.parse("2024-02-02T18:38:00Z"), hasta: INICIO_REPORTADO + 12 * 3_600_000, checkpoint: "d-firms-paso1", texto: "Las detecciones aparecen en sus horas y ubicaciones documentadas. El viento y el ranking cambian con el reloj, pero no demuestran causalidad ni una trayectoria de propagación." },
  { id: "D", titulo: "Máxima actividad observada", desde: INICIO_REPORTADO + 12 * 3_600_000, hasta: INICIO_REPORTADO + 36 * 3_600_000, checkpoint: "d-pico", texto: "El máximo horario de detecciones y la máxima potencia radiativa por pasada son métricas distintas. Un operador podría revisar sectores; esto no documenta decisiones ni despliegues reales." },
  { id: "E", titulo: "Evolución posterior e impacto", desde: INICIO_REPORTADO + 36 * 3_600_000, hasta: NARRACION_HASTA, checkpoint: "s-EXTr-1c3", texto: "El perímetro, la superficie y los impactos se conocieron mediante evaluaciones posteriores. La fuente no acredita hitos de control o mitigación; no se infieren aquí." },
];

/** Un checkpoint por etapa; sus pausas de 10 s más el cierre dejan el recorrido en 300 s. */
export function paradasOP21(narr: NarrData, data: MonitorData, lista: readonly Parada[]): Parada[] {
  const checkpoints = ["calor", "inicio", "pasada", "critico", "posterior"];
  const byId = new Map(lista.map((stop) => [stop.id, stop]));
  const chosen = checkpoints.flatMap((id) => {
    const stop = byId.get(id);
    return stop ? [{ ...stop, segundos: 10 }] : [];
  });
  const postEvent = narr.eventos.find((event) => event.id === "s-EXTr-1c3");
  if (postEvent?.t) chosen.push({ id: "posterior", t: evMs(postEvent), titulo: "Evolución observada e impacto posterior", porque: "Las detecciones y evaluaciones posteriores no representan propagación continua.", eventos: [postEvent.id, "a-perimetro", "a-danos"], vista: "general", punto: null, segundos: 10 });
  return chosen.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
}

const maxPassEvents = (narr: NarrData, data: MonitorData): NarrEvent[] => {
  const countPass = pasadaCritica(data);
  const pass = pasadaMaxFrp(data);
  const source = narr.eventos.find((e) => e.id === "d-pico")?.fuente ?? null;
  return [{
    id: "metric-count-snp-max-pass",
    categoria: "deteccion",
    etapa: "evolucion",
    t: new Date(countPass.t).toISOString(),
    titulo: "Pasada con mayor número de detecciones S-NPP",
    texto: `${countPass.n} detecciones en una pasada VIIRS S-NPP a las ${new Date(countPass.t).toISOString().slice(11, 16)} UTC. Es un máximo de observaciones en una pasada; no equivale a igniciones ni a superficie quemada.`,
    sector: "Pasada regional S-NPP; varios puntos están fuera de la matriz",
    ancla: null,
    evidencia: "dato-sellado",
    fuente: source,
    importante: true,
    clase: "derivado",
  }, {
    id: "metric-frp-snp-max",
    categoria: "deteccion",
    etapa: "evolucion",
    t: new Date(pass.t).toISOString(),
    titulo: "Máxima potencia radiativa sumada en una pasada S-NPP",
    texto: `${pass.frp.toFixed(2)} MW sumados en ${pass.n} detecciones de una pasada S-NPP. Es potencia radiativa observada, no superficie quemada ni número de incendios; no coincide con la hora de máximo conteo.`,
    sector: "Pasada regional S-NPP; no corresponde a una celda única",
    ancla: null,
    evidencia: "dato-sellado",
    fuente: source,
    importante: true,
    clase: "derivado",
  }];
};

/** Secuencia de revisión estable. El ID desambigua empates, pero nunca implica un orden histórico entre ellos. */
export function secuenciaOP21(narr: NarrData, data: MonitorData): { conHora: NarrEvent[]; sinHora: NarrEvent[]; todos: NarrEvent[] } {
  const todos = [...narr.eventos, ...maxPassEvents(narr, data)];
  const conHora = todos.filter((event) => event.t !== null)
    .sort((a, b) => evMs(a) - evMs(b) || a.id.localeCompare(b.id));
  const sinHora = todos.filter((event) => event.t === null)
    .sort((a, b) => a.id.localeCompare(b.id));
  return { conHora, sinHora, todos: [...conHora, ...sinHora] };
}

export function etapaOP21(tMs: number): EtapaOP21 {
  return ETAPAS_OP21.find((stage) => tMs >= stage.desde && tMs < stage.hasta) ?? ETAPAS_OP21.at(-1)!;
}

/** Encola todos los eventos temporizados cruzados; retroceder elimina de la cola los posteriores al reloj. */
export function actualizarColaOP21(queue: readonly string[], events: readonly NarrEvent[], desde: number, hasta: number): string[] {
  if (hasta < desde) return queue.filter((id) => {
    const event = events.find((item) => item.id === id);
    return event?.t !== null && event !== undefined && evMs(event) <= hasta;
  });
  if (hasta === desde) return [...queue];
  const seen = new Set(queue);
  const crossed = events.filter((event) => event.t !== null && evMs(event) > desde && evMs(event) <= hasta && !seen.has(event.id));
  return [...queue, ...crossed.map((event) => event.id)];
}
