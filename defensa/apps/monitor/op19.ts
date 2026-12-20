import { parseT } from "./model.ts";
import type { NarrData, NarrEvent } from "./narrative.ts";
import type { Parada } from "./paradas.ts";

export interface ScoreH6 {
  cell_id: string;
  score: number;
  rank: number;
  display_rank: number;
  tie_group_size: number;
}

export interface CutH6 {
  t_utc: string;
  end_utc: string;
  score_levels: number;
  cut_sha256: string;
  rows: ScoreH6[];
}

export interface RankingOP19 {
  status: "passed" | "failed";
  cuts: CutH6[];
  reference?: { t_utc: string; rows: ScoreH6[] };
}

export const activeCut = (cuts: readonly CutH6[], clock: number) =>
  cuts.find((cut) => Date.parse(cut.t_utc) <= clock && clock < Date.parse(cut.end_utc)) ?? null;

export function rankColor(rank: number, ranks: readonly number[]) {
  const index = ranks.indexOf(rank);
  const lightness = ranks.length === 1 ? 72 : 85 - 30 * index / (ranks.length - 1);
  return `hsl(276 78% ${lightness}%)`;
}

const DOC = "https://www.camara.cl/verDoc.aspx?prmID=313035&prmTipo=DOCUMENTO_COMISION";

const boletines = [
  ["A12-11/2024", "2024-01-30T15:42Z", "Aviso por calor", "Valparaíso y otras regiones de la zona central", 19],
  ["AA7-1/2024", "2024-01-31T14:28Z", "Alerta por calor extremo", "Valparaíso y otras regiones de la zona central", 19],
  ["A12-15/2024", "2024-02-01T17:46Z", "Aviso por calor", "Cordillera de la Costa, precordillera y valles precordilleranos de Valparaíso", 20],
  ["AA7-2/2024", "2024-02-01T18:12Z", "Alerta por calor extremo", "Precordillera y valles precordilleranos de Valparaíso", 20],
  ["A12-17/2024", "2024-02-02T15:27Z", "Aviso por calor", "Cordillera de la Costa, precordillera y valles precordilleranos de Valparaíso", 22],
  ["AA7-3/2024", "2024-02-02T15:27Z", "Alerta por calor extremo", "Precordillera y valles precordilleranos de Valparaíso", 22],
] as const;

const avisos: NarrEvent[] = boletines.map(([codigo, t, tipo, sector, pagina], i) => ({
  id: `op19-aviso-${i}`, categoria: "aviso-meteorologico", etapa: i < 4 ? "previo" : "respuesta",
  t, titulo: `${tipo} · ${codigo}`, texto: "Actualización oficial DMC. La hora corresponde a la emisión del boletín. El pronóstico cubre zonas geográficas y tiene vigencia propia.",
  sector, ancla: null, evidencia: "reportado", importante: true, clase: "documentado",
  fuente: { id: "dmc-boletin", nombre: "DMC / DGAC · anexo remitido a la Cámara de Diputadas y Diputados",
            archivo: `${DOC}#page=${pagina}`, sha256: "" },
}));

export function op19Narrative(narr: NarrData, stops: readonly Parada[]) {
  const eventos = [...narr.eventos, ...avisos];
  const tiempo = (id: string) => parseT(eventos.find((event) => event.id === id)!.t!);
  const pausaAvisos: Parada = {
    id: "avisos", t: parseT(avisos[3]!.t!), titulo: "Avisos y alertas meteorológicas de la DMC",
    porque: "Los boletines tienen hora de emisión y cobertura regional. Son productos oficiales de pronóstico.",
    eventos: avisos.slice(0, 4).map((aviso) => aviso.id), vista: "general", punto: null, segundos: 12,
  };
  const paradas = [pausaAvisos, ...stops.map((stop) => ({
    ...stop,
    eventos: [...stop.eventos, ...(stop.id === "respuesta" ? avisos.slice(4).map((aviso) => aviso.id) : [])]
      .sort((a, b) => tiempo(a) - tiempo(b)),
  }))].sort((a, b) => a.t - b.t);
  return { narr: { ...narr, eventos }, paradas };
}
