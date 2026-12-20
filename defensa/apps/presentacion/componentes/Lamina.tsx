"use client";

import { modelDMetadata, riskCells } from "@shared/data";
import { DataTag } from "@shared/ui/DataTag";
import { deck } from "../contenido/deck.ts";
import { numBeats } from "../motor/motor.ts";
import { barraEscala, mapaVisible, vistaDe } from "../motor/vista.ts";
import { ZOOM_ETIQUETA, type Demo, type DemoId, type Diapositiva, type Seccion, type Zoom } from "../motor/tipos.ts";
import { Etiqueta, gruposVariables, Pendientes, PlanoLamina, Rotulos, TablaLamina, totalVariables } from "./piezas.tsx";

const IMAGENES: Record<string, string> = {
  "la-cruz": "/presentacion/terreno/bomberos-la-cruz-01.jpg",
  vina: "/presentacion/terreno/bomberos-vina-del-mar-01.jpg",
  quillota: "/presentacion/terreno/bomberos-quillota-01.jpg",
};

export interface LaminaProps {
  seccion: Seccion;
  dia: Diapositiva;
  beat: number;
  zoom: Zoom;
  ordinal: { n: number; total: number };
  origenAnexo: string | null;
  onDemo: (id: DemoId, ancla?: string) => void;
  onPantallaCompleta: () => void;
  pantallaCompleta: boolean;
}

function sello(seccion: Seccion, dia: Diapositiva): { texto: string; tipo: string } | null {
  if (dia.rotulos?.some((r) => r.tipo === "prototipo")) return { texto: "Prototipo exploratorio · ranking relativo", tipo: "prototipo" };
  if (dia.rotulos?.some((r) => r.tipo === "simulado")) return { texto: "SIMULADO", tipo: "simulado" };
  if (dia.rotulos?.some((r) => r.tipo === "experimental")) return { texto: "EXPERIMENTAL · RETROSPECTIVO", tipo: "experimental" };
  if (seccion.anexo) return { texto: "Anexo · fuera del tiempo", tipo: "aviso" };
  return null;
}

function Portada() {
  const p = deck.portada;
  return (
    <div className="portada">
      <p className="portada__sub mono">{p.subtitulo}</p>
      <h1 className="portada__titulo">{p.nombreSistema}</h1>
      <p className="portada__autor">{p.autor}</p>
      <p className="portada__dato">{p.carrera}</p>
      <p className="portada__dato">{p.universidad}</p>
      <p className="portada__dato">Docentes: {p.docentes.join(" · ")}</p>
      <Etiqueta clase="real" ev={p.ev} />
    </div>
  );
}

function Afirmaciones({ dia, beat }: { dia: Diapositiva; beat: number }) {
  if (!dia.afirmaciones?.length) return null;
  return (
    <ul className="afirmaciones">
      {dia.afirmaciones.map((a, i) => {
        const oculto = (a.beat ?? 0) > beat;
        return (
          <li key={i} className={oculto ? "oculto" : undefined} aria-hidden={oculto || undefined} data-beat={a.beat ?? 0}>
            <p>{a.texto}</p>
            <Etiqueta clase={a.clase} ev={a.ev} rotulo={a.rotulo} />
          </li>
        );
      })}
    </ul>
  );
}

function Objetivos({ dia, beat }: { dia: Diapositiva; beat: number }) {
  if (!dia.objetivos?.length) return null;
  return (
    <ol className="objetivos">
      {dia.objetivos.map((o) => {
        const encendido = !!o.estado && (o.beat ?? 0) <= beat;
        return (
          <li key={o.id} className={encendido ? "is-encendido" : undefined} data-objetivo={o.id}>
            <span className="objetivos__marca mono" aria-hidden="true">
              {encendido ? "◉" : "○"}
            </span>
            <span>
              <strong className="mono">{o.id}</strong> {o.texto}
              {o.estado ? (
                <span className={`objetivos__estado${encendido ? "" : " oculto"}`} aria-hidden={!encendido || undefined}>
                  {o.estado}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Variables({ compacto }: { compacto: boolean }) {
  return (
    <div className={`variables${compacto ? " variables--compacto" : ""}`} data-testid="variables" data-total={totalVariables()}>
      {gruposVariables().map((g) => (
        <div key={g.grupo} className="variables__grupo">
          <p>
            <strong>{g.grupo}</strong> <span className="mono">· {g.columnas.length}</span>
          </p>
          {compacto ? null : <p className="mono variables__cols">{g.columnas.join(" · ")}</p>}
        </div>
      ))}
    </div>
  );
}

function TarjetaDemo({ demo, onDemo }: { demo: Demo; onDemo: (id: DemoId) => void }) {
  return (
    <div className="tarjeta-demo">
      <p>
        <strong>{demo.titulo}</strong>
      </p>
      <p className="mono">{demo.ruta ?? "Ruta pendiente"}</p>
      {demo.estado === "pendiente" ? (
        <p className="pendiente">
          <strong>Pendiente</strong> · {demo.respaldo}
        </p>
      ) : null}
      <button type="button" className="boton boton--primario" onClick={() => onDemo(demo.id)} data-testid={`abrir-demo-${demo.id}`}>
        Abrir demo (→)
      </button>
    </div>
  );
}

export function Lamina({ seccion, dia, beat, zoom, ordinal, origenAnexo, onDemo, onPantallaCompleta, pantallaCompleta }: LaminaProps) {
  const s = sello(seccion, dia);
  const capa = dia.escenario?.capa ?? "ninguna";
  const v = vistaDe(zoom, capa, dia.escenario?.foco ? [0, 0] : null);
  const escala = barraEscala(v.anchoKm);
  const enlace = dia.enlace ? deck.demos.find((d) => d.id === dia.enlace) : undefined;
  const demoAccion = dia.accion ? deck.demos.find((d) => d.id === dia.accion?.demo) : undefined;
  const esPortada = dia.id === "portada";
  const ancha = !!dia.objetivos?.length;
  // Sin mapa (Z4 dato, Z∅ sistema) la ficha ocupa todo el ancho.
  const completo = dia.variante === "tabla" || dia.variante === "plano" || !mapaVisible(zoom);
  const nb = numBeats(dia);

  const cuerpo = (
    <>
      {dia.bajada ? <p className="lamina__bajada">{dia.bajada}</p> : null}
      <Objetivos dia={dia} beat={beat} />
      {dia.imagenes?.length ? (
        <div className="imagenes">
          {dia.imagenes.map((im) => (
            <figure key={im.recurso}>
              {/* eslint-disable-next-line @next/next/no-img-element -- export estático sin optimizador */}
              <img src={IMAGENES[im.recurso]} alt={im.alt} />
              <figcaption>{im.pie}</figcaption>
            </figure>
          ))}
          <p className="imagenes__fuente">
            <Etiqueta clase="real" ev={[...new Set(dia.imagenes.flatMap((i) => i.ev))]} rotulo="declaración del autor" />
          </p>
        </div>
      ) : null}
      <Afirmaciones dia={dia} beat={beat} />
      {dia.id === "celda" ? <Variables compacto /> : null}
      {dia.id === "a1-variables" ? <Variables compacto={false} /> : null}
      {dia.id === "modelo-d" ? (
        <div className="lamina__fuente">
          <DataTag
            clase={modelDMetadata.clase}
            fuente={modelDMetadata.fuente}
            sha256={modelDMetadata.sha256}
            refId={modelDMetadata.id}
          />
        </div>
      ) : null}
      <Pendientes items={dia.pendientes} />
      <Rotulos rotulos={dia.rotulos} />
      {dia.variante === "demo" && demoAccion ? <TarjetaDemo demo={demoAccion} onDemo={onDemo} /> : null}
      {enlace && dia.variante !== "demo" ? (
        <p className="lamina__enlace">
          <button type="button" className="boton" onClick={() => onDemo(enlace.id)} data-testid={`enlace-demo-${enlace.id}`}>
            ↗ {enlace.titulo}
            {enlace.estado === "pendiente" ? " (pendiente)" : ""}
          </button>
        </p>
      ) : null}
    </>
  );

  return (
    <>
      <header className="barra">
        <p className="barra__rumbo mono">
          <span aria-hidden="true">▸ </span>
          {seccion.anexo ? "A" : seccion.clave.padStart(2, "0")} {seccion.titulo.toUpperCase()} · {ZOOM_ETIQUETA[zoom]}
          {dia.escenario?.foco && zoom === "Z3" ? ` ${dia.escenario.foco}` : ""}
          {origenAnexo ? ` · Esc vuelve a ${origenAnexo}` : ""}
        </p>
        {s ? (
          <p className={`barra__sello rotulo--${s.tipo}`} data-testid="sello">
            {s.texto}
          </p>
        ) : null}
      </header>

      <div className={`lamina lamina--${dia.variante}${ancha ? " lamina--ancha" : ""}`} data-variante={dia.variante} data-beats={nb}>
        {esPortada ? (
          <Portada />
        ) : completo ? (
          <div className="lamina__panel lamina__panel--completo">
            <h2 className="lamina__titulo">{dia.titulo}</h2>
            {dia.tabla ? <TablaLamina tabla={dia.tabla} beat={beat} /> : null}
            {dia.plano ? <PlanoLamina plano={dia.plano} beat={beat} /> : null}
            <div className="lamina__extra">{cuerpo}</div>
          </div>
        ) : (
          <div className="lamina__panel">
            <h2 className="lamina__titulo">{dia.titulo}</h2>
            {cuerpo}
          </div>
        )}
      </div>

      <footer className="pie">
        <div className="pie__carto">
          {mapaVisible(zoom) ? (
            <>
              <span className="pie__escala" aria-hidden="true">
                <span className="pie__barra" style={{ width: `${escala.fraccion * 100}cqw` }} />
              </span>
              <span className="mono">
                {escala.km} km · N↑ · EPSG:4326
              </span>
              {capa === "risk" ? (
                <DataTag clase={riskCells.clase} fuente={riskCells.fuente} sha256={riskCells.sha256} refId={riskCells.id} />
              ) : null}
              {capa === "spread" ? <span className="mono">Spread: contorno de la malla 375 m</span> : null}
            </>
          ) : (
            <span className="mono">{zoom === "ZS" ? "Plano de sistema · sin mapa" : "Dato · archivo y SHA-256"}</span>
          )}
        </div>
        <div className="pie__acciones">
          <span className="mono pie__pos" data-testid="deck-position">
            {seccion.anexo ? `A · ${seccion.diapositivas.indexOf(dia) + 1} / ${seccion.diapositivas.length}` : `${ordinal.n} / ${ordinal.total}`}
          </span>
          <button
            type="button"
            className="boton boton--icono"
            onClick={onPantallaCompleta}
            data-testid="boton-pantalla-completa"
            aria-pressed={pantallaCompleta}
          >
            {pantallaCompleta ? "Salir de pantalla completa" : "⛶ Pantalla completa"}
          </button>
        </div>
      </footer>
    </>
  );
}
