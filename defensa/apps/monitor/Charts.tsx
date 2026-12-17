"use client";

import { HOUR, parseT } from "./model.ts";
import type { MonitorData } from "./model.ts";

interface SeriesChartProps {
  data: MonitorData;
  title: string;
  unit: string;
  /** Serie observada (DMC). */
  obs: (number | null)[];
  /** Serie de reanálisis (ERA5) opcional, a trazos. */
  compare?: (number | null)[];
  refLabel?: string;
  step: number;
  /** Líneas de referencia (p. ej. umbral 30-30-30). */
  threshold?: { value: number; label: string };
  domain: [number, number];
}

const W = 300;
const H = 78;
const PL = 26;
const PR = 6;
const PT = 6;
const PB = 14;

/** Gráfico de serie temporal en SVG: DMC observado (trazo continuo) y ERA5 reprocesado (trazos). */
export function SeriesChart({ data, title, unit, obs, compare, refLabel, step, threshold, domain }: SeriesChartProps) {
  const n = obs.length;
  const x = (i: number) => PL + ((W - PL - PR) * i) / (n - 1);
  const y = (v: number) => PT + (H - PT - PB) * (1 - (v - domain[0]) / (domain[1] - domain[0]));
  const path = (s: (number | null)[]) => {
    let d = "";
    let open = false;
    s.forEach((v, i) => {
      if (v === null || v === undefined) {
        open = false;
        return;
      }
      d += `${open ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      open = true;
    });
    return d;
  };
  const t0 = data.eventos.find((e) => e.id === "t0-banda");
  const start = parseT(data.meta.ventana.inicio);
  const bandX0 = t0 ? x((parseT(t0.desde) - start) / HOUR) : 0;
  const bandX1 = t0 ? x((parseT(t0.hasta) - start) / HOUR) : 0;
  const days = Array.from({ length: 7 }, (_, d) => d * 24);
  const cur = obs[step];
  return (
    <figure className="mon-chart">
      <figcaption>
        <strong>{title}</strong>
        <span className="mon-chart__val">{cur === null || cur === undefined ? "sin dato" : `${cur.toFixed(cur % 1 === 0 ? 0 : 1)} ${unit}`}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: serie horaria DMC observada${compare ? " y ERA5 reprocesado" : ""}`}>
        {t0 && <rect x={bandX0} y={PT} width={Math.max(2, bandX1 - bandX0)} height={H - PT - PB} fill="#E8702A" opacity="0.4" />}
        {days.map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={PT} y2={H - PB} stroke="#2C3036" strokeWidth="1" />
            <text x={x(d) + 2} y={H - 3} fontSize="8" fill="#8C929A">
              {new Date(start + d * HOUR).getUTCDate()} {new Date(start + d * HOUR).getUTCMonth() === 0 ? "ene" : "feb"}
            </text>
          </g>
        ))}
        {[domain[0], (domain[0] + domain[1]) / 2, domain[1]].map((v) => (
          <text key={v} x={PL - 3} y={y(v) + 3} fontSize="8" textAnchor="end" fill="#8C929A">
            {Math.round(v)}
          </text>
        ))}
        {threshold && (
          <g>
            <line x1={PL} x2={W - PR} y1={y(threshold.value)} y2={y(threshold.value)} stroke="#F2B134" strokeWidth="1" strokeDasharray="2 3" />
            <text x={W - PR} y={y(threshold.value) - 2} fontSize="8" textAnchor="end" fill="#F2B134">
              {threshold.label}
            </text>
          </g>
        )}
        {compare && <path d={path(compare)} fill="none" stroke="#9AA0A8" strokeWidth="1.2" strokeDasharray="3 2" />}
        <path d={path(obs)} fill="none" stroke="#F2F3F4" strokeWidth="1.8" />
        <line x1={x(step)} x2={x(step)} y1={PT} y2={H - PB} stroke="#FFFFFF" strokeWidth="1.2" />
      </svg>
      {compare && (
        <div className="mon-chart__leg">
          <span><i className="lg lg--solid" /> DMC observado</span>
          <span><i className="lg lg--dash" /> {refLabel}</span>
        </div>
      )}
    </figure>
  );
}
