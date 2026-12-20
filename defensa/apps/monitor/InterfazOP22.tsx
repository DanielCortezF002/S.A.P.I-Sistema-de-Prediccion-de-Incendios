"use client";

import type { ReactNode } from "react";
import type { Ficha } from "./fichas.ts";
import { compass, fmtChile } from "./model.ts";
import type { Viento } from "./territorio.ts";
import type { CutH6 } from "./op19.ts";
import type { Estado } from "./semaforo.ts";
import { Luz } from "./SemaforoCelda.tsx";

export function BrújulaOP22({ v, tMs, defensa = false, estado = "gris" }: { v: Viento; tMs: number; defensa?: boolean; estado?: Estado }) {
  const hacia = v.haciaDeg;
  const viene = v.desdeDeg;
  return (
    <aside className={`op22-brujula${defensa ? " op23-brujula" : ""}`} data-testid="brujula-op22" data-direction={hacia ?? ""} data-estado={estado} aria-label="Brújula de viento" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <svg viewBox="0 0 100 100" role="img" aria-label={hacia === null ? "Dirección del viento sin datos" : `Viento desde ${compass(viene!)} hacia ${compass(hacia)}`}>
        <circle cx="50" cy="50" r="42" className="op22-brujula__anillo" />
        {[0, 90, 180, 270].map((angle) => <line key={angle} x1="50" y1="7" x2="50" y2="13" transform={`rotate(${angle} 50 50)`} className="op22-brujula__marca" />)}
        <text x="50" y="18" textAnchor="middle">N</text><text x="82" y="53" textAnchor="middle">E</text><text x="50" y="88" textAnchor="middle">S</text><text x="18" y="53" textAnchor="middle">O</text>
        {hacia === null ? <text x="50" y="55" textAnchor="middle" className="op22-brujula__sd">s/d</text> : (
          <g transform={defensa ? undefined : `rotate(${hacia} 50 50)`} style={defensa ? { transform: `rotate(${hacia}deg)` } : undefined} className="op22-brujula__aguja">
            <path d={defensa ? "M50 29 L56 52 L50 48 L44 52 Z" : "M50 21 L57 53 L50 47 L43 53 Z"} />
            <circle cx="50" cy="50" r="4" />
          </g>
        )}
      </svg>
      <div className="op22-brujula__lectura" data-testid="brujula-lectura">
        <b>{v.kmh === null ? "Viento s/d" : `${v.kmh.toFixed(1)} km/h`}</b>
        <span>{viene === null ? "Viene desde: s/d" : `Viene desde ${compass(viene)}`}</span>
        <span>{hacia === null ? "Se desplaza hacia: s/d" : `Se desplaza hacia ${compass(hacia)}`}</span>
        <small>{v.rafagaKmh === null ? "Ráfaga: no medida" : `Ráfaga: ${v.rafagaKmh.toFixed(1)} km/h`}</small>
        <small>{v.fuente} · {v.sampleMs === null ? "referencia s/d" : fmtChile(v.sampleMs)}</small>
      </div>
      <details className="op22-brujula__detalle" data-testid="brujula-detalle">
        <summary>Fuente y cobertura</summary>
        <p><b>Referencia:</b> {v.referencia}</p>
        <p><b>Muestra:</b> {v.sampleMs === null ? `sin muestra; reloj ${fmtChile(tMs)}` : fmtChile(v.sampleMs)}</p>
        <p><b>Alcance:</b> {v.cobertura}{v.insuficiente ? ` · ${v.insuficiente}` : ""}</p>
        <p>La flecha roja muestra dirección del aire; no representa nivel de riesgo ni trayectoria del fuego.</p>
      </details>
    </aside>
  );
}

export function AcontecimientoCeroOP22({ instant, tempC, rh, windKmh, estado, cut }: {
  instant: number; tempC: number | null; rh: number | null; windKmh: number | null; estado: Estado; cut: CutH6 | null;
}) {
  const firstRank = cut?.rows.filter((row) => row.display_rank === 1) ?? [];
  const top = firstRank[0];
  return (
    <section className="op22-a0" data-testid="acontecimiento-cero">
      <p className="op22-a0__kicker">Introducción contextual · no es un hecho histórico</p>
      <h2>Condiciones iniciales</h2>
      <p><b>Territorio e información:</b> Región de Valparaíso; el origen reportado queda fuera de las 50 celdas. En este corte hay meteorología, aún no detecciones posteriores.</p>
      <p className="op22-a0__meteo" data-estado={estado}><b>{fmtChile(instant)} · DMC:</b> {tempC === null ? "T s/d" : `${tempC.toFixed(1)} °C`} · HR {rh === null ? "s/d" : `${rh} %`} · viento {windKmh === null ? "s/d" : `${windKmh.toFixed(1)} km/h`} · <Luz estado={estado} /></p>
      <p><b>Matriz:</b> 50 celdas académicas para ordenar el territorio; no equivale a detecciones.</p>
      <p><b>H6:</b> ranking exploratorio a seis horas, score relativo, no probabilidad. {cut ? `R1: ${firstRank.length} ${firstRank.length === 1 ? "celda" : "celdas empatadas"}${top ? ` (p. ej., ${top.cell_id})` : ""}.` : "Sin corte para este instante."}</p>
      <p className="op22-a0__limit">Dentro de muestra y reprocesado. Disponibilidad operacional no acreditada; no es riesgo cero ni predicción independiente.</p>
    </section>
  );
}

const principal = (ficha: Ficha, label: string): ReactNode => ficha.principal?.find((row) => row.rotulo.toLocaleLowerCase("es-CL") === label.toLocaleLowerCase("es-CL"))?.valor ?? "Sin dato acreditado.";

export function ResumenAcontecimientoOP22({ ficha }: { ficha: Ficha }) {
  return (
    <section className="op22-evento-contenido" data-testid="resumen-evento-op22">
      <p className="op22-evento__que"><b>¿Qué?</b> {ficha.texto[0] ?? ficha.titulo}</p>
      <dl className="op22-evento__datos">
        <div><dt>¿Dónde?</dt><dd>{principal(ficha, "Dónde")}</dd></div>
        <div><dt>¿Cuándo?</dt><dd>{principal(ficha, "Cuándo")}</dd></div>
        <div><dt>¿Por qué importa?</dt><dd>{ficha.texto[1] ?? "Aporta contexto a la revisión histórica."}</dd></div>
        <div><dt>Fuente</dt><dd>{principal(ficha, "Fuente")}</dd></div>
      </dl>
      <details className="op22-evento__tecnico" data-testid="evento-tecnico-op22">
        <summary>Detalles técnicos y verificación</summary>
        <dl>{ficha.filas.map((row) => <div key={row.rotulo}><dt>{row.rotulo}</dt><dd>{row.valor}</dd></div>)}</dl>
      </details>
    </section>
  );
}
