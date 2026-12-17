"use client";

import { useState } from "react";
import type { Ficha } from "./fichas.ts";
import { Luz } from "./SemaforoCelda.tsx";

/** Tarjeta centrada: legible, ampliable, desplazable y con cierre visible. No bloquea el mapa. */
export interface Miembro {
  id: string;
  numero: string;
  hora: string;
  titulo: string;
  actual: boolean;
}

export interface Navegacion {
  texto: string;
  hayAnterior: boolean;
  haySiguiente: boolean;
}

export function FichaCentral({ ficha, onClose, accion, nav, onMover, miembros, onIr }: { ficha: Ficha; onClose: () => void; accion?: { texto: string; onClick: () => void }; nav?: Navegacion; onMover?: (dir: 1 | -1) => void; miembros?: Miembro[]; onIr?: (id: string) => void }) {
  const [grande, setGrande] = useState(false);
  return (
    <article className={`mon-ficha${grande ? " mon-ficha--grande" : ""}`} role="dialog" aria-labelledby="mon-ficha-t" data-testid="ficha" data-clave={ficha.clave} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <header>
        <div>
          <p>{ficha.sobretitulo}</p>
          <h2 id="mon-ficha-t">{ficha.titulo}</h2>
        </div>
        <span>
          <button type="button" className="mon-btn" onClick={() => setGrande((g) => !g)} aria-pressed={grande} data-testid="ficha-ampliar">{grande ? "Reducir" : "Ampliar"}</button>
          <button type="button" className="mon-btn" onClick={onClose} data-testid="ficha-cerrar">✕ Cerrar</button>
        </span>
      </header>
      {nav && (
        <div className="mon-ficha__nav" role="group" aria-label="Navegar dentro del grupo" data-testid="ficha-nav">
          <button type="button" className="mon-btn" disabled={!nav.hayAnterior} onClick={() => onMover?.(-1)} data-testid="ficha-ant">◂ Anterior</button>
          <span>{nav.texto}</span>
          <button type="button" className="mon-btn" disabled={!nav.haySiguiente} onClick={() => onMover?.(1)} data-testid="ficha-sig">Siguiente ▸</button>
        </div>
      )}
      <div className="mon-ficha__c" tabIndex={0}>
        {miembros && (
          <details className="mon-ficha__grupo" data-testid="ficha-grupo">
            <summary>Ver los {miembros.length} acontecimientos de este marcador</summary>
            <ol>
              {miembros.map((m) => (
                <li key={m.id}>
                  <button type="button" aria-current={m.actual} onClick={() => onIr?.(m.id)} data-testid={`miembro-${m.id}`}>
                    <b>{m.numero}</b> <time>{m.hora}</time> <span>{m.titulo}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p>Las horas son las de la fuente, al minuto. Los que comparten hora no tienen un orden conocido entre sí.</p>
          </details>
        )}
        {ficha.estado && (
          <p className="mon-ficha__estado" data-testid="ficha-estado">
            Estación DMC en ese instante: <Luz estado={ficha.estado} /> <small>tres criterios meteorológicos; no es riesgo ni predicción</small>
          </p>
        )}
        {ficha.texto.map((t) => (<p key={t}>{t}</p>))}
        {ficha.principal ? (
          <>
            <dl data-testid="ficha-principal">
              {ficha.principal.map((f) => (<div key={f.rotulo}><dt>{f.rotulo}</dt><dd>{f.valor}</dd></div>))}
            </dl>
            <details className="mon-ficha__tecnica" data-testid="ficha-tecnica">
              <summary>Ver información técnica</summary>
              <dl>
                {ficha.filas.map((f) => (<div key={f.rotulo}><dt>{f.rotulo}</dt><dd>{f.valor}</dd></div>))}
              </dl>
            </details>
          </>
        ) : (
          <dl>
            {ficha.filas.map((f) => (<div key={f.rotulo}><dt>{f.rotulo}</dt><dd>{f.valor}</dd></div>))}
          </dl>
        )}
        {accion && <button type="button" className="mon-btn" onClick={accion.onClick} data-testid="ficha-accion">{accion.texto}</button>}
      </div>
    </article>
  );
}
