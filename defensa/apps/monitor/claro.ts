/**
 * Lenguaje claro de cada acontecimiento (OP14): título, qué ocurrió, por qué importa, fuente resumida y naturaleza
 * de la evidencia. No agrega datos: la descripción original, los archivos y las limitaciones siguen en la
 * información técnica de la ficha.
 */
import { fmtChile } from "./model.ts";
import { dmcAt, evMs } from "./narrative.ts";
import type { NarrData, NarrEvent } from "./narrative.ts";

export interface Claro {
  titulo: string;
  que: string;
  porque: string;
}

const TEXTOS: Record<string, Claro> = {
  "m-temp-30": { titulo: "Calor intenso en la estación", que: "La estación de Rodelillo supera los 30 °C por primera vez en estos días.", porque: "Es una de las tres condiciones de la regla 30-30-30. Se mide en un punto, no en todo el territorio." },
  "i-t0": { titulo: "Inicio reportado del incendio", que: "La prensa sitúa el comienzo desde las 11:56, en el sector sur (Peñuelas y Las Tablas).", porque: "Es la referencia de la narración. Es una hora reportada: no es la hora exacta de ignición." },
  "crono-00": { titulo: "Aviso de un foco en Las Taguas", que: "La prensa, citando a CONAF, informa la declaración de un foco en Las Taguas.", porque: "Es uno de los primeros avisos. No está confirmado." },
  "m-hr-30": { titulo: "Aire muy seco en la estación", que: "La humedad relativa del aire baja a 30 % o menos.", porque: "Es la segunda condición de la regla 30-30-30." },
  "m-303030": { titulo: "Las tres condiciones nunca coinciden", que: "Se cumplen dos de las tres, pero nunca las tres a la vez, en ninguna de las fuentes meteorológicas revisadas.", porque: "Una regla de tres umbrales en un punto no entregó una señal completa ese día." },
  "crono-01": { titulo: "Aviso en Antena Melosilla", que: "La prensa, citando a CONAF, informa otra declaración de foco.", porque: "Muestra varios avisos en pocos minutos. No está confirmado." },
  "crono-02": { titulo: "Aviso en Deslinde La Flecha", que: "La prensa informa la declaración y el inicio del trabajo de brigadistas.", porque: "Es una acción de respuesta reportada, sin fuente primaria." },
  "crono-03": { titulo: "Hora de referencia municipal", que: "La Municipalidad, citada por prensa, usa las 12:05 como hora de referencia.", porque: "Sirve para ordenar el relato. No es una hora de ignición." },
  "crono-04": { titulo: "Aviso desde una torre de observación", que: "Según un informe policial citado por prensa, la torre Alfa del fundo Las Tablas detecta el fuego.", porque: "Sería una observación desde tierra. No está confirmada." },
  "d-goes": { titulo: "Primera señal de calor desde un satélite", que: "El satélite GOES-16 marca un píxel con fuego al sur de la matriz.", porque: "Es la primera señal satelital en los archivos revisados. No es la hora de inicio: cada píxel mide unos 2 km." },
  "crono-07": { titulo: "Aviso en el fundo Las Tablas", que: "La prensa, citando a CONAF, informa una declaración de foco.", porque: "Sitúa la actividad en el sector sur. No está confirmado." },
  "crono-08": { titulo: "Primer ataque de CONAF reportado", que: "La prensa cita la bitácora de CONAF con el primer ataque al fuego.", porque: "Es un hito de respuesta reportado, no verificado." },
  "crono-09": { titulo: "Registro reportado de otro satélite (NOAA-20)", que: "La cronología de prensa anota la primera detección de NOAA-20.", porque: "El monitor no carga datos de NOAA-20: solo cita el reporte." },
  "d-firms-paso1": { titulo: "Primera vista detallada desde el satélite S-NPP", que: "Una sola pasada registra 73 puntos de calor al mismo tiempo; 62 caen dentro del mapa.", porque: "Muestra dónde había calor con más detalle (unos 375 m). Todos son del mismo instante: no dibujan un recorrido." },
  "crono-10": { titulo: "Reporte de la pasada S-NPP", que: "La cronología de prensa anota la primera detección de S-NPP.", porque: "Coincide con la hora del dato satelital." },
  "m-viento-30": { titulo: "El viento llega a 30 km/h", que: "La estación registra por primera vez viento de 30 km/h o más.", porque: "Ocurre varias horas después del inicio reportado." },
  "d-pico": { titulo: "Inicio de la hora con más detecciones", que: "Este intervalo comienza a las 05:00 UTC (02:00 en Chile). El agregado retrospectivo de la hora completa suma 224 detecciones y solo se conoce al cerrar el intervalo.", porque: "A las 05:00 el mapa todavía muestra únicamente observaciones hasta ese instante. La pasada S-NPP efectiva fue a las 05:56 UTC y se presenta aparte; no equivale al inicio de la hora." },
  "metric-count-snp-max-pass": { titulo: "Pasada con m\u00e1s detecciones S-NPP", que: "Una pasada VIIRS S-NPP registra 224 puntos t\u00e9rmicos en el mismo instante.", porque: "Es la mayor cantidad en una pasada; no equivale a igniciones ni superficie quemada." },
  "metric-frp-snp-max": { titulo: "Máxima potencia radiativa en una pasada", que: "La suma FRP alcanza su máximo registrado en una pasada VIIRS S-NPP.", porque: "La potencia radiativa indica intensidad observada por píxel; no equivale a contar detecciones, medir superficie quemada ni contar incendios." },
  "s-EXTr0c-1": { titulo: "Calor en una zona nueva", que: "El satélite registra calor por primera vez en esta casilla, fuera de la matriz.", porque: "Indica dónde se observó, no cómo llegó hasta ahí." },
  "s-EXTr-2c2": { titulo: "Calor en otra zona nueva", que: "El satélite registra dos puntos de calor simultáneos en una casilla sin detecciones previas.", porque: "Indica dónde se observó, no cómo llegó hasta ahí." },
  "s-EXTr-1c3": { titulo: "Calor en una casilla sin detecciones previas", que: "El satélite registra calor por primera vez en esta casilla.", porque: "Indica dónde se observó, no cómo llegó hasta ahí." },
  "a-perimetro": { titulo: "Superficie afectada, medida después", que: "El perímetro final se midió con una imagen del 5 de febrero.", porque: "Es el resultado del incendio, no una observación hora a hora." },
  "a-danos": { titulo: "Edificaciones dañadas, evaluadas después", que: "Un servicio europeo de emergencias evaluó los daños sobre imágenes posteriores.", porque: "Dimensiona el impacto urbano. No indica cuándo ocurrió cada daño." },
  "a-conaf": { titulo: "Registro oficial de CONAF", que: "CONAF registra el incendio como «Complejo Las Tablas», sin hora.", porque: "Es un registro institucional posterior." },
  "r-hito": { titulo: "Respuesta: sin hitos documentados", que: "No hay hitos de respuesta con fecha y fuente.", porque: "Es un vacío de evidencia y no se rellena." },
  "r-control": { titulo: "Control del incendio: sin dato", que: "No hay datos acreditados sobre contención, control o extinción.", porque: "Es un vacío de evidencia y no se rellena." },
};

export function claro(e: NarrEvent): Claro {
  return TEXTOS[e.id] ?? { titulo: e.titulo, que: e.texto, porque: "Sin explicación resumida." };
}

/** Hora para leer. El máximo horario se registra por hora completa: se dice cuál y a qué pasada corresponde. */
export function cuando(e: NarrEvent): string {
  if (e.t === null) return "sin hora acreditada";
  const t = fmtChile(evMs(e));
  return e.id === "d-pico" ? `${t} (inicio del intervalo 05:00–06:00 UTC; agregado conocido al cierre; pasada S-NPP a las 05:56 UTC)` : t;
}

const FUENTE: Record<string, string> = {
  dmc15: "Dirección Meteorológica de Chile (estación Rodelillo)",
  res303030: "Estaciones y reanálisis meteorológicos (revisión SAPI)",
  informe: "Informe de defensa, a partir de horas de prensa",
  cronologia: "Prensa (fuente secundaria)",
  goes: "NOAA, satélite GOES-16",
  firms: "NASA FIRMS, satélite S-NPP",
  emsr715: "Copernicus EMS (Unión Europea)",
  emsn188: "Copernicus EMS (Unión Europea)",
  conaf: "CONAF",
};

export const fuenteCorta = (e: NarrEvent): string => (e.fuente ? FUENTE[e.fuente.id] ?? e.fuente.nombre : "sin fuente acreditada");

export function naturaleza(e: NarrEvent): string {
  if (e.evidencia === "pendiente-investigador") return "Sin evidencia todavía";
  if (e.evidencia === "reportado" || e.evidencia === "reportado-prensa") return "Reportado, sin confirmar";
  if (e.categoria === "afectacion") return e.id === "a-conaf" ? "Registro oficial posterior" : "Evaluación posterior al incendio";
  if (e.categoria.startsWith("meteo")) return "Medición meteorológica";
  return "Observación satelital";
}

/** Sector en palabras: sin identificadores de casilla ni coordenadas; `null` si la fuente no lo acredita. */
export function sectorClaro(e: NarrEvent): string | null {
  if (!e.sector) return null;
  if (e.categoria.startsWith("meteo")) return "Estación de Rodelillo (Valparaíso)";
  if (e.id === "i-t0") return "Sector sur: Peñuelas y Las Tablas (según informe)";
  if (e.id.startsWith("crono-")) return null;
  if (e.id === "d-firms-paso1") return "Varios sectores, varios fuera de la matriz de 50 celdas";
  const ref = /ref\. OSM: ([^(·]+?)(?: \(a [^)]*\))?$/.exec(e.sector) ?? /referencia[^:]*: ([^(·,]+)/.exec(e.sector);
  if (ref) return `Cerca de ${ref[1]!.trim()}${/EXT/.test(e.sector) ? ", fuera de la matriz de 50 celdas" : ""}`;
  if (e.id === "a-conaf") return "Reserva Lago Peñuelas y Las Tablas";
  if (e.id === "a-perimetro" || e.id === "a-danos") return "Valparaíso, Viña del Mar, Quilpué y entorno";
  return /EXT/.test(e.sector) ? "Fuera de la matriz de 50 celdas" : e.sector;
}

/** Detalle de la medición de la estación en el instante del acontecimiento (solo acontecimientos meteorológicos). */
export function medicion(narr: NarrData, e: NarrEvent): string | null {
  if (!e.categoria.startsWith("meteo") || e.t === null) return null;
  const m = dmcAt(narr, evMs(e));
  if (!m || m.tempC === null) return null;
  return `${m.tempC.toFixed(1).replace(".", ",")} °C · humedad ${m.rh ?? "s/d"} % · viento ${m.wind10Kmh?.toFixed(1).replace(".", ",") ?? "s/d"} km/h`;
}
