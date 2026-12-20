"use client";

import { riskCells } from "@shared/data";
import {
  ALTO,
  ANCHO,
  CAJA_RISK,
  CAJA_SPREAD,
  focal,
  mapaVisible,
  proyectar,
  transformacion,
  vistaDe,
} from "../motor/vista.ts";
import type { Capa, Variante, Zoom } from "../motor/tipos.ts";

const CELDAS = riskCells.valor.cells;

/** Retícula de 0,1° (lon/lat) como textura cartográfica honesta: no hay mapa base aprobado offline. */
const RETICULA = (() => {
  const lineas: Array<[number, number, number, number]> = [];
  for (let lon = -72.4; lon <= -70.0001; lon += 0.1) {
    const [x0, y0] = proyectar(lon, -34.2);
    const [x1, y1] = proyectar(lon, -31.8);
    lineas.push([x0, y0, x1, y1]);
  }
  for (let lat = -34.2; lat <= -31.8001; lat += 0.1) {
    const [x0, y0] = proyectar(-72.4, lat);
    const [x1, y1] = proyectar(-70.0, lat);
    lineas.push([x0, y0, x1, y1]);
  }
  return lineas;
})();

function caja(b: [number, number, number, number]) {
  const [x0, y0] = proyectar(b[0], b[3]);
  const [x1, y1] = proyectar(b[2], b[1]);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export interface EscenarioProps {
  zoom: Zoom;
  capa: Capa;
  foco?: string;
  variante: Variante;
  retrato: boolean;
  animar: boolean;
  /** Ficha ancha (58 %): el foco del mapa se corre a la izquierda. */
  ancha?: boolean;
}

/**
 * Escenario cartográfico persistente: un único SVG cuya vista se anima (600–900 ms, ease-out)
 * solo cuando cambia el nivel de zoom. Risk y Spread nunca comparten capa ni leyenda (DEF-02 §4).
 */
export function Escenario({ zoom, capa, foco, variante, retrato, animar, ancha = false }: EscenarioProps) {
  const celdaFoco = foco ? CELDAS.find((c) => c.cell_id === foco) : undefined;
  const v = vistaDe(zoom, capa, celdaFoco ? celdaFoco.centroid : null);
  const t = transformacion(v, focal(variante, retrato, ancha));
  const visible = mapaVisible(zoom);
  const atenuado = visible && (variante === "tabla" || variante === "plano");
  const r = 5 / t.escala;
  const risk = caja(CAJA_RISK);
  const spread = caja(CAJA_SPREAD);

  let etiquetaFoco: { x: number; y: number } | null = null;
  if (celdaFoco) {
    const [cx, cy] = proyectar(celdaFoco.centroid[0], celdaFoco.bbox[3]);
    etiquetaFoco = { x: cx * t.escala + t.tx, y: cy * t.escala + t.ty - 14 };
  }

  return (
    <svg
      className={`escenario${animar ? " escenario--animado" : ""}`}
      viewBox={`0 0 ${ANCHO} ${ALTO}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      data-testid="escenario"
      data-zoom={zoom}
      data-capa={capa}
      style={{ opacity: visible ? (atenuado ? 0.35 : 1) : 0 }}
    >
      <g className="escenario__mundo" style={{ transform: `translate(${t.tx}px, ${t.ty}px) scale(${t.escala})` }}>
        <g className="escenario__reticula">
          {RETICULA.map(([x0, y0, x1, y1], i) => (
            <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
        {capa === "contorno" ? <rect className="escenario__contorno" {...risk} vectorEffect="non-scaling-stroke" /> : null}
        {capa === "risk" ? (
          <g className="escenario__risk" data-testid="capa-risk">
            {CELDAS.map((c) => {
              const b = caja(c.bbox as [number, number, number, number]);
              const [mx, my] = proyectar(c.centroid[0], c.centroid[1]);
              const sel = c.cell_id === foco;
              return (
                <g key={c.cell_id} className={sel ? "is-foco" : undefined}>
                  <rect {...b} vectorEffect="non-scaling-stroke" data-cell={c.cell_id} />
                  <circle cx={mx} cy={my} r={sel ? r * 1.6 : r} data-marker={c.cell_id} />
                </g>
              );
            })}
          </g>
        ) : null}
        {capa === "spread" ? (
          <g className="escenario__spread" data-testid="capa-spread">
            <rect className="escenario__spread-malla" {...spread} vectorEffect="non-scaling-stroke" />
            <rect className="escenario__spread-ref" {...risk} vectorEffect="non-scaling-stroke" />
          </g>
        ) : null}
      </g>
      {etiquetaFoco && visible ? (
        <text className="escenario__etiqueta" x={etiquetaFoco.x} y={etiquetaFoco.y} textAnchor="middle">
          {foco}
        </text>
      ) : null}
    </svg>
  );
}
