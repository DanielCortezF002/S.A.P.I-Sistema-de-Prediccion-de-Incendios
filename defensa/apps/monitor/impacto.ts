/** Datos del panel de impacto (Frente E). Balances publicados: sin hora, sin reparto y sin relación con el reproductor. */
import raw from "../../data/monitor/impacto.json";

export type Certeza = "VERIFIED" | "REPORTED" | "PARTIAL" | "NOT VERIFIED";
export interface Revision {
  fecha: string;
  valor: number | string;
  unidad?: string;
  emisor?: string;
  nota?: string;
  fuente: string;
}
export interface Indicador {
  id: string;
  dimension: string;
  etiqueta: string;
  valor: number | Record<string, number> | null;
  unidad: string;
  fuente: string;
  certeza: Certeza;
  fecha_corte: string;
  alcance_territorial: string;
  metodologia: string;
  mostrar_en_panel: boolean;
  revisiones?: Revision[];
  discrepancias?: string;
  rango?: { min: number; max: number };
  alternativas?: { valor: number | string; emisor: string; certeza: Certeza; fuente: string; no_comparable?: boolean }[];
  desglose?: Record<string, number>;
}
export const IMPACTO = raw as unknown as {
  meta: { reglaDeOro: string; certeza: Record<string, string> };
  indicadores: Indicador[];
  imagenes: { id: string; web: string; descripcion: string; autor: string; licencia: string; fecha_adquisicion: string; fecha_publicacion: string; estado: string; sha256: string; reducida_sha256: string }[];
  fuentes: { id: string; titulo: string; tipo: string; url: string; sha256: string; publicada: string | null }[];
};

/** Emisor de cada cifra, tomado de los títulos de sus fuentes. */
export const EMISOR: Record<string, string> = {
  "H-FALLECIDOS": "Fiscalía y Juzgado de Garantía, vía La Tercera y CNN Chile",
  "H-QUEMADOS": "Ministerio de Salud",
  "V-MINVU-CATASTRO": "MINVU",
  "V-EMSN188": "Copernicus EMS (EMSN188)",
  "P-FIBE": "Plan de Reconstrucción, citado por Libertad y Desarrollo",
  "T-SUPERFICIE": "CONAF",
  "T-URBANO": "Copernicus EMS (EMSN188)",
  "U-ELECTRICIDAD": "SEC, vía La Tercera",
  "U-AGUA": "SISS (catastro de Esval), vía La Tercera",
  "E-ESTABLECIMIENTOS": "Ministerio de Educación",
  "A-COBERTURA": "Copernicus EMS (EMSR715) · cálculo SAPI",
  "A-BOSQUE-NATIVO": "Proyecto Tayú y Mongabay Latam",
  "A-JARDIN-BOTANICO": "Dirección del Jardín Botánico, prensa y PUCV",
};

/** Unidad mostrada cuando el contrato nombra la misma cosa de dos maneras (etiqueta «empalmes», unidad «clientes»). */
export const UNIDAD: Record<string, string> = { "U-ELECTRICIDAD": "empalmes (clientes)" };

export const nf = (x: number, k = 2) => x.toLocaleString("es-CL", { maximumFractionDigits: k });
export const fecha = (s: string) => s.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3-$2-$1").replace(/T(\d{2}:\d{2})Z/, " $1 UTC").replace(/T(\d{2}:\d{2})-0\d:00/, " $1 Chile");
export const indicador = (id: string): Indicador => IMPACTO.indicadores.find((i) => i.id === id)!;

/** Lo que el panel muestra lo decide el contrato (`mostrar_en_panel`), no una lista en el código. */
export const visibles = (ind: readonly Indicador[] = IMPACTO.indicadores): Indicador[] => ind.filter((i) => i.mostrar_en_panel);
