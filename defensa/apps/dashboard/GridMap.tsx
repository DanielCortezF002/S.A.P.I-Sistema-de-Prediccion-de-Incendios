"use client";

import type { RiskCell } from "@shared/geo/geo-core";
import { bboxUnion } from "@shared/geo/geo-core";
import { makeProjection } from "./projection";

/**
 * GridMap (DEF-02 §6): mapa SVG propio de las 50 celdas SAPI Risk.
 * Sin teselas ni librerías remotas. Marcador en el centroide (nunca
 * cell_center()). Encuadre = unión de polígonos (C6).
 *
 * `bands` (opcional) colorea por banda de RANGO del ranking retrospectivo
 * (1 = mejores rangos), nunca por "probabilidad". Sin ranking no hay relleno.
 */
export interface GridMapProps {
  cells: readonly RiskCell[];
  selected: string | null;
  onSelect?: (id: string) => void;
  width?: number;
  bands?: ReadonlyMap<string, number>;
  /** Celdas resaltadas (p. ej. celdas afectadas de un caso). */
  highlight?: ReadonlySet<string>;
  label?: string;
  testId?: string;
}

export function GridMap({ cells, selected, onSelect, width = 960, bands, highlight, label, testId = "grid-map" }: GridMapProps) {
  const frame = bboxUnion(cells);
  const p = makeProjection(frame, width);
  const interactive = typeof onSelect === "function";
  return (
    <svg
      className="grid-map"
      viewBox={`0 0 ${p.width} ${p.height}`}
      role="group"
      aria-label={label ?? "Grilla SAPI Risk: 50 celdas"}
      data-testid={testId}
      data-frame={frame.join(",")}
    >
      <title>Grilla SAPI Risk (10 × 5 celdas, EPSG:4326)</title>
      {cells.map((c) => {
        const [w, s, e, n] = c.bbox;
        const [x0, y0] = p.project(w, n);
        const [x1, y1] = p.project(e, s);
        const [cx, cy] = p.project(c.centroid[0], c.centroid[1]);
        const isSel = c.cell_id === selected;
        const band = bands?.get(c.cell_id);
        const cls = ["grid-map__cell", isSel ? "is-selected" : "", band ? `band-${band}` : "", highlight?.has(c.cell_id) ? "is-highlight" : ""]
          .filter(Boolean)
          .join(" ");
        return (
          <g key={c.cell_id} className={cls}>
            <rect
              data-cell={c.cell_id}
              x={x0}
              y={y0}
              width={x1 - x0}
              height={y1 - y0}
              {...(interactive
                ? {
                    tabIndex: 0,
                    role: "button",
                    "aria-pressed": isSel,
                    "aria-label": `Celda ${c.cell_id}, fila ${c.row}, columna ${c.col}`,
                    onClick: () => onSelect(c.cell_id),
                    onKeyDown: (ev: React.KeyboardEvent) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        onSelect(c.cell_id);
                      }
                    },
                  }
                : { "aria-hidden": true })}
            />
            <circle data-marker={c.cell_id} cx={cx} cy={cy} r={isSel ? 5 : 3} aria-hidden="true" />
            <text x={cx} y={cy - 8} textAnchor="middle" aria-hidden="true">
              {c.cell_id.slice(3)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
