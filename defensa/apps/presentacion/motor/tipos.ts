/**
 * Tipos del deck de defensa (DEF-01 §3–§6). TS plano: sin React ni DOM.
 * Modelo de navegación: sección › diapositiva › beat (DEF-01-CONCEPTO §4.1).
 */
import type { Clase } from "../../../shared/schemas/types.ts";

export type { Clase };

/** Nivel de zoom semántico (DEF-01-NARRATIVA §2). `ZS` = Z∅ (sistema, sin mapa). */
export type Zoom = "Z0" | "Z1" | "Z2" | "Z3" | "Z4" | "ZS";

export const ZOOM_ETIQUETA: Record<Zoom, string> = {
  Z0: "Z0 · Región",
  Z1: "Z1 · Corredor",
  Z2: "Z2 · Grilla",
  Z3: "Z3 · Celda",
  Z4: "Z4 · Dato",
  ZS: "Z∅ · Sistema",
};

/** E esencial · C comprimible a una frase · O opcional (pasa a anexo). */
export type Prioridad = "E" | "C" | "O";

/** Variantes de la retícula (DEF-01-NARRATIVA §4.1). */
export type Variante = "plena" | "ficha" | "plano" | "tabla" | "demo";

/** Capa del escenario cartográfico. Risk y Spread nunca comparten capa (DEF-02 §4). */
export type Capa = "ninguna" | "contorno" | "risk" | "spread";

export type DemoId = "risk" | "spread" | "lab" | "arquitectura" | "evidencias" | "lab-ilustrativo";

export interface Afirmacion {
  texto: string;
  /** IDs del catálogo (EV-xx / EX-xx). Obligatorio: ninguna afirmación sin fuente. */
  ev: string[];
  clase: Clase;
  /** Beat en que aparece (0 = visible desde el inicio). */
  beat?: number;
  /** Rótulo adicional visible junto a la clase (p. ej. "EXPERIMENTAL"). */
  rotulo?: string;
}

export interface Tabla {
  columnas: string[];
  filas: string[][];
  ev: string[];
  clase: Clase;
  rotulo?: string;
  /** Beat en que aparece cada fila (opcional, misma longitud que filas). */
  beatsFilas?: number[];
}

export interface NodoPlano {
  id: string;
  etiqueta: string;
  detalle?: string;
  /** Posición en una retícula de 4 columnas × 3 filas. */
  col: number;
  fila: number;
  beat?: number;
}

export interface Plano {
  nodos: NodoPlano[];
  aristas: Array<{ de: string; a: string; etiqueta?: string; beat?: number }>;
  ev: string[];
  clase: Clase;
}

/** Rótulo fijo en pantalla (no solo leyenda): SIMULADO, PENDIENTE, prototipo exploratorio… */
export interface RotuloFijo {
  texto: string;
  tipo: "simulado" | "pendiente" | "prototipo" | "experimental" | "aviso";
}

export interface Imagen {
  /** Clave en el registro de recursos del componente (no URL: offline). */
  recurso: string;
  alt: string;
  pie: string;
  ev: string[];
}

export interface Escenario {
  zoom: Zoom;
  capa?: Capa;
  /** Celda enfocada en Z3 (VP-xxx). */
  foco?: string;
}

export interface Diapositiva {
  id: string;
  titulo: string;
  variante: Variante;
  escenario?: Partial<Escenario>;
  bajada?: string;
  afirmaciones?: Afirmacion[];
  tabla?: Tabla;
  plano?: Plano;
  imagenes?: Imagen[];
  rotulos?: RotuloFijo[];
  /** Notas privadas: solo en la vista de expositor. */
  notas: string;
  /** Enlace directo (botón en la diapositiva) a una demo. */
  enlace?: DemoId;
  /** Beat "play": al llegar a este beat se abre la demo (disparable con clicker). */
  accion?: { beat: number; demo: DemoId };
  /** Elementos que aún no existen: se muestran como "Pendiente de validación". */
  pendientes?: string[];
  /** Estados por objetivo (sección 16): se "encienden" los marcadores de la sección 3. */
  objetivos?: Array<{ id: string; texto: string; estado?: string; beat?: number }>;
}

export interface Seccion {
  /** Clave de navegación: "1".."16" o "A". */
  clave: string;
  titulo: string;
  /** Zoom principal (el de cada diapositiva puede variar: Z0→Z1). */
  zoom: Zoom;
  mensaje: string;
  /** % de la duración configurada. Suma de las 16 = 100. Anexos = 0. */
  peso: number;
  prioridad: Prioridad;
  evidencias: string[];
  enlace?: DemoId;
  anexo?: boolean;
  diapositivas: Diapositiva[];
}

export interface Demo {
  id: DemoId;
  titulo: string;
  /** Ruta de la plataforma (contrato Release). null = ruta aún no existe. */
  ruta: string | null;
  estado: "disponible" | "pendiente";
  clase: Clase;
  rotulo?: string;
  /** Qué se muestra si la ruta no existe o no responde. */
  respaldo: string;
}

export interface Portada {
  nombreSistema: string;
  subtitulo: string;
  autor: string;
  docentes: string[];
  carrera: string;
  universidad: string;
  /** null = pendiente (no se inventa). */
  fecha: string | null;
  ev: string[];
}

export interface Deck {
  portada: Portada;
  secciones: Seccion[];
  /** Sección de anexos (fuera del tiempo). */
  anexos: Seccion;
  demos: Demo[];
}

/** Posición en el deck. `s` es el índice en `todasLasSecciones(deck)` (los anexos van al final). */
export interface Posicion {
  s: number;
  d: number;
  b: number;
}
