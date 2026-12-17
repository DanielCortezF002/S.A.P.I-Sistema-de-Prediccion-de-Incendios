"use client";

import { useEffect, useRef, useState } from "react";
import { claro, cuando, fuenteCorta, medicion, naturaleza, sectorClaro } from "./claro.ts";
import { LICENCIA_GOES } from "./evolucion.ts";
import type { Ficha } from "./fichas.ts";
import { fmtChile } from "./model.ts";
import type { NarrData } from "./narrative.ts";
import { AVANCES, minutosDeGrupo, reloj, segundosDePausa } from "./paradas.ts";
import type { Avance, Parada, Pasada } from "./paradas.ts";

export interface Tiempos {
  /** Segundos con el reloj histórico en marcha. */
  reproduccion: number;
  /** Segundos con el reloj detenido (pausas narrativas y manuales). */
  pausas: number;
}

interface Comunes {
  avance: Avance;
  onAvance: (a: Avance) => void;
  tiempos: Tiempos;
  onExplorar: () => void;
  goes: boolean;
  onGoes: () => void;
}

function Controles({ avance, onAvance, tiempos, onExplorar, goes, onGoes }: Comunes) {
  return (
    <footer className="mon-guia__pie">
      <label>
        <span>Pausas</span>
        <select value={avance} onChange={(e) => onAvance(e.target.value as Avance)} data-testid="avance">
          {AVANCES.map((a) => (<option key={a.id} value={a.id}>{a.label}</option>))}
        </select>
      </label>
      <label title={LICENCIA_GOES}>
        <input type="checkbox" checked={goes} onChange={onGoes} data-testid="guia-goes" />
        <span>Mostrar GOES-16 (licencia por aclarar)</span>
      </label>
      <p data-testid="tiempos">
        Reproducción <b>{reloj(tiempos.reproduccion)}</b> · en pausa <b>{reloj(tiempos.pausas)}</b> · total <b>{reloj(tiempos.reproduccion + tiempos.pausas)}</b>
      </p>
      <button type="button" className="mon-btn" onClick={onExplorar} data-testid="guia-salir">Explorar libremente</button>
    </footer>
  );
}

/** Panel del recorrido entre pausas: en qué tramo va la historia. */
export function PanelGuia({ paso, indice, total, titulo, texto, onSiguiente, ...c }: Comunes & { paso: string; indice: number; total: number; titulo: string; texto: string; onSiguiente?: () => void }) {
  return (
    <div className="mon-guia" role="status" data-testid="guia" data-paso={paso}>
      <p>Recorrido guiado · tramo {indice} de {total}</p>
      <h3>{titulo}</h3>
      <span>{texto}</span>
      {onSiguiente && <button type="button" className="mon-btn mon-btn--primary" onClick={onSiguiente} data-testid="siguiente-inicio">Siguiente ▸</button>}
      <Controles {...c} />
    </div>
  );
}

/** Magnitud del momento crítico: la métrica, su valor y la comparación entre pasadas del mismo satélite. */
function Magnitud({ lista, t, goes, op19 }: { lista: readonly Pasada[]; t: number; goes: boolean; op19: boolean }) {
  const max = Math.max(...lista.map((p) => p.n));
  const actual = lista.find((p) => p.t === t)!;
  const energia = lista.reduce((a, b) => (b.frp > a.frp ? b : a));
  const mw = (x: number) => `${Math.round(x).toLocaleString("es-CL")} MW`;
  // El reloj de la pausa no ha llegado a la otra pasada: se dice cuánto falta para no leerla como ya observada.
  const despues = Math.round((energia.t - t) / 60_000);
  return (
    <div className="mon-critico" data-testid="critico">
      <p className="mon-critico__n"><b>{actual.n}</b> puntos de calor en una sola pasada</p>
      <ol aria-label="Detecciones por pasada del satélite S-NPP" data-testid="critico-barras">
        {lista.filter((p) => p.t <= t).map((p) => (
          <li key={p.t} className={p.t === t ? "is-max" : ""}>
            <time>{fmtChile(p.t)}</time>
            <span><i style={{ width: `${Math.max(1, (p.n / max) * 100)}%` }} /></span>
            <b>{p.n}</b>
          </li>
        ))}
      </ol>
      <table className="mon-critico__dos" data-testid="dos-maximos">
        <caption>{op19 && despues > 0 ? "Pasada observada en esta pausa" : "Dos máximos distintos: no confundirlos"}</caption>
        <tbody>
          <tr className="is-este"><th scope="row">Más detecciones (esta pausa)</th><td>{fmtChile(t)} · <b>{actual.n} detecciones</b> · {mw(actual.frp)}</td></tr>
          {(!op19 || despues <= 0) && <tr><th scope="row">Más potencia radiativa sumada por pasada</th><td>{despues > 0 && <em data-testid="posterior">Posterior a este instante ({Math.floor(despues / 60)} h {despues % 60} min después): </em>}{fmtChile(energia.t)} · <b>{mw(energia.frp)}</b> · {energia.n} detecciones</td></tr>}
        </tbody>
      </table>
      <p className="mon-critico__def">
        <b>Qué se mide:</b> detecciones por pasada de un mismo sensor (NASA FIRMS, VIIRS S-NPP, píxeles de unos 375 m), dentro del mapa. No es el máximo de ignición, de propagación ni de superficie quemada. En toda la región la pasada suma 232; aquí se cuentan las del mapa. Es una pasada nocturna, cuando el sensor distingue mejor el calor. {goes ? "GOES, otro sensor, tiene su máximo en otra hora (42 píxeles, 2 de febrero a las 18:30): no se mezclan." : ""}
      </p>
    </div>
  );
}

/** Pausa narrativa: el reloj está detenido y se explica un acontecimiento o un grupo. */
export function PausaNarrativa({ parada, indice, total, narr, numero, ficha, pasadasLista, onContinuar, onMiembro, op19 = false, op20 = false, cuentaOP20, ...c }: Comunes & {
  parada: Parada;
  indice: number;
  total: number;
  narr: NarrData;
  numero: (id: string) => string;
  ficha: (id: string) => Ficha | null;
  pasadasLista: readonly Pasada[];
  onContinuar: () => void;
  onMiembro: (id: string) => void;
  op19?: boolean;
  op20?: boolean;
  cuentaOP20?: number;
}) {
  const [k, setK] = useState(0);
  const [tecnica, setTecnica] = useState(false);
  /** Tocar la tarjeta detiene la cuenta regresiva: nada avanza mientras alguien está leyendo. */
  const [detenida, setDetenida] = useState(false);
  const duracion = segundosDePausa(parada, c.avance);
  const [quedan, setQuedan] = useState(duracion);
  const continuar = useRef(onContinuar);
  const boton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    continuar.current = onContinuar;
  }, [onContinuar]);
  useEffect(() => {
    if (op20 && (cuentaOP20 !== undefined || document.activeElement?.closest(".mon-tl"))) return;
    boton.current?.focus({ preventScroll: true });
  }, [op20, cuentaOP20]);
  useEffect(() => {
    if (duracion === null || detenida || (op20 && c.avance === "cinco")) return;
    const fin = performance.now() + duracion * 1000;
    const id = window.setInterval(() => {
      const s = (fin - performance.now()) / 1000;
      if (s <= 0) {
        window.clearInterval(id);
        continuar.current();
      } else setQuedan(Math.ceil(s));
    }, 200);
    return () => window.clearInterval(id);
  }, [duracion, detenida, op20, c.avance]);

  const evs = parada.eventos.map((id) => narr.eventos.find((e) => e.id === id)!);
  const e = evs[k]!;
  const minutos = minutosDeGrupo(narr, parada);
  const x = claro(e);
  const aviso = e.categoria === "aviso-meteorologico";
  const sector = (aviso ? e.sector : sectorClaro(e)) ?? (op19 ? e.sector ?? "Valparaíso · sector puntual sin acreditar" : null);
  const med = medicion(narr, e);
  const f = tecnica ? ficha(e.id) : null;
  const mover = (dir: 1 | -1) => {
    if (op19 && (k + dir < 0 || k + dir >= evs.length)) return;
    const j = (k + dir + evs.length) % evs.length;
    setK(j);
    setDetenida(true);
    onMiembro(evs[j]!.id);
  };
  const siguiente = () => {
    if (op19 && !op20 && c.avance === "manual" && k + 1 < evs.length) mover(1);
    else onContinuar();
  };

  return (
    <article
      className={`mon-guia mon-pausa${parada.id === "critico" ? " mon-pausa--critica" : ""}`}
      role="dialog"
      aria-labelledby="mon-pausa-t"
      data-testid="pausa"
      data-pausa={parada.id}
      onWheel={(ev) => ev.stopPropagation()}
      onPointerDown={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        if (evs.length < 2 || (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight")) return;
        ev.preventDefault();
        ev.stopPropagation();
        mover(ev.key === "ArrowRight" ? 1 : -1);
      }}
    >
      <header>
        <p>Pausa {indice} de {total} · el reloj histórico está detenido</p>
        <h3 id="mon-pausa-t">{parada.titulo}</h3>
        <span className="mon-pausa__porque">{parada.porque}</span>
      </header>

      <div className="mon-pausa__c" tabIndex={0}>
        {parada.id === "critico" && <Magnitud lista={pasadasLista} t={parada.t} goes={c.goes} op19={op19} />}
        {evs.length > 1 && (
          <div className="mon-pausa__nav" role="group" aria-label="Acontecimientos de esta pausa">
            <button type="button" className="mon-btn" onClick={() => mover(-1)} disabled={op19 && k === 0} aria-label="Acontecimiento anterior del grupo" data-testid="pausa-ant">◂</button>
            <span data-testid="pausa-indice">{k + 1}/{evs.length}</span>
            <button type="button" className="mon-btn" onClick={() => mover(1)} disabled={op19 && k === evs.length - 1} aria-label="Acontecimiento siguiente del grupo" data-testid="pausa-sig">▸</button>
          </div>
        )}
        {evs.length > 1 && (
          <p className="mon-pausa__grupo" data-testid="grupo-nota">
            {op19 ? "El reloj se detiene al final del grupo. Cada acontecimiento conserva su hora." : minutos > 0 ? `Acontecimientos cercanos en el tiempo, separados hasta ${minutos} minutos: no necesariamente simultáneos.` : "Estos acontecimientos corresponden a la misma pasada del satélite."}
          </p>
        )}
        <section className="mon-pausa__ev" data-testid="pausa-evento" data-evento={e.id} data-utc={e.t ?? undefined}>
          <h4><b>{numero(e.id)}</b> {aviso ? e.titulo : x.titulo}</h4>
          <p className="mon-pausa__cuando"><time>{cuando(e)}</time>{sector ? ` · ${sector}` : ""}</p>
          <p>{aviso ? e.texto : x.que}{med ? ` Medición: ${med}.` : ""}</p>
          {!aviso && <p><b>Por qué importa:</b> {x.porque}</p>}
          {op19 && e.id === "i-t0" && <p className="mon-pausa__nota" data-testid="op19-ignicion">
            <b>Ignición: hora sin acreditar.</b> El registro posterior de CONAF ubica el origen reportado en el complejo Las Tablas / Reserva Lago Peñuelas, al sur de la matriz, sin hora. El inicio reportado por prensa y la primera detección satelital tienen horas propias.
          </p>}
          {e.id === "d-goes" && (
            <p className="mon-pausa__nota" data-testid="goes-recalculada">
              <b>¿Qué es «primera detección recalculada»?</b> El equipo abrió los 144 archivos originales del producto de incendios de GOES-16 (del 2 de febrero a las 09:00 al 3 a las 08:59, hora de Chile) y buscó la primera imagen con un píxel marcado como fuego. La hora sale de esos archivos, no de la prensa, y NOAA no la publica como «primera detección»: es un cálculo del equipo.
            </p>
          )}
          <p className="mon-pausa__fuente"><span>{aviso ? "Emisión oficial documentada" : naturaleza(e)}</span> Fuente: {aviso ? <a href={e.fuente?.archivo}>{e.fuente?.nombre}</a> : fuenteCorta(e)}</p>
          {e.id === "d-goes" && <p className="mon-pausa__fuente" data-testid="goes-licencia">{LICENCIA_GOES}</p>}
        </section>
        {!aviso && <button type="button" className="mon-btn" aria-expanded={tecnica} onClick={() => { setTecnica((v) => !v); setDetenida(true); }} data-testid="pausa-tecnica">
          {tecnica ? "Ocultar información técnica" : "Ver información técnica"}
        </button>}
        {f && (
          <dl className="mon-pausa__tecnica" data-testid="pausa-filas">
            {f.filas.map((r) => (<div key={r.rotulo}><dt>{r.rotulo}</dt><dd>{r.valor}</dd></div>))}
          </dl>
        )}
      </div>

      <div className="mon-pausa__seguir">
        <button ref={boton} type="button" className="mon-btn mon-btn--primary" onClick={siguiente} data-testid="continuar">{op19 && c.avance === "manual" ? "Siguiente" : "Continuar"} ▸</button>
        {duracion !== null && (
          <span data-testid="cuenta">
            {cuentaOP20 !== undefined ? `sigue sola en ${cuentaOP20} s` : detenida ? "avance automático detenido: continúa a mano" : `sigue sola en ${quedan ?? duracion} s`}
          </span>
        )}
      </div>
      <Controles {...c} />
    </article>
  );
}
