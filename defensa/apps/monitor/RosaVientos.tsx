"use client";

import { useState } from "react";

import { fmtChile } from "./model.ts";
import type { Estado } from "./semaforo.ts";
import { Luz } from "./SemaforoCelda.tsx";
import { anguloCorto, puntos } from "./territorio.ts";
import type { Viento } from "./territorio.ts";

const RUMBOS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];

export function RosaCompacta({ v, onExpand }: { v: Viento; onExpand: () => void }) {
  const degree = v.haciaDeg ?? 0;
  const direction = v.insuficiente ? "s/d" : `${puntos(v.desdeDeg!)} ${Math.round(v.desdeDeg!)}°`;
  return <div className="op21-brujula" data-testid="rosa-compacta">
    <svg viewBox="0 0 48 48" role="img" aria-label={v.insuficiente ? "Dirección del viento sin datos" : `Viento desde ${direction}`}>
      <circle cx="24" cy="24" r="21" /><text x="24" y="8">N</text>
      {!v.insuficiente && <path d="M24 10 L29 29 L24 25 L19 29 Z" transform={`rotate(${degree} 24 24)`} />}
      {v.insuficiente && <text x="24" y="27" className="op21-brujula__sd">s/d</text>}
    </svg>
    <span><b>{v.insuficiente ? "Viento s/d" : `${v.kmh!.toFixed(1)} km/h`}</b><small>{v.insuficiente ? v.referencia : `desde ${direction} · ${v.referencia}`}</small><small>{v.fuente}</small></span>
    <button type="button" className="mon-btn" onClick={onExpand} data-testid="rosa-detalles">Ampliar detalles</button>
  </div>;
}

/**
 * Rosa de los vientos, siempre visible. La aguja apunta hacia donde se desplaza el aire; la marca hueca señala de
 * dónde viene (dirección meteorológica). El viento no es la dirección de propagación del fuego.
 */
export function RosaVientos({ v, tMs, grande, onGrande, campo, estado, observado }: { v: Viento; tMs: number; grande: boolean; onGrande: () => void; campo: string; estado: Estado; observado: boolean }) {
  const p = (deg: number, r: number): [number, number] => [60 + r * Math.sin((deg * Math.PI) / 180), 60 - r * Math.cos((deg * Math.PI) / 180)];
  const [angulo, setAngulo] = useState(v.haciaDeg ?? 0);
  // Ajuste de estado durante el render: solo cuando cambia la dirección; siempre por el recorrido corto.
  if (v.haciaDeg !== null && ((angulo % 360) + 360) % 360 !== ((v.haciaDeg % 360) + 360) % 360) setAngulo(anguloCorto(angulo, v.haciaDeg));
  const resumen = v.insuficiente
    ? `Datos insuficientes: ${v.insuficiente}`
    : `Viento desde ${puntos(v.desdeDeg!)} (${Math.round(v.desdeDeg!)}°), se desplaza hacia ${puntos(v.haciaDeg!)}, ${v.kmh!.toFixed(1)} km/h`;
  return (
    <section className={`mon-rosa${grande ? " mon-rosa--grande" : ""}`} data-testid="rosa" data-desde={v.desdeDeg ?? ""} data-hacia={v.haciaDeg ?? ""} aria-label="Rosa de los vientos" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <header>
        <b>VIENTO</b>
        <button type="button" onClick={onGrande} aria-pressed={grande} data-testid="rosa-ampliar">{grande ? "Reducir" : "Ampliar"}</button>
      </header>
      <div className="mon-rosa__cuerpo">
        <svg viewBox="0 0 120 120" role="img" aria-label={resumen}>
          <circle cx="60" cy="60" r="40" className="mon-rosa__c" />
          <circle cx="60" cy="60" r="24" className="mon-rosa__c" />
          {Array.from({ length: 36 }, (_, i) => {
            const [x1, y1] = p(i * 10, 40);
            const [x2, y2] = p(i * 10, i % 3 ? 37 : 34);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="mon-rosa__c" />;
          })}
          {RUMBOS.map((r, i) => {
            const [x, y] = p(i * 45, 47);
            return <text key={r} x={x} y={y} className={i % 2 ? "mon-rosa__i" : "mon-rosa__n"}>{r}</text>;
          })}
          {[0, 90, 180, 270].map((g) => {
            const [x, y] = p(g, 56);
            return <text key={g} x={x} y={y} className="mon-rosa__g">{g}°</text>;
          })}
          {!v.insuficiente && (
            <g className="mon-rosa__f" style={{ transform: `rotate(${angulo}deg)` }} data-angulo={angulo}>
              <line x1="60" y1="90" x2="60" y2="32" />
              <path d="M60 23 L67 39 L53 39 Z" />
              <circle cx="60" cy="90" r="4" />
            </g>
          )}
          {v.insuficiente && <text x="60" y="62" className="mon-rosa__sd">s/d</text>}
        </svg>
        <div>
          {v.insuficiente ? (
            <p className="mon-rosa__aviso" data-testid="rosa-sin-datos">Datos insuficientes: {v.insuficiente}.</p>
          ) : (
            <dl>
              <div><dt>Viene del</dt><dd data-testid="rosa-viene">{puntos(v.desdeDeg!)} {Math.round(v.desdeDeg!)}°</dd></div>
              <div><dt>Va hacia el</dt><dd data-testid="rosa-va">{puntos(v.haciaDeg!)} {Math.round(v.haciaDeg!)}°</dd></div>
              <div><dt>Velocidad</dt><dd data-testid="rosa-kmh">{v.kmh!.toFixed(1)} km/h</dd></div>
              <div><dt>Ráfaga</dt><dd data-testid="rosa-rafaga">{v.rafagaKmh === null ? "no medida" : `${v.rafagaKmh.toFixed(0)} km/h`}</dd></div>
            </dl>
          )}
        </div>
      </div>
      <p><b className={`mon-badge mon-badge--${observado ? "obs" : "rep"}`} data-testid="rosa-clase">{observado ? "DMC OBSERVADO" : "ERA5 ESTIMADO"}</b> <b>{v.referencia}</b></p>
      <p data-testid="rosa-3030">30-30-30 de esta referencia (T, HR y viento): <Luz estado={estado} /></p>
      <p>{v.fuente}</p>
      <p>Cobertura: {v.cobertura}</p>
      <p>{fmtChile(v.sampleMs ?? tMs)}</p>
      <p className="mon-rosa__nota" data-testid="rosa-campo">{campo} Viento, no dirección de propagación del fuego.</p>
    </section>
  );
}
