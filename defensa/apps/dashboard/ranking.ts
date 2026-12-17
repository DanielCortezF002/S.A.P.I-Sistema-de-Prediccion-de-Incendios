/**
 * Lógica pura del ranking retrospectivo (sin DOM).
 */
import type { RankingRow, XgboostMetricsContract } from "./contracts";

export interface RankedCell extends RankingRow {
  /** Grupo de empate (1 = mejor rango); celdas con score idéntico comparten grupo. */
  tieGroup: number;
  /** Tamaño del grupo calculado aquí (debe coincidir con tie_group_size del servicio). */
  tieSize: number;
}

/**
 * Ordena por `rank` del servicio (el rango NO se recalcula) y numera los
 * grupos de empate por igualdad exacta de score.
 */
export function withTieGroups(rows: readonly RankingRow[]): RankedCell[] {
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  const out: RankedCell[] = [];
  let group = 0;
  let prev: number | null = null;
  for (const r of sorted) {
    if (prev === null || r.score !== prev) group++;
    prev = r.score;
    out.push({ ...r, tieGroup: group, tieSize: 0 });
  }
  const sizes = new Map<number, number>();
  for (const r of out) sizes.set(r.tieGroup, (sizes.get(r.tieGroup) ?? 0) + 1);
  for (const r of out) r.tieSize = sizes.get(r.tieGroup) ?? 1;
  return out;
}

/** Score relativo con 4 decimales y coma decimal. */
export function formatScore(x: number): string {
  return x.toFixed(4).replace(".", ",");
}

export type RankingFilter = "todas" | "empatadas" | "sin_empate";

/**
 * Filtro de búsqueda de la tabla de ranking: por identificador de celda y
 * por estado de empate. No reordena ni recalcula rangos: devuelve las filas
 * visibles en el orden del servicio.
 */
export function filterRankedRows(
  rows: readonly RankedCell[],
  query: string,
  filter: RankingFilter = "todas",
): RankedCell[] {
  const q = query.trim().toUpperCase();
  return rows.filter((r) => {
    if (q && !r.cell_id.toUpperCase().includes(q)) return false;
    if (filter === "empatadas" && r.tieSize <= 1) return false;
    if (filter === "sin_empate" && r.tieSize > 1) return false;
    return true;
  });
}

/** Banda de rango 1..5 (quintiles por rango mostrado) para el color del mapa. */
export function rankBand(displayRank: number, total = 50): number {
  return Math.min(5, Math.max(1, Math.ceil((displayRank / total) * 5)));
}

/** Número con coma decimal y `d` decimales. */
export function fmt(x: number, d: number): string {
  return x.toFixed(d).replace(".", ",");
}

/**
 * Descarta cualquier clave `_valores_*` (p. ej. `_valores_historicos_fabricados_no_usar`
 * de reports/metrics.json) aunque llegue en el snapshot: esos valores nunca se muestran.
 */
export function sanitizeXgboost(v: XgboostMetricsContract): XgboostMetricsContract {
  return { xgboost: v.xgboost, baseline: v.baseline, _nota: v._nota };
}
