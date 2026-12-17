"use client";

import type { RiskCell } from "@shared/geo/geo-core";
import type { RankedCell } from "./ranking";

/**
 * CellMatrix (DEF-02 §6): matriz 10 columnas × 5 filas con la misma
 * topología que el mapa (fila 0 al sur, abajo; columna 0 al oeste).
 * Con ranking: rango mostrado y grupo de empate en texto (no solo color).
 */
export function CellMatrix({
  cells,
  selected,
  onSelect,
  ranked,
}: {
  cells: readonly RiskCell[];
  selected: string | null;
  onSelect: (id: string) => void;
  ranked: ReadonlyMap<string, RankedCell> | null;
}) {
  const rows = [...new Set(cells.map((c) => c.row))].sort((a, b) => b - a);
  const cols = Math.max(...cells.map((c) => c.col)) + 1;
  return (
    <div className="cell-matrix" role="grid" aria-label="Matriz 10 × 5 de celdas (norte arriba)" data-testid="cell-matrix" style={{ "--cols": cols } as React.CSSProperties}>
      {rows.map((row) => (
        <div role="row" className="cell-matrix__row" key={row}>
          {cells
            .filter((c) => c.row === row)
            .sort((a, b) => a.col - b.col)
            .map((c) => {
              const r = ranked?.get(c.cell_id);
              const tied = r && r.tieSize > 1;
              const isSel = c.cell_id === selected;
              return (
                <button
                  key={c.cell_id}
                  type="button"
                  role="gridcell"
                  className={`cell-matrix__cell${isSel ? " is-selected" : ""}${tied ? " is-tied" : ""}`}
                  data-matrix-cell={c.cell_id}
                  {...(r ? { "data-tie-group": r.tieGroup } : {})}
                  aria-selected={isSel}
                  aria-label={`${c.cell_id}${r ? `, rango ${r.display_rank}${tied ? `, grupo de empate ${r.tieGroup} (${r.tieSize} celdas)` : ""}` : ""}`}
                  onClick={() => onSelect(c.cell_id)}
                >
                  <span className="cell-matrix__id">{c.cell_id.slice(3)}</span>
                  {r ? (
                    <span className="cell-matrix__rank">
                      #{r.display_rank}
                      {tied ? <span className="cell-matrix__tie"> G{r.tieGroup}</span> : null}
                    </span>
                  ) : null}
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}
