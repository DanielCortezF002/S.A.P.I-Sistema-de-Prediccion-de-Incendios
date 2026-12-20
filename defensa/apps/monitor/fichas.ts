/**
 * Acontecimientos numerados y el contenido de sus fichas (OP10). Lógica pura.
 * La numeración es cronológica y estable; lo que no tiene hora acreditada se numera aparte (S1, S2…) y nunca se le
 * asigna una hora.
 */
import { CAPAS, PUBLICACION, capaDe } from "./capas.ts";
import { claro, cuando, fuenteCorta, medicion, naturaleza, sectorClaro } from "./claro.ts";
import { EXPERIMENTAL } from "./experimental.ts";
import { goesEn } from "./evolucion.ts";
import { HOUR, compass, fmtChile, fmtUTC, parseT } from "./model.ts";
import type { MonitorData } from "./model.ts";
import { dmcAt, esConfirmado, evidenciaConfirmacion, evMs } from "./narrative.ts";
import type { NarrData, NarrEvent } from "./narrative.ts";
import { celdaDe } from "./semaforo.ts";
import type { Estado } from "./semaforo.ts";

export function numerar(narr: NarrData): Map<string, string> {
  const out = new Map<string, string>();
  const conHora = narr.eventos.filter((e) => e.t !== null).sort((a, b) => evMs(a) - evMs(b) || a.id.localeCompare(b.id));
  conHora.forEach((e, i) => out.set(e.id, String(i + 1)));
  narr.eventos.filter((e) => e.t === null).forEach((e, i) => out.set(e.id, `S${i + 1}`));
  return out;
}

export function verificacion(e: NarrEvent): string {
  if (e.evidencia === "pendiente-investigador") return "Pendiente de evidencia: no se presenta como hecho";
  if (e.evidencia === "reportado-prensa") return "Reportado por prensa (fuente secundaria): sin confirmar";
  if (esConfirmado(e.id)) return `Confirmado en el dataset V2.5${evidenciaConfirmacion(e.id) ? `: ${evidenciaConfirmacion(e.id)}` : ""}`;
  if (e.evidencia === "reportado") return "Reportado: sin confirmar";
  return "Lectura de los datos hecha por el monitor: sin confirmar";
}

export interface Fila {
  rotulo: string;
  valor: string;
}
export interface Ficha {
  /** Estado 30-30-30 de la estación asociado al instante, cuando la asociación está acreditada. */
  estado?: Estado;
  clave: string;
  sobretitulo: string;
  titulo: string;
  texto: string[];
  /** Lo que se lee primero (OP14). */
  principal?: Fila[];
  /** Trazabilidad completa: se muestra como «información técnica» cuando existe la vista principal. */
  filas: Fila[];
}

/** Cómo se obtiene cada tipo de dato y qué no permite afirmar. */
const METODO: Record<string, [string, string]> = {
  dmc15: ["Archivos históricos de la estación, muestras de 15 minutos", "Un solo punto: no describe cada celda. No registra ráfagas."],
  res303030: ["Recuento de los tres umbrales sobre estaciones y reanálisis", "ERA5-Land no trae viento. No es una probabilidad."],
  informe: ["Horas publicadas por prensa, recogidas en el informe de defensa", "Hora reportada: no es ignición ni observación satelital."],
  cronologia: ["Transcripción de prensa que cita a CONAF, PDI o el municipio", "Fuente secundaria, sin URL ni copia con hash por evento. Sin coordenadas."],
  goes: ["Producto de incendios GOES-16 ABI L2 (FDC): primera imagen con un píxel marcado como fuego, leída de los 144 archivos originales", "Píxel de ~2 km cada 10 min. La copia solo cubre del 2-feb 12:00 al 3-feb 11:59 UTC. No es la ignición. Los nombres de los archivos no coinciden con su fecha interna (vale la interna) y su licencia debe aclararse antes de una difusión pública."],
  firms: ["NASA FIRMS, VIIRS S-NPP, producto estándar: un punto por píxel térmico de cada pasada", "No mide superficie quemada ni dirección. Entre pasadas no hay observación."],
  emsr715: ["Delimitación sobre imagen satelital del 5 de febrero", "Resultado posterior: no es evidencia horaria."],
  emsn188: ["Fotointerpretación de daños sobre imágenes posteriores", "Resultado posterior; cubre solo el área evaluada."],
  conaf: ["Registro institucional de la temporada (IDE Minagri)", "Sin hora. La causa registrada es de CONAF y SAPI no la verifica."],
};


export function fichaEvento(narr: NarrData, data: MonitorData, id: string, eventoExtra?: NarrEvent, numeroExtra?: string): Ficha | null {
  const e = eventoExtra ?? narr.eventos.find((x) => x.id === id);
  if (!e) return null;
  const num = numeroExtra ?? numerar(narr).get(id) ?? "sin número";
  const celda = e.ancla ? celdaDe(narr, e.ancla[0], e.ancla[1]) : null;
  const filas: Fila[] = [];
  if (e.t !== null) {
    const ms = evMs(e);
    filas.push({ rotulo: "Hora de Chile", valor: fmtChile(ms) + (e.tHasta && e.tHasta !== e.t ? ` → ${fmtChile(parseT(e.tHasta))}` : "") });
    filas.push({ rotulo: "UTC", valor: fmtUTC(ms) });
  } else filas.push({ rotulo: "Hora", valor: "sin hora acreditada" });
  filas.push({ rotulo: "Categoría", valor: e.t === null ? (e.evidencia === "pendiente-investigador" ? "Pendiente de evidencia (sin hora)" : "Resultado retrospectivo (sin hora)") : CAPAS.find((c) => c.id === capaDe(e))!.label });
  filas.push({ rotulo: "Sector", valor: e.sector ?? "sin sector documentado" });
  filas.push({ rotulo: "Celda", valor: celda ? celda.id : "sin celda asignada" });
  if (e.t !== null) {
    const ms = evMs(e);
    const m = dmcAt(narr, ms);
    filas.push({
      rotulo: "Meteorología (estación DMC)",
      valor: m && m.tempC !== null ? `${m.tempC.toFixed(1)} °C · HR ${m.rh ?? "s/d"} % · viento ${m.wind10Kmh?.toFixed(1) ?? "s/d"} km/h${m.windDirFrom !== null ? ` desde ${compass(m.windDirFrom)}` : ""} · 30-30-30: ${m.crit.n} de 3` : "sin dato",
    });
    const firms = data.firms.filter((h) => Math.abs(parseT(h.t) - ms) <= HOUR / 2).length;
    const goes = goesEn(ms + 10 * 60_000, 20).length;
    filas.push({ rotulo: "Detecciones cercanas en el tiempo", valor: `${firms} FIRMS (±30 min) · ${goes} píxeles GOES (±10 min)` });
  }
  filas.push({ rotulo: "Fuente", valor: e.fuente ? `${e.fuente.nombre} · ${e.fuente.archivo}${e.fuente.sha256 ? ` · SHA-256 ${e.fuente.sha256.slice(0, 16)}…` : ""}` : "sin fuente acreditada" });
  filas.push({ rotulo: "Verificación", valor: verificacion(e) });
  filas.push({ rotulo: "Publicación", valor: PUBLICACION });
  if (e.ancla) {
    const [lon, lat] = e.ancla;
    filas.push({ rotulo: "Coordenadas", valor: `${lat.toFixed(4)}, ${lon.toFixed(4)}` });
    const x = EXPERIMENTAL.celdas.find((c) => lon >= c.bbox[0] && lon <= c.bbox[2] && lat >= c.bbox[1] && lat <= c.bbox[3]);
    filas.push({ rotulo: "Topografía", valor: x ? `${Math.round(x.elevM)} m de altitud · pendiente ${x.pendienteDeg.toFixed(1)}° (celda ${x.id}, 0,02°)` : "sin dato para este punto" });
  } else filas.push({ rotulo: "Coordenadas", valor: "la fuente no entrega una ubicación" });
  const [metodo, limites] = METODO[e.fuente?.id ?? ""] ?? ["sin método documentado", "Pendiente de evidencia."];
  filas.push({ rotulo: "Método de adquisición", valor: metodo });
  filas.push({ rotulo: "Limitaciones", valor: limites });
  filas.push({ rotulo: "Identificador", valor: e.id });
  filas.push({ rotulo: "Título en el registro", valor: e.titulo });
  filas.push({ rotulo: "Descripción original", valor: e.texto });
  const x = claro(e);
  const med = medicion(narr, e);
  const principal: Fila[] = [
    { rotulo: "Cuándo", valor: cuando(e) },
    { rotulo: "Dónde", valor: sectorClaro(e) ?? "sin sector acreditado" },
    { rotulo: "Fuente", valor: fuenteCorta(e) },
    { rotulo: "Tipo de evidencia", valor: naturaleza(e) },
  ];
  const m0 = e.t === null ? null : dmcAt(narr, evMs(e));
  return { clave: `ev:${id}`, sobretitulo: `Acontecimiento ${num}`, titulo: x.titulo, texto: [`${x.que}${med ? ` Medición: ${med}.` : ""}`, `Por qué importa: ${x.porque}`], principal, filas, estado: m0?.crit.estado };
}

export function fichaEstacion(narr: NarrData, nombre: string, codigo: string, tMs: number): Ficha {
  const m = dmcAt(narr, tMs);
  return {
    estado: m?.crit.estado,
    clave: "estacion",
    sobretitulo: "Estación meteorológica (no es un foco)",
    titulo: `DMC ${codigo} · ${nombre}`,
    texto: ["Observación puntual. Cuando se usa para colorear celdas es una referencia regional, no una medición en cada una."],
    filas: [
      { rotulo: "Muestra", valor: m ? fmtChile(m.sampleMs) : "sin dato" },
      { rotulo: "Temperatura", valor: m?.tempC === null || !m ? "sin dato" : `${m.tempC.toFixed(1)} °C` },
      { rotulo: "Humedad relativa del aire", valor: m?.rh === null || !m ? "sin dato" : `${m.rh} %` },
      { rotulo: "Viento (promedio 10 min)", valor: m?.wind10Kmh === null || !m || m.windDirFrom === null ? "sin dato" : `${m.wind10Kmh!.toFixed(1)} km/h desde ${Math.round(m.windDirFrom)}° ${compass(m.windDirFrom)}` },
      { rotulo: "Ráfagas", valor: "la estación no las registra en este dataset" },
      { rotulo: "30-30-30", valor: m ? `${m.crit.n} de 3 criterios` : "sin dato" },
      { rotulo: "Fuente", valor: "Dirección Meteorológica de Chile, archivos históricos 2024 (descargados en 2026)" },
    ],
  };
}

/** Horas con detecciones FIRMS (marcadores consultables de la línea temporal). */
export function horasFirms(data: MonitorData): { ms: number; n: number }[] {
  const m = new Map<number, number>();
  for (const h of data.firms) {
    const k = Math.floor(parseT(h.t) / HOUR) * HOUR;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].map(([ms, n]) => ({ ms, n })).sort((a, b) => a.ms - b.ms);
}

const SATELITE: Record<string, string> = { N: "S-NPP", "1": "NOAA-20", "2": "NOAA-21", T: "Terra", A: "Aqua" };
const confianza = (c: string) => (c === "l" ? "baja" : c === "h" ? "alta" : c === "n" ? "nominal" : c);

export function fichaPaso(narr: NarrData, data: MonitorData, ms: number): Ficha {
  const hits = data.firms.filter((h) => Math.floor(parseT(h.t) / HOUR) * HOUR === ms);
  const celdas = new Map<string, number>();
  for (const h of hits) {
    const id = h.cell ?? celdaDe(narr, h.lon, h.lat)?.id ?? "fuera de la malla";
    celdas.set(id, (celdas.get(id) ?? 0) + 1);
  }
  const horas = [...new Set(hits.map((h) => h.t))];
  return {
    clave: `paso:${ms}`,
    sobretitulo: "Detecciones FIRMS de una hora",
    titulo: `${hits.length} ${hits.length === 1 ? "detección" : "detecciones"} térmicas`,
    texto: ["Son píxeles observados en una pasada del satélite. Las simultáneas no representan propagación ni un orden entre ellas; no son área quemada."],
    principal: [
      { rotulo: "Cuándo", valor: horas.map((t) => fmtChile(parseT(t))).join(" · ") },
      { rotulo: "Fuente", valor: "NASA FIRMS, satélite S-NPP" },
      { rotulo: "Tipo de evidencia", valor: "Observación satelital" },
    ],
    filas: [
      { rotulo: "Hora de Chile", valor: horas.map((t) => fmtChile(parseT(t))).join(" · ") },
      { rotulo: "UTC", valor: horas.map((t) => fmtUTC(parseT(t))).join(" · ") },
      { rotulo: "Celdas", valor: [...celdas.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join(" · ") },
      { rotulo: "Potencia radiativa (FRP)", valor: `máxima ${Math.max(0, ...hits.map((h) => h.frp ?? 0)).toFixed(1)} MW` },
      { rotulo: "Confianza", valor: ["h", "n", "l"].map((k) => `${confianza(k)}: ${hits.filter((h) => h.conf === k).length}`).join(" · ") },
      { rotulo: "Fuente", valor: `NASA FIRMS VIIRS ${[...new Set(hits.map((h) => SATELITE[h.sat] ?? h.sat))].join(", ")} (producto estándar)` },
      { rotulo: "Alcance", valor: "solo las del encuadre del monitor" },
    ],
  };
}

export function fichaDeteccion(narr: NarrData, data: MonitorData, i: number): Ficha | null {
  const h = data.firms[i];
  if (!h) return null;
  const ms = parseT(h.t);
  const celda = h.cell ?? celdaDe(narr, h.lon, h.lat)?.id ?? "fuera de la malla";
  return {
    clave: `det:${i}`,
    sobretitulo: "Detección térmica FIRMS",
    titulo: `Detección en ${celda}`,
    texto: ["Un píxel térmico de unos 375 m: no es una ignición ni mide superficie quemada."],
    principal: [
      { rotulo: "Cuándo", valor: fmtChile(ms) },
      { rotulo: "Intensidad observada", valor: h.frp === null ? "sin dato" : `${h.frp.toFixed(1)} MW (potencia radiativa)` },
      { rotulo: "Fuente", valor: `NASA FIRMS, satélite ${SATELITE[h.sat] ?? h.sat}` },
      { rotulo: "Tipo de evidencia", valor: "Observación satelital" },
    ],
    filas: [
      { rotulo: "Hora de Chile", valor: fmtChile(ms) },
      { rotulo: "UTC", valor: fmtUTC(ms) },
      { rotulo: "Posición", valor: `${h.lat.toFixed(4)}, ${h.lon.toFixed(4)}` },
      { rotulo: "Potencia radiativa", valor: h.frp === null ? "sin dato" : `${h.frp.toFixed(1)} MW` },
      { rotulo: "Confianza", valor: confianza(h.conf) },
      { rotulo: "Fuente", valor: `NASA FIRMS VIIRS ${SATELITE[h.sat] ?? h.sat}` },
    ],
  };
}

/** Píxel GOES consultado en el mapa: todas las imágenes de la última hora que marcaron fuego en esa posición. */
export function fichaGoes(tMs: number, lon: number, lat: number): Ficha | null {
  const aqui = goesEn(tMs).filter((g) => g[1] === lon && g[2] === lat);
  if (!aqui.length) return null;
  const ultimo = aqui[aqui.length - 1]!;
  const imagen = goesEn(tMs).filter((g) => g[0] === ultimo[0]).length;
  return {
    clave: `goes:${lon},${lat}`,
    sobretitulo: "Detección térmica GOES-16",
    titulo: "Calor visto por el satélite geoestacionario",
    texto: [
      "GOES-16 mira siempre la misma zona y entrega una imagen cada 10 minutos, con píxeles de unos 2 km. El cuadro marca el centro de un píxel donde el producto de incendios señaló fuego.",
      "No indica el punto exacto, ni la superficie quemada, ni la hora de inicio.",
    ],
    principal: [
      { rotulo: "Última imagen", valor: fmtChile(ultimo[0]) },
      { rotulo: "Imágenes con señal aquí (última hora)", valor: String(aqui.length) },
      { rotulo: "Píxeles con señal en esa imagen", valor: String(imagen) },
      { rotulo: "Fuente", valor: "NOAA, satélite GOES-16" },
      { rotulo: "Tipo de evidencia", valor: "Observación satelital" },
    ],
    filas: [
      { rotulo: "Centro del píxel", valor: `${lat.toFixed(4)}, ${lon.toFixed(4)}` },
      { rotulo: "UTC", valor: aqui.map((g) => fmtUTC(g[0]).slice(-9)).join(" · ") },
      { rotulo: "Potencia radiativa", valor: aqui.map((g) => (g[3] < 0 ? "sin dato" : `${g[3]} MW`)).join(" · ") },
      { rotulo: "Método de adquisición", valor: "Producto ABI L2 de incendios (FDC), disco completo" },
      { rotulo: "Limitaciones", valor: "La copia cubre del 2-feb 12:00 al 3-feb 11:59 UTC. Temperatura de brillo y categoría del píxel quedan en el archivo sellado, no en el monitor." },
      { rotulo: "Archivos originales", valor: "Sus nombres traen fechas de marzo y abril: la fecha válida es la interna. La licencia que declaran es contradictoria y debe aclararse por escrito antes de una difusión pública." },
    ],
  };
}
