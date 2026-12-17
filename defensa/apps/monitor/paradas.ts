/**
 * Pausas narrativas del recorrido guiado (OP14). Lógica pura.
 * Un grupo reúne acontecimientos cercanos en el tiempo y se detiene en la hora del último, para no mostrar nada que
 * el reloj no haya alcanzado. Cada acontecimiento conserva su propia hora: agrupar no los hace simultáneos.
 */
import { EVOLUCION } from "./evolucion.ts";
import { parseT } from "./model.ts";
import type { MonitorData } from "./model.ts";
import { evMs } from "./narrative.ts";
import type { NarrData } from "./narrative.ts";
import { NARRACION_SEGUNDOS } from "./ritmo.ts";

/** Encuadre de la pausa: la estación o un punto acreditado, el sector sur reportado o el territorio completo. */
export type VistaParada = "punto" | "origen" | "general";

export interface Parada {
  id: string;
  t: number;
  titulo: string;
  porque: string;
  eventos: string[];
  vista: VistaParada;
  punto: [number, number] | null;
  /** Segundos que dura la pausa en la modalidad cronometrada. */
  segundos: number;
}

/** Una pasada = detecciones de un mismo satélite con la misma hora de adquisición. */
export interface Pasada {
  t: number;
  sat: string;
  noche: boolean;
  n: number;
  frp: number;
}

export function pasadas(data: MonitorData): Pasada[] {
  const m = new Map<string, Pasada>();
  for (const h of data.firms) {
    const t = parseT(h.t);
    const k = `${t}|${h.sat}`;
    const p = m.get(k) ?? { t, sat: h.sat, noche: false, n: 0, frp: 0 };
    p.n++;
    p.frp += h.frp ?? 0;
    // La pasada nocturna de S-NPP sobre la zona ocurre de madrugada (hora UTC 4 a 7).
    const hora = new Date(t).getUTCHours();
    p.noche = hora >= 3 && hora < 9;
    m.set(k, p);
  }
  return [...m.values()].sort((a, b) => a.t - b.t);
}

/**
 * Momento crítico. Métrica definida antes de buscarlo: **detecciones térmicas por pasada de un mismo sensor**
 * (VIIRS S-NPP, píxel de ~375 m). No mezcla sensores ni resoluciones. No mide ignición, propagación ni superficie.
 */
export function pasadaCritica(data: MonitorData): Pasada {
  return pasadas(data).reduce((a, b) => (b.n > a.n ? b : a));
}

const DEF: readonly Omit<Parada, "t" | "punto">[] = [
  { id: "calor", titulo: "Antes del inicio: el calor", porque: "El día ya era cálido antes del primer aviso. Esta medición no es el inicio del fuego.", eventos: ["m-temp-30"], vista: "punto", segundos: 8 },
  { id: "inicio", titulo: "Comienzan los avisos de fuego", porque: "En diez minutos se acumulan avisos de prensa y la estación marca aire muy seco.", eventos: ["i-t0", "crono-00", "m-hr-30", "m-303030", "crono-01", "crono-02", "crono-03", "crono-04"], vista: "origen", segundos: 22 },
  { id: "goes", titulo: "El primer satélite ve calor", porque: "Es la primera observación independiente de los reportes en tierra.", eventos: ["d-goes"], vista: "punto", segundos: 16 },
  { id: "respuesta", titulo: "Reportes de combate", porque: "La prensa registra las primeras acciones de respuesta. No hay fuente primaria.", eventos: ["crono-07", "crono-08"], vista: "general", segundos: 8 },
  { id: "pasada", titulo: "Primera vista detallada", porque: "Una pasada satelital muestra calor en varios sectores a la vez.", eventos: ["crono-09", "d-firms-paso1", "crono-10"], vista: "general", segundos: 16 },
  { id: "viento", titulo: "Se levanta el viento", porque: "El viento llega al umbral horas después del inicio reportado.", eventos: ["m-viento-30"], vista: "punto", segundos: 8 },
  { id: "critico", titulo: "Momento de mayor actividad observada", porque: "Ninguna otra pasada del mismo satélite registra tantos puntos de calor.", eventos: ["d-pico", "s-EXTr0c-1", "s-EXTr-2c2"], vista: "general", segundos: 22 },
];

export function paradas(narr: NarrData, data: MonitorData): Parada[] {
  return DEF.map((d) => {
    const evs = d.eventos.map((id) => narr.eventos.find((e) => e.id === id)!);
    // La hora del acontecimiento GOES está al minuto; el píxel existe desde las 15:10:21 y la pausa debe poder mostrarlo.
    const t = d.id === "critico" ? pasadaCritica(data).t : Math.max(...evs.map(evMs), d.id === "goes" ? EVOLUCION.goes[0]![0] : 0);
    const ancla = d.vista === "punto" ? evs.find((e) => e.ancla)?.ancla ?? null : null;
    return { ...d, t, punto: ancla ? [ancla[0], ancla[1]] : null };
  });
}

/** Pasada con más potencia radiativa sumada: otra métrica, que no se compara con el número de detecciones. */
export function pasadaMaxFrp(data: MonitorData): Pasada {
  return pasadas(data).reduce((a, b) => (b.frp > a.frp ? b : a));
}

/** Sin la capa GOES, el recorrido salta la pausa que solo muestra datos GOES. */
export const sinGoes = (lista: readonly Parada[]): Parada[] => lista.filter((p) => p.id !== "goes");

/** Cuánto separa al primer y al último acontecimiento de un grupo, en minutos. El máximo horario no tiene minuto propio. */
export function minutosDeGrupo(narr: NarrData, p: Parada): number {
  const t = p.eventos.filter((id) => id !== "d-pico").map((id) => evMs(narr.eventos.find((e) => e.id === id)!));
  return t.length < 2 ? 0 : Math.round((Math.max(...t) - Math.min(...t)) / 60_000);
}

/** Primera pausa que el reloj cruza al avanzar de `desde` a `hasta` y que todavía no se mostró. */
export function paradaCruzada(lista: readonly Parada[], desde: number, hasta: number, vistas: ReadonlySet<string>): Parada | null {
  return lista.find((p) => p.t >= desde && p.t <= hasta && !vistas.has(p.id)) ?? null;
}

/** Cómo se sale de una pausa: a mano, sola tras N segundos, o con la demostración completa en cinco minutos. */
export type Avance = "manual" | "auto8" | "auto15" | "cinco";
export const AVANCES: readonly { id: Avance; label: string }[] = [
  { id: "manual", label: "Continuar a mano" },
  { id: "auto8", label: "Seguir sola tras 8 s" },
  { id: "auto15", label: "Seguir sola tras 15 s" },
  { id: "cinco", label: "Demostración de 5 min exactos" },
];

/** Total de la demostración cronometrada y tiempo que se reserva para explicar el cierre, en segundos. */
export const DEMO_SEGUNDOS = 300;
export const CIERRE_SEGUNDOS = 30;

export const pausasSegundos = (lista: readonly Parada[]): number => lista.reduce((a, p) => a + p.segundos, 0);
export const reproduccionCronometrada = (lista: readonly Parada[]): number => DEMO_SEGUNDOS - CIERRE_SEGUNDOS - pausasSegundos(lista);
/** Aceleración de la narración base para que reproducción, pausas y cierre sumen cinco minutos. */
export const factorCronometrado = (lista: readonly Parada[]): number => NARRACION_SEGUNDOS / reproduccionCronometrada(lista);

export function segundosDePausa(p: Parada, avance: Avance): number | null {
  return avance === "manual" ? null : avance === "auto8" ? 8 : avance === "auto15" ? 15 : p.segundos;
}

export const reloj = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
