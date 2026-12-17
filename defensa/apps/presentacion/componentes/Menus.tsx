"use client";

import { useEffect, useRef } from "react";
import { CLASE_LABEL } from "@shared/ui/DataTag";
import { deck } from "../contenido/deck.ts";
import type { DemoAbierta } from "../motor/estado.ts";
import { indicePlano } from "../motor/motor.ts";
import { AYUDA_TECLAS } from "../motor/teclado.ts";
import { ZOOM_ETIQUETA, type Posicion } from "../motor/tipos.ts";
import { FormaClase, PlanoLamina } from "./piezas.tsx";

const LISTA = indicePlano(deck);

export function Indice({ sel, actual, onIr, onCerrar }: { sel: number; actual: Posicion; onIr: (p: Posicion) => void; onCerrar: () => void }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  return (
    <div className="menu" role="dialog" aria-modal="true" aria-label="Índice de diapositivas" data-testid="indice">
      <div className="menu__cabeza">
        <h2>Índice</h2>
        <p className="mono">Flechas + Enter · Esc o G cierra</p>
        <button type="button" className="boton" onClick={onCerrar}>
          Cerrar
        </button>
      </div>
      <ol className="indice" ref={ref}>
        {LISTA.map((e, i) => (
          <li key={`${e.pos.s}-${e.pos.d}`}>
            <button
              type="button"
              data-i={i}
              className={`indice__item${i === sel ? " is-sel" : ""}${e.pos.s === actual.s && e.pos.d === actual.d ? " is-actual" : ""}${e.anexo ? " is-anexo" : ""}`}
              aria-current={e.pos.s === actual.s && e.pos.d === actual.d ? "true" : undefined}
              onClick={() => onIr(e.pos)}
            >
              <span className="mono">
                {e.anexo ? "A" : e.clave.padStart(2, "0")} · {ZOOM_ETIQUETA[e.zoom]}
              </span>
              <strong>{e.titulo}</strong>
              <span>{e.seccion}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function MenuDemos({ sel, onAbrir, onCerrar }: { sel: number; onAbrir: (i: number) => void; onCerrar: () => void }) {
  return (
    <div className="menu menu--angosto" role="dialog" aria-modal="true" aria-label="Demostraciones y evidencias" data-testid="menu-demos">
      <div className="menu__cabeza">
        <h2>Demostraciones y evidencias</h2>
        <p className="mono">1–6 o flechas + Enter · Esc o D cierra · el retorno es exacto</p>
        <button type="button" className="boton" onClick={onCerrar}>
          Cerrar
        </button>
      </div>
      <ol className="demos">
        {deck.demos.map((d, i) => (
          <li key={d.id}>
            <button type="button" className={`demos__item${i === sel ? " is-sel" : ""}`} onClick={() => onAbrir(i)} data-demo={d.id}>
              <span className="mono">{i + 1}</span>
              <strong>{d.titulo}</strong>
              <span className={`etiqueta etiqueta--${d.clase}`}>
                <FormaClase clase={d.clase} />
                {CLASE_LABEL[d.clase]}
                {d.rotulo ? ` · ${d.rotulo}` : ""}
              </span>
              <span className="mono">{d.estado === "disponible" ? d.ruta : "ruta pendiente · respaldo"}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Ayuda({ onCerrar }: { onCerrar: () => void }) {
  return (
    <div className="menu menu--angosto" role="dialog" aria-modal="true" aria-label="Atajos de teclado" data-testid="ayuda">
      <div className="menu__cabeza">
        <h2>Atajos</h2>
        <button type="button" className="boton" onClick={onCerrar}>
          Cerrar (Esc)
        </button>
      </div>
      <table className="ayuda">
        <tbody>
          {AYUDA_TECLAS.map(([k, v]) => (
            <tr key={k}>
              <th scope="row" className="mono">
                {k}
              </th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Marco de demostración (variante «demo» de la retícula): la ruta real de la plataforma en un
 * iframe del mismo origen, con la barra «Volver a …». La presentación sigue montada debajo, así
 * que el retorno a {sección, diapositiva, beat, zoom} es exacto y sin reanimar transiciones.
 */
export function MarcoDemo({
  demo,
  volverA,
  reinicio,
  onVolver,
}: {
  demo: DemoAbierta;
  volverA: string;
  reinicio: number;
  onVolver: () => void;
}) {
  const def = deck.demos.find((d) => d.id === demo.id);
  const frame = useRef<HTMLIFrameElement>(null);
  const volver = useRef(onVolver);
  useEffect(() => {
    volver.current = onVolver;
  }, [onVolver]);

  // Esc dentro de la demo (foco en el iframe) también vuelve. Mismo origen: se escucha su documento.
  const alCargar = () => {
    try {
      const doc = frame.current?.contentDocument;
      doc?.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          volver.current();
        }
      });
    } catch {
      /* origen distinto: solo el botón y las teclas de la vista pública */
    }
  };

  if (!def) return null;
  const sim = def.clase === "simulado";
  return (
    <div className="demo" role="dialog" aria-modal="true" aria-label={`Demostración: ${def.titulo}`} data-testid="marco-demo" data-demo={demo.id} data-gesto="libre">
      <div className="demo__barra">
        <button type="button" className="boton boton--primario" onClick={onVolver} data-testid="volver-demo">
          ← Volver a {volverA} (Esc)
        </button>
        <strong>{def.titulo}</strong>
        <span className={`etiqueta etiqueta--${def.clase}`}>
          <FormaClase clase={def.clase} />
          {CLASE_LABEL[def.clase]}
        </span>
        {def.rotulo ? <span className={`rotulo ${sim ? "rotulo--simulado" : "rotulo--experimental"}`}>{def.rotulo}</span> : null}
      </div>
      {demo.url ? (
        <iframe key={reinicio} ref={frame} className="demo__frame" src={demo.url} title={def.titulo} onLoad={alCargar} />
      ) : (
        <div className="demo__respaldo" data-testid="respaldo-demo">
          <p className="pendiente">
            <FormaClase clase="pendiente_validacion" />
            <strong>Pendiente</strong> · {def.respaldo}
          </p>
          {sim ? <p className="rotulo rotulo--simulado">SIMULADO — escenario sintético</p> : null}
          {demo.id === "arquitectura" ? (
            <div className="demo__plano">
              {(() => {
                const plano = deck.secciones.find((s) => s.clave === "6")?.diapositivas[0]?.plano;
                return plano ? <PlanoLamina plano={plano} beat={99} /> : null;
              })()}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
