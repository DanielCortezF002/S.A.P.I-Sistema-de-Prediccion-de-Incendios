"use client";

import { modelDMetadata } from "@shared/data";
import { CLASE_LABEL } from "@shared/ui/DataTag";
import { EVIDENCIA_POR_ID } from "../contenido/evidencias.ts";
import type { Clase, Plano, RotuloFijo, Tabla } from "../motor/tipos.ts";

/** Forma por clase (mismas formas que shared/ui/DataTag): nunca solo color. */
export function FormaClase({ clase }: { clase: Clase }) {
  return (
    <svg className="forma" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
      {clase === "real" ? <rect x="2" y="2" width="10" height="10" fill="currentColor" /> : null}
      {clase === "retrospectivo" ? <polygon points="7,1 13,7 7,13 1,7" fill="currentColor" /> : null}
      {clase === "simulado" ? <polygon points="7,1 13,13 1,13" fill="none" stroke="currentColor" strokeWidth="1.6" /> : null}
      {clase === "pendiente_validacion" ? (
        <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2 2" />
      ) : null}
    </svg>
  );
}

/** Rótulo de clase + IDs de evidencia (EV-xx). */
export function Etiqueta({ clase, ev, rotulo }: { clase: Clase; ev: string[]; rotulo?: string | undefined }) {
  const titulo = ev
    .map((id) => {
      const e = EVIDENCIA_POR_ID.get(id);
      return e ? `${id}: ${e.ruta} (${e.origen})${e.sha256 ? ` · sha256 ${e.sha256}` : ""}` : id;
    })
    .join("\n");
  return (
    <span className={`etiqueta etiqueta--${clase}`} data-clase={clase} title={titulo}>
      <FormaClase clase={clase} />
      <strong>{CLASE_LABEL[clase]}</strong>
      {rotulo ? <span className="etiqueta__rotulo">· {rotulo}</span> : null}
      <span className="etiqueta__ev mono">{ev.join(" · ")}</span>
    </span>
  );
}

export function Rotulos({ rotulos }: { rotulos?: RotuloFijo[] | undefined }) {
  if (!rotulos?.length) return null;
  return (
    <div className="rotulos">
      {rotulos.map((r) => (
        <p key={r.texto} className={`rotulo rotulo--${r.tipo}`} data-rotulo={r.tipo}>
          {r.texto}
        </p>
      ))}
    </div>
  );
}

export function Pendientes({ items }: { items?: string[] | undefined }) {
  if (!items?.length) return null;
  return (
    <ul className="pendientes">
      {items.map((p) => (
        <li key={p} className="pendiente" data-clase="pendiente_validacion">
          <FormaClase clase="pendiente_validacion" />
          <span>
            <strong>Pendiente de validación</strong> · {p}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TablaLamina({ tabla, beat }: { tabla: Tabla; beat: number }) {
  return (
    <figure className="tabla">
      <table>
        <thead>
          <tr>
            {tabla.columnas.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tabla.filas.map((f, i) => {
            const oculto = (tabla.beatsFilas?.[i] ?? 0) > beat;
            return (
              <tr key={i} className={oculto ? "oculto" : undefined} aria-hidden={oculto || undefined}>
                {f.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <figcaption>
        <Etiqueta clase={tabla.clase} ev={tabla.ev} rotulo={tabla.rotulo} />
      </figcaption>
    </figure>
  );
}

const COLS = 4;
const FILAS = 3;

/** Plano Z∅: cajas en una retícula 4 × 3 y flechas entre centros. */
export function PlanoLamina({ plano, beat }: { plano: Plano; beat: number }) {
  const centro = (id: string) => {
    const n = plano.nodos.find((x) => x.id === id);
    return n ? { x: ((n.col + 0.5) / COLS) * 100, y: ((n.fila + 0.5) / FILAS) * 100 } : { x: 0, y: 0 };
  };
  return (
    <figure className="plano">
      <div className="plano__lienzo">
        <svg className="plano__aristas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {plano.aristas.map((a) => {
            const p = centro(a.de);
            const q = centro(a.a);
            return (
              <line
                key={`${a.de}-${a.a}`}
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                className={(a.beat ?? 0) > beat ? "oculto" : undefined}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
        {plano.aristas
          .filter((a) => a.etiqueta)
          .map((a) => {
            const p = centro(a.de);
            const q = centro(a.a);
            return (
              <span
                key={`e-${a.de}-${a.a}`}
                className={`plano__flecha mono${Math.abs(p.y - q.y) < 1 ? " plano__flecha--h" : ""}${(a.beat ?? 0) > beat ? " oculto" : ""}`}
                style={{ left: `${(p.x + q.x) / 2}%`, top: `${(p.y + q.y) / 2}%` }}
              >
                {a.etiqueta}
              </span>
            );
          })}
        {plano.nodos.map((n) => (
          <div
            key={n.id}
            className={`plano__nodo${(n.beat ?? 0) > beat ? " oculto" : ""}`}
            style={{ left: `${(n.col / COLS) * 100}%`, top: `${(n.fila / FILAS) * 100}%`, width: `${100 / COLS}%`, height: `${100 / FILAS}%` }}
          >
            <div className="plano__caja">
              <strong>{n.etiqueta}</strong>
              {n.detalle ? <span>{n.detalle}</span> : null}
            </div>
          </div>
        ))}
      </div>
      <figcaption>
        <Etiqueta clase={plano.clase} ev={plano.ev} />
      </figcaption>
    </figure>
  );
}

/** Variables del Modelo D agrupadas desde el snapshot (no escritas a mano). */
export function gruposVariables(): Array<{ grupo: string; columnas: string[] }> {
  const cols = (modelDMetadata.valor as unknown as { feature_columns: string[] }).feature_columns;
  const g = (pred: (c: string) => boolean) => cols.filter(pred);
  return [
    { grupo: "Historial", columnas: g((c) => c === "historial_firms_count" || c === "dias_desde_ultimo_evento") },
    { grupo: "Meteo actual", columnas: g((c) => c.startsWith("meteo_actual_")) },
    { grupo: "Rezagos 6–48 h", columnas: g((c) => c.startsWith("meteo_lag_")) },
    { grupo: "Topografía", columnas: g((c) => c === "elevacion" || c === "pendiente" || c === "orientacion") },
  ];
}

export function totalVariables(): number {
  return (modelDMetadata.valor as unknown as { feature_columns: string[] }).feature_columns.length;
}
