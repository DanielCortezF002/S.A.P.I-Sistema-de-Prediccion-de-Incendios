"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CAPAS, ZOOMS, agrupar, capaDe, rotuloGrupo, ventana, ventanaEstable } from "./capas.ts";
import type { Capa, Zoom } from "./capas.ts";
import { EVOLUCION } from "./evolucion.ts";
import { horasFirms, numerar } from "./fichas.ts";
import { HOUR, NARRACION, SPEEDS, fmtChile, fmtUTC, parseT, presets, timebase } from "./model.ts";
import { CONTEXTO_DESDE, NARRACION_HASTA, NARRACION_SEGUNDOS, horasPorSegundo, segundosEn, tramoEn, velocidadExplicita } from "./ritmo.ts";
import type { ExtensionIndex, MonitorData, Speed } from "./model.ts";
import { evMs, fmtDur, nextEvent, prevEvent, previewAt, timedEvents } from "./narrative.ts";
import type { NarrData, NarrEvent } from "./narrative.ts";
import { ESTADO_COLOR, ESTADO_TXT } from "./semaforo.ts";
import type { Serie } from "./semaforo.ts";

export interface TimelineProps {
  data: MonitorData;
  narr: NarrData;
  ext: ExtensionIndex;
  places: readonly { name: string; lon: number; lat: number }[];
  tMs: number;
  playing: boolean;
  speed: Speed;
  selectedEvent: string | null;
  /** Serie del semáforo que se dibuja en la pista 30-30-30 (celda de referencia y fuente elegida). */
  serie: Serie | null;
  serieLabel: string;
  /** Panel plegado: solo los controles. */
  plegado: boolean;
  onTogglePlegado: () => void;
  onRestablecer: () => void;
  op23Reset?: boolean;
  onSeek: (tMs: number) => void;
  /** Mientras se arrastra, el reloj de reproducción no avanza. */
  onScrubbing: (activo: boolean) => void;
  onReset: () => void;
  onPlay: (p: boolean) => void;
  onSpeed: (s: Speed) => void;
  /** Abre la ficha de un acontecimiento; `miembros` son los del mismo marcador, para recorrerlos. */
  onOpenEvent: (id: string, miembros?: string[]) => void;
  /** Abre la ficha de las detecciones FIRMS de una hora. */
  onOpenPaso: (ms: number) => void;
  /** Ventana de investigación (288 h) en vez de la del evento (desde 48 h antes). */
  ampliada: boolean;
  onAmpliada: (v: boolean) => void;
  /** Multiplicador de la narración (×1 a ×4). */
  mult: number;
  onMult: (m: number) => void;
  navegacion?: { anterior: boolean; siguiente: boolean; mover: (dir: 1 | -1) => void };
  factorDemo?: number;
  soloObservaciones?: boolean;
  demo5?: { active: boolean; onToggle: () => void };
    op21Events?: { stage: { id: string; titulo: string }; pending: number; total: number; openRegister: () => void; reviewQueue: () => void; hideQueue?: boolean };
}

const W = 1000;
const ROW = 20;
const hhmm = (ms: number) => new Date(ms - 3 * HOUR).toISOString().slice(11, 16);
const paraCampo = (ms: number) => new Date(ms - 3 * HOUR).toISOString().slice(0, 16);

export const EVIDENCE_TXT: Record<string, string> = {
  "dato-sellado": "DATO SELLADO",
  reportado: "REPORTADO",
  "reportado-prensa": "REPORTADO POR PRENSA (FUENTE SECUNDARIA)",
  "pendiente-investigador": "PENDIENTE DEL INVESTIGADOR",
};

export const velocidadTxt = (s: number) => (s === NARRACION ? "narración de 5 min" : velocidadExplicita(s));

/** Marcador numerado. Relleno = dato sellado; anillo = reportado; varios números = acontecimientos agrupados. */
function Mark({ evs, num, pct, active, onPick, onPreview }: { evs: NarrEvent[]; num: Map<string, string>; pct: number; active: boolean; onPick: () => void; onPreview: (t: number | null) => void }) {
  const ev = evs.find((e) => e.importante) ?? evs[0]!;
  const rep = evs.every((e) => e.evidencia === "reportado" || e.evidencia === "reportado-prensa");
  const ns = evs.map((e) => Number(num.get(e.id)));
  const txt = rotuloGrupo(ns);
  return (
    <button
      type="button"
      className={`mon-mk mon-mk--${rep ? "reportado" : "dato-sellado"}${evs.length > 1 ? " mon-mk--n" : ""}${active ? " is-on" : ""}`}
      style={{ left: `${pct}%` }}
      onClick={(e) => {
        onPick();
        if (e.detail > 0) e.currentTarget.blur();
      }}
      onMouseEnter={() => onPreview(evMs(ev))}
      onMouseLeave={() => onPreview(null)}
      onFocus={() => onPreview(evMs(ev))}
      onBlur={() => onPreview(null)}
      aria-label={`${evs.length > 1 ? `${evs.length} acontecimientos` : "Acontecimiento"} ${txt}: ${evs.map((e) => e.titulo).join("; ")}. ${fmtChile(evMs(ev))}, ${fmtUTC(evMs(ev))}. ${evs.map((e) => EVIDENCE_TXT[e.evidencia]).filter((v, i, a) => a.indexOf(v) === i).join(", ")}`}
      data-testid={`mk-${ev.id}`}
    >
      {txt}
    </button>
  );
}

/** Línea temporal de un único reloj histórico: pistas, zoom propio, desplazamiento por acontecimientos y vista previa. */
export function Timeline({ data, narr, ext, places, tMs, playing, speed, selectedEvent, serie, serieLabel, plegado, onTogglePlegado, onRestablecer, op23Reset = false, onSeek, onScrubbing, onReset, onPlay, onSpeed, onOpenEvent, onOpenPaso, ampliada, onAmpliada, mult, onMult, navegacion, factorDemo, soloObservaciones, demo5, op21Events }: TimelineProps) {
  const tb = timebase(data);
  const [zoom, setZoom] = useState<Zoom>(0);
  const [marco, setMarco] = useState<[number, number] | null>(null);
  // Fuera del período del evento se muestra la ventana de investigación para que la hora actual siempre se vea.
  const amplia = ampliada || tMs < CONTEXTO_DESDE || tMs > NARRACION_HASTA;
  const [ini, fin] = amplia ? [tb.startMs, tb.endMs] : [CONTEXTO_DESDE, NARRACION_HASTA];
  // Zoom con Ctrl + rueda: la ventana se centra en el punto señalado mientras el reloj no se mueva.
  const [ancla, setAncla] = useState<{ en: number; t: number } | null>(null);
  const [from, to] = ancla && ancla.t === tMs && zoom > 0 ? ventana(ini, fin, ancla.en, zoom) : ventanaEstable(ini, fin, tMs, zoom, marco);
  // Referencia por función: al plegar el panel las pistas se desmontan y al desplegar son un nodo nuevo.
  const [filas, setFilas] = useState<HTMLDivElement | null>(null);
  const [ancho, setAncho] = useState(1200);
  useEffect(() => {
    const el = filas;
    if (!el) return;
    const ro = new ResizeObserver(() => setAncho(Math.max(200, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [filas]);
  const vista = useRef({ from, to, zoom, tMs });
  useEffect(() => {
    vista.current = { from, to, zoom, tMs };
  });
  useEffect(() => {
    const el = filas;
    if (!el) return;
    let acumulado = 0;
    const rueda = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      acumulado += e.deltaY;
      if (Math.abs(acumulado) < 50) return;
      const dir = acumulado < 0 ? 1 : -1;
      acumulado = 0;
      const v = vista.current;
      const i = Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(v.zoom) + dir));
      const r = el.getBoundingClientRect();
      const en = v.from + ((e.clientX - r.left) / r.width) * (v.to - v.from);
      setZoom(ZOOMS[i]!);
      setAncla({ en, t: v.tMs });
    };
    el.addEventListener("wheel", rueda, { passive: false });
    return () => el.removeEventListener("wheel", rueda);
  }, [filas]);
  // Ajuste de estado durante el render (patrón admitido por React): solo cuando la ventana cambia.
  if (!marco || marco[0] !== from || marco[1] !== to) setMarco([from, to]);
  const span = to - from;
  const pct = (ms: number) => ((ms - from) / span) * 100;
  const x = (ms: number) => ((ms - from) / span) * W;
  const inView = (ms: number) => ms >= from && ms <= to;
  const pasos = useMemo(() => horasFirms(data), [data]);
  const max = Math.max(1, ...pasos.map((p) => p.n));
  const t0 = data.eventos.find((e) => e.id === "t0-banda")!;
  const t0a = parseT(t0.desde);
  const t0b = parseT(t0.hasta);
  const pre = presets(data);
  const events = useMemo(() => timedEvents(narr), [narr]);
  const sinHora = useMemo(() => narr.eventos.filter((e) => e.t === null), [narr]);
  const num = useMemo(() => numerar(narr), [narr]);

  const tickH = zoom === 0 ? 24 : zoom >= 48 ? 6 : zoom >= 24 ? 3 : zoom >= 12 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = Math.ceil((from - 3 * HOUR) / (tickH * HOUR)) * tickH * HOUR + 3 * HOUR; t <= to; t += tickH * HOUR) ticks.push(t);
  const tickTxt = (ms: number) => {
    const d = new Date(ms - 3 * HOUR);
    return d.getUTCHours() === 0 || zoom === 0 ? `${d.getUTCDate()} ${d.getUTCMonth() === 0 ? "ene" : "feb"}` : hhmm(ms);
  };

  const tramos = useMemo(() => {
    const out: { a: number; b: number; estado: keyof typeof ESTADO_COLOR }[] = [];
    for (const m of serie?.muestras ?? []) {
      const last = out[out.length - 1];
      if (last && last.estado === m.estado && last.b === m.ms) last.b = m.ms + serie!.pasoMs;
      else out.push({ a: m.ms, b: m.ms + serie!.pasoMs, estado: m.estado });
    }
    return out;
  }, [serie]);

  const [hover, setHover] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const previewMs = hover ?? (focused ? tMs : null);
  const pv = useMemo(() => (previewMs === null ? null : previewAt(data, narr, ext, places, previewMs)), [previewMs, data, narr, ext, places]);

  const trackMs = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    // La rejilla del control es de 15 min; no se interpola entre muestras.
    return Math.round((from + f * span) / (HOUR / 4)) * (HOUR / 4);
  };

  // Clic o arrastre en cualquier punto de las pistas (ratón, lápiz o dedo).
  const arrastrando = useRef(false);
  const enBoton = useRef<number | null>(null);
  const soltar = () => {
    enBoton.current = null;
    if (!arrastrando.current) return;
    arrastrando.current = false;
    onScrubbing(false);
  };
  const iniciar = (el: HTMLDivElement, pointerId: number, clientX: number) => {
    arrastrando.current = true;
    onScrubbing(true);
    el.setPointerCapture?.(pointerId);
    onSeek(trackMs(clientX, el));
  };
  const pulsar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("input")) return;
    if ((e.target as HTMLElement).closest("button")) {
      enBoton.current = e.clientX;
      return;
    }
    e.preventDefault();
    iniciar(e.currentTarget, e.pointerId, e.clientX);
  };

  const prev = prevEvent(narr, tMs);
  const next = nextEvent(narr, tMs);
  const irEvento = (e: NarrEvent, miembros?: string[]) => {
    onSeek(evMs(e));
    onOpenEvent(e.id, miembros);
  };
  const pick = (g: NarrEvent[]) => {
    // En el mismo orden que la numeración, para que «2 ×8» abra primero el acontecimiento 2.
    const o = [...g].sort((a, b) => Number(num.get(a.id)) - Number(num.get(b.id)));
    irEvento(o[0]!, o.map((e) => e.id));
  };
  const pvx = previewMs === null ? 0 : pct(previewMs);
  const side = pvx > 62 ? "r" : "l";
  const narrando = speed === NARRACION;
  const tramo = tramoEn(tMs);
  const progreso = narrando ? segundosEn(tMs) / NARRACION_SEGUNDOS : (tMs - ini) / (fin - ini);
  const vigente = narrando ? horasPorSegundo(tramo) * (factorDemo ?? mult) : speed;

  const fondo = (capa: Capa) => {
    if (capa === "regla") {
      return tramos.filter((s) => s.b > from && s.a < to).map((s) => (
        <rect key={s.a} x={x(Math.max(s.a, from))} width={Math.max(0.5, x(Math.min(s.b, to)) - x(Math.max(s.a, from)))} y={ROW - 8} height={7} fill={ESTADO_COLOR[s.estado]} data-estado={s.estado} />
      ));
    }
    if (capa === "inicio" && t0b > from && t0a < to) return <rect x={x(t0a)} y={3} width={Math.max(3, x(t0b) - x(t0a))} height={ROW - 6} fill="rgba(232,112,42,0.55)" />;
    if (capa === "territorio" && !soloObservaciones) return [...new Set(EVOLUCION.envolventes.map((e) => e.t))].filter(inView).map((t) => <rect key={t} x={x(t)} width={Math.max(1.5, (HOUR / span) * W * 0.8)} y={ROW - 6} height={5} fill="rgba(232,168,106,0.65)" />);
    if (capa === "detecciones") {
      const goes = [...new Set(EVOLUCION.goes.map((g) => Math.floor(g[0] / HOUR) * HOUR))].filter(inView);
      return goes.map((t) => <rect key={`g${t}`} x={x(t)} width={Math.max(1.5, (HOUR / span) * W * 0.8)} y={0} height={4} fill="rgba(255,159,64,0.8)" />);
    }
    return null;
  };

  return (
    <div className="mon-tl" data-plegado={plegado ? "1" : "0"}>
      <div className="mon-tl__ctl">
        <button type="button" className="mon-btn mon-btn--primary" onClick={() => onPlay(!playing)} aria-pressed={playing} data-testid="play">
          {playing ? "❚❚ Pausar" : "▶ Reproducir"}
        </button>
        <button type="button" className="mon-btn" onClick={onReset} data-testid="reset">⟲ Reiniciar</button>
        {demo5 && <button type="button" className={`mon-btn${demo5.active ? " is-on" : ""}`} aria-pressed={demo5.active} onClick={demo5.onToggle} data-testid="demo-5min">{demo5.active ? "Detener demo" : "Demostración 5 min"}</button>}
        <button type="button" className="mon-btn" onClick={() => onSeek(tMs - HOUR)} aria-label="Retroceder una hora">−1 h</button>
        <button type="button" className="mon-btn" onClick={() => onSeek(tMs + HOUR)} aria-label="Avanzar una hora">+1 h</button>
        <span className="mon-tl__nav" role="group" aria-label="Navegar entre acontecimientos">
          <button type="button" className="mon-btn" disabled={!(navegacion?.anterior ?? prev)} onClick={() => navegacion ? navegacion.mover(-1) : prev && irEvento(prev)} data-testid="ev-prev">⏮ Anterior</button>
          <button type="button" className="mon-btn" disabled={!(navegacion?.siguiente ?? next)} onClick={() => navegacion ? navegacion.mover(1) : next && irEvento(next)} data-testid="ev-next">Siguiente ⏭</button>
        </span>
        {op21Events && <span className="op21-eventos-ctl" role="group" aria-label="Registro y cola de acontecimientos">
          <span data-testid="op21-etapa">Etapa {op21Events.stage.id} / 5 · {op21Events.stage.titulo}</span>
          <button type="button" className="mon-btn" onClick={op21Events.openRegister} data-testid="op21-registro">Registro {op21Events.total}</button>
          {op21Events.pending > 0 && !op21Events.hideQueue && <button type="button" className="mon-btn op21-cola" onClick={op21Events.reviewQueue} data-testid="op21-cola" aria-label={`Revisar siguiente; ${op21Events.pending} acontecimientos pendientes`}>Cola {op21Events.pending}</button>}
        </span>}
        <label className="mon-sel">
          Ritmo
          <select value={speed} onChange={(e) => onSpeed(Number(e.target.value) as Speed)} data-testid="speed">
            {SPEEDS.map((s) => (<option key={s} value={s}>{velocidadTxt(s)}</option>))}
          </select>
        </label>
        <span className="mon-tl__mult" role="group" aria-label="Velocidad de la narración">
          {[1, 2, 3, 4].map((m) => (<button key={m} type="button" className={`mon-chip${narrando && mult === m ? " is-on" : ""}`} aria-pressed={narrando && mult === m} onClick={() => onMult(m)} data-testid={`x${m}`}>×{m}</button>))}
        </span>
        <label className="mon-sel">
          Zoom
          <select value={zoom} onChange={(e) => setZoom(Number(e.target.value) as Zoom)} data-testid="zoom">
            {ZOOMS.map((z) => (<option key={z} value={z}>{z === 0 ? "toda la ventana" : `${z} h`}</option>))}
          </select>
        </label>
        <label className="mon-sel">
          Ir a (Chile)
          <input type="datetime-local" value={paraCampo(tMs)} min={paraCampo(tb.startMs)} max={paraCampo(tb.endMs)} onChange={(e) => e.target.value && onSeek(Date.parse(`${e.target.value}:00-03:00`))} data-testid="ir-a" />
        </label>
        <div className="mon-tl__now" aria-live="off" data-testid="clock" data-t={tMs}>
          <strong>{fmtChile(tMs)}</strong>
          <span>{fmtUTC(tMs)}</span>
        </div>
        <div className="mon-tl__prog" data-testid="progreso">
          <strong data-testid="velocidad">{velocidadExplicita(vigente)}</strong>
          {!narrando && speed >= 4 && <em className="mon-tl__rapido" data-testid="aviso-rapido" title="Los colores y detecciones cambian varias veces por segundo. Para leerlos usa la narración de 5 min.">⚠ cambios muy rápidos: usa la narración</em>}
          <i aria-hidden="true"><b style={{ width: `${Math.max(0, Math.min(1, progreso)) * 100}%` }} /></i>
          <span>{narrando ? `narración ${fmtDur(segundosEn(tMs) / mult)} de ${fmtDur(NARRACION_SEGUNDOS / mult)} · ${tramo.titulo}` : `${Math.round(Math.max(0, Math.min(1, progreso)) * 100)} % de la ventana · quedan ${fmtDur((fin - tMs) / HOUR / speed)}`}</span>
        </div>
        <span className="mon-tl__panel" role="group" aria-label="Panel temporal">
          <button type="button" className="mon-btn" onClick={onTogglePlegado} aria-expanded={!plegado} data-testid="tl-plegar">{plegado ? "▴ Desplegar" : "▾ Plegar"}</button>
          <button type="button" className="mon-btn" onClick={onRestablecer} data-testid="restablecer">{op23Reset ? "Restablecer vista de defensa" : "Restablecer paneles"}</button>
        </span>
      </div>

      <div className="mon-tl__jumps" role="group" aria-label="Ventana y saltos rápidos">
        <span className="mon-tl__ventana" role="group" aria-label="Ventana temporal">
          <button type="button" className={`mon-chip${amplia ? "" : " is-on"}`} aria-pressed={!amplia} onClick={() => { onAmpliada(false); if (tMs < CONTEXTO_DESDE || tMs > NARRACION_HASTA) onSeek(CONTEXTO_DESDE); }} data-testid="ventana-evento">Evento (desde 48 h antes)</button>
          <button type="button" className={`mon-chip${amplia ? " is-on" : ""}`} aria-pressed={amplia} onClick={() => onAmpliada(true)} data-testid="ventana-288">Investigación (288 h)</button>
        </span>
        <details className="mon-tl__h6" data-testid="ayuda-48h">
          <summary>48 h ≠ H6</summary>
          <p>Las <b>48 h</b> son el contexto temporal que se muestra antes del inicio reportado. <b>H6</b> es el horizonte predictivo de 6 horas del Modelo D. No son equivalentes: este monitor describe el pasado y no predice.</p>
        </details>
        {pre.map((p) => (<button key={p.id} type="button" className="mon-chip" onClick={() => onSeek(p.tMs)} data-testid={`jump-${p.id}`}>{p.label}</button>))}
      </div>

      {!plegado && (
        <div className="mon-tl__grid">
          <ul className="mon-tl__names" aria-hidden="true">
            {CAPAS.map((c) => (<li key={c.id}>{c.label}{c.id === "regla" ? <small>{serieLabel}</small> : null}{c.id === "detecciones" ? <small>barra = hora FIRMS, clic</small> : null}</li>))}
            <li>Sin hora acreditada (S)</li>
          </ul>
          <div className="mon-tl__wrap" onPointerLeave={() => setHover(null)}>
            <div
              ref={setFilas}
              className="mon-tl__rows"
              data-testid="tl-rows"
              data-from={from}
              data-to={to}
              onPointerDown={pulsar}
              onPointerMove={(e) => {
                const ms = trackMs(e.clientX, e.currentTarget);
                if (arrastrando.current) onSeek(ms);
                else if (enBoton.current !== null && e.buttons > 0 && Math.abs(e.clientX - enBoton.current) > 6) iniciar(e.currentTarget, e.pointerId, e.clientX);
                setHover(ms);
              }}
              onPointerUp={soltar}
              onPointerCancel={soltar}
              onLostPointerCapture={(e) => {
                // El del hijo que tenía la captura implícita (tacto) también burbujea: solo cuenta la pérdida propia.
                if (e.target === e.currentTarget) soltar();
              }}
            >
              {CAPAS.map((c) => {
                const evs = events.filter((e) => capaDe(e) === c.id && inView(evMs(e)));
                return (
                  <div key={c.id} className="mon-tl__row" role="group" aria-label={c.label} data-testid={`capa-${c.id}`}>
                    <svg viewBox={`0 0 ${W} ${ROW}`} preserveAspectRatio="none" aria-hidden="true">{fondo(c.id)}</svg>
                    {agrupar(evs, (span * 38) / ancho).map((g) => (<Mark key={g[0]!.id} evs={g} num={num} pct={pct(evMs(g[0]!))} active={g.some((e) => e.id === selectedEvent)} onPick={() => pick(g)} onPreview={setHover} />))}
                    {c.id === "detecciones" && pasos.filter((p) => inView(p.ms)).map((p) => (
                      <button key={p.ms} type="button" className="mon-paso" style={{ left: `${pct(p.ms)}%`, height: `${25 + (p.n / max) * 65}%` }} onClick={(e) => { onSeek(p.ms); onOpenPaso(p.ms); e.currentTarget.blur(); }} aria-label={`${p.n} detecciones FIRMS, ${fmtChile(p.ms)}`} data-testid={`paso-${p.ms}`} />
                    ))}
                    {c.id === "respuesta" && !events.some((e) => capaDe(e) === "respuesta") && <span className="mon-tl__vacio">Sin hitos de respuesta o control acreditados con hora en el dataset</span>}
                  </div>
                );
              })}
              <svg className="mon-tl__cursor" viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" aria-hidden="true">
                {ticks.map((t) => (<line key={t} x1={x(t)} x2={x(t)} y1="0" y2="100" stroke="rgba(255,255,255,0.12)" />))}
                {previewMs !== null && inView(previewMs) && <line x1={x(previewMs)} x2={x(previewMs)} y1="0" y2="100" stroke="rgba(242,177,52,0.95)" strokeWidth="1.5" strokeDasharray="4 3" />}
                {inView(tMs) && <line x1={x(tMs)} x2={x(tMs)} y1="0" y2="100" stroke="#38e1f2" strokeWidth="2" />}
              </svg>
            </div>
            <div className="mon-tl__row mon-tl__row--sinhora" role="group" aria-label="Sin hora acreditada" data-testid="capa-sinhora">
              {([["Resultados retrospectivos:", sinHora.filter((e) => e.evidencia !== "pendiente-investigador")], ["Pendientes de evidencia:", sinHora.filter((e) => e.evidencia === "pendiente-investigador")]] as const).map(([rotulo, lista]) => (
                <span key={rotulo} className="mon-tl__s">
                  <em>{rotulo}</em>
                  {lista.map((e) => (
                    <button key={e.id} type="button" onClick={() => onOpenEvent(e.id, lista.map((x) => x.id))} data-testid={`nodate-${e.id}`}>
                      <b>{num.get(e.id)}</b> {e.id === "a-perimetro" ? "perímetro final" : e.id === "a-danos" ? "daños evaluados" : e.id === "a-conaf" ? "registro CONAF" : e.id === "r-control" ? "control" : "respuesta"}
                    </button>
                  ))}
                </span>
              ))}
              <span className="mon-tl__leyenda">S = sin hora: no se ubica en el eje. Número = orden cronológico; ×n = n en el mismo marcador.</span>
            </div>
            <div className="mon-tl__axis" aria-hidden="true">
              {ticks.map((t) => (<span key={t} style={{ left: `${pct(t)}%` }}>{tickTxt(t)}</span>))}
            </div>
            <input
              type="range"
              className="mon-tl__scrub"
              min={from}
              max={to}
              step={HOUR / 4}
              value={tMs}
              onChange={(e) => onSeek(Number(e.target.value))}
              onPointerDown={() => onScrubbing(true)}
              onPointerUp={(e) => {
                onScrubbing(false);
                e.currentTarget.blur();
              }}
              onPointerCancel={() => onScrubbing(false)}
              onPointerMove={(e) => setHover(trackMs(e.clientX, e.currentTarget))}
              onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
              onBlur={() => setFocused(false)}
              aria-label="Línea temporal histórica"
              aria-valuetext={`${fmtChile(tMs)}; ${fmtUTC(tMs)}`}
              data-testid="scrub"
            />

            {pv && (
              <div className={`mon-pv mon-pv--${side}`} style={side === "l" ? { left: `${pvx}%` } : { right: `${100 - pvx}%` }} role="status" data-testid="preview" data-t={pv.tMs}>
                <div className="mon-pv__t"><strong>{fmtChile(pv.tMs)}</strong><span>{fmtUTC(pv.tMs)}</span></div>
                <p className="mon-pv__l">
                  {pv.eventos.length === 0 ? "Sin acontecimiento a esta hora" : pv.eventos.slice(0, 3).map((e) => `${num.get(e.id)} · ${e.titulo.length > 54 ? `${e.titulo.slice(0, 53)}…` : e.titulo}`).join("\n")}
                </p>
                <p>{pv.dmc ? (pv.dmc.crit.estado === "gris" ? "30-30-30: dato insuficiente" : `30-30-30 estación: ${ESTADO_TXT[pv.dmc.crit.estado]}`) : "sin meteorología"} · {pv.firmsUltimas6h} detecciones en 6 h</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
