"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import "../presentacion.css";
import { deck } from "../contenido/deck.ts";
import { formatoTiempo, leerDuracion, transcurrido } from "../motor/cronometro.ts";
import { estadoInicial, modoDe, reducir, type Accion, type EstadoApp } from "../motor/estado.ts";
import { esMantener, clasificarGesto } from "../motor/gestos.ts";
import { diapositivaDe, hashAPos, numBeats, ordinal, posAHash, seccionDe, zoomDe } from "../motor/motor.ts";
import { borrarRetorno, guardarRetorno, leerVolver } from "../motor/retorno.ts";
import { CANAL, canalDisponible, esMensaje, type EstadoPublico, type Mensaje } from "../motor/sincronia.ts";
import { teclaAComando, type Foco } from "../motor/teclado.ts";
import { ZOOM_ETIQUETA } from "../motor/tipos.ts";
import { Escenario } from "./Escenario.tsx";
import { Expositor } from "./Expositor.tsx";
import { Lamina } from "./Lamina.tsx";
import { Ayuda, Indice, MarcoDemo, MenuDemos } from "./Menus.tsx";

const CLAVE_DUR = "sapi-defensa:dur";
const SEL_TEXTO = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role=textbox], [role=slider], [role=spinbutton], [role=combobox]';
const SEL_BOTON = 'button, a[href], summary, [role=button]';
const SEL_LIBRE = 'a, button, input, select, textarea, iframe, [data-gesto="libre"], [role=dialog]';

function focoActual(): Foco {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  if (el.closest(SEL_TEXTO)) return "texto";
  if (el.closest(SEL_BOTON)) return "boton";
  return null;
}

function leerAlmacen(k: string): string | null {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
}

function escribirAlmacen(k: string, v: string | null): void {
  try {
    if (v === null) window.localStorage.removeItem(k);
    else window.localStorage.setItem(k, v);
  } catch {
    /* sin almacenamiento local: la duración vive solo en memoria */
  }
}

function sesion(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function useMedia(q: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(q);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}

/** Reloj del HUD público (solo visible si se activa con H). */
function RelojHud({ crono }: { crono: EstadoApp["crono"] }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const t = transcurrido(crono, ahora);
  return t > 0 || crono.corriendo ? <span> · {formatoTiempo(t)}</span> : null;
}

/** Vista pública: única dueña del estado. */
function VistaPublica() {
  const [estado, setEstado] = useState<EstadoApp>(() => estadoInicial(deck));
  const ref = useRef(estado);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const canal = useRef<BroadcastChannel | null>(null);
  const retrato = useMedia("(max-aspect-ratio: 1/1)");
  const reducido = useMedia("(prefers-reduced-motion: reduce)");

  const ejecutar = useCallback((a: Accion) => {
    const r = reducir(deck, ref.current, a, Date.now());
    ref.current = r.estado;
    setEstado(r.estado);
    for (const ef of r.efectos) {
      if (ef === "pantalla-completa") {
        const d = document;
        if (d.fullscreenElement) void d.exitFullscreen().catch(() => undefined);
        else void d.documentElement.requestFullscreen?.().catch(() => undefined);
      } else if (ef === "abrir-expositor") {
        let ok = false;
        if (canalDisponible()) {
          const w = window.open(`${window.location.pathname}?vista=expositor`, "sapi-expositor", "popup,width=1200,height=800");
          ok = !!w;
        }
        if (!ok) {
          const r2 = reducir(deck, ref.current, { tipo: "panel-expositor" }, Date.now());
          ref.current = r2.estado;
          setEstado(r2.estado);
        }
      } else if (ef === "guardar-retorno" && r.estado.demo) {
        guardarRetorno(sesion(), r.estado.demo.retorno);
      } else if (ef === "borrar-retorno") {
        borrarRetorno(sesion());
      }
    }
  }, []);

  // Estado inicial desde la URL: ?volver= (retorno de una demo) > #s/… ; ?dur= > duración guardada.
  useEffect(() => {
    const loc = window.location;
    const vuelta = leerVolver(deck, loc.search);
    const pos = vuelta?.pos ?? hashAPos(deck, loc.hash) ?? estadoInicial(deck).pos;
    const durUrl = leerDuracion(loc.search);
    const durGuardada = Number(leerAlmacen(CLAVE_DUR));
    const dur = durUrl ?? (durGuardada > 0 ? durGuardada : null);
    const e = estadoInicial(deck, pos, dur);
    ref.current = e;
    // Sincroniza una sola vez con la URL (sistema externo); el HTML exportado parte de la portada.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEstado(e);
    if (vuelta) borrarRetorno(sesion());
    document.documentElement.classList.add("modo-presentacion");
    return () => document.documentElement.classList.remove("modo-presentacion");
  }, []);

  // Un solo listener de teclado.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented) return;
      const c = teclaAComando(ev, focoActual(), modoDe(ref.current));
      if (!c) return;
      ev.preventDefault();
      if (c.tipo === "ignorar") return;
      ejecutar(c);
    };
    window.addEventListener("keydown", onKey);
    // Marca de hidratación: a partir de aquí el teclado responde (lo usan las pruebas y la sonda).
    document.documentElement.setAttribute("data-presentacion-lista", "1");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.removeAttribute("data-presentacion-lista");
    };
  }, [ejecutar]);

  // Hash ↔ posición (recarga y enlace directo).
  useEffect(() => {
    const h = posAHash(deck, estado.pos);
    const q = new URLSearchParams(window.location.search);
    q.delete("volver");
    q.delete("zoom");
    const qs = q.toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${h}`;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== url) window.history.replaceState(null, "", url);
  }, [estado.pos]);
  useEffect(() => {
    const onHash = () => {
      const p = hashAPos(deck, window.location.hash);
      if (p && posAHash(deck, p) !== posAHash(deck, ref.current.pos)) ejecutar({ tipo: "ir", pos: p });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [ejecutar]);

  useEffect(() => {
    escribirAlmacen(CLAVE_DUR, estado.durMin === null ? null : String(estado.durMin));
  }, [estado.durMin]);

  useEffect(() => {
    const f = () => setPantallaCompleta(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  // Vista de expositor por BroadcastChannel (mismo equipo, sin red).
  useEffect(() => {
    if (!canalDisponible()) return;
    const bc = new BroadcastChannel(CANAL);
    canal.current = bc;
    bc.onmessage = (ev: MessageEvent<unknown>) => {
      const m = ev.data;
      if (!esMensaje(m)) return;
      if (m.tipo === "accion") ejecutar(m.accion);
      if (m.tipo === "hola") bc.postMessage({ tipo: "estado", datos: { estado: ref.current, pantallaCompleta: !!document.fullscreenElement, emitido: Date.now() } } satisfies Mensaje);
    };
    return () => {
      bc.close();
      canal.current = null;
    };
  }, [ejecutar]);
  useEffect(() => {
    const datos: EstadoPublico = { estado, pantallaCompleta, emitido: Date.now() };
    canal.current?.postMessage({ tipo: "estado", datos } satisfies Mensaje);
  }, [estado, pantallaCompleta]);

  // Táctil: deslizar, tocar mitades, mantener = índice. Nunca sobre zonas libres (demo, controles).
  const toque = useRef<{ x: number; y: number; t: number; id: number; libre: boolean; multi: boolean; hecho: boolean; timer: number | null } | null>(null);
  const punteros = useRef(new Set<number>());
  const suprimirClic = useRef(0);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    // Un toque nuevo: el clic sintético del gesto anterior ya pasó.
    suprimirClic.current = 0;
    punteros.current.add(e.pointerId);
    if (toque.current && punteros.current.size > 1) {
      toque.current.multi = true;
      return;
    }
    if (toque.current?.timer) window.clearTimeout(toque.current.timer);
    const libre = !!(e.target as Element).closest(SEL_LIBRE) || modoDe(ref.current) !== "normal";
    const t = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, libre, multi: false, hecho: false, timer: null as number | null };
    if (!libre) {
      t.timer = window.setTimeout(() => {
        const c = toque.current;
        if (c && !c.multi && !c.hecho) {
          c.hecho = true;
          // El clic sintético que sigue a soltar el dedo caería sobre el índice recién abierto.
          suprimirClic.current = performance.now() + 500;
          ejecutar({ tipo: "indice" });
        }
      }, 600);
    }
    toque.current = t;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const c = toque.current;
    if (!c || e.pointerId !== c.id || c.timer === null) return;
    if (!esMantener(e.clientX - c.x, e.clientY - c.y, 600) && Math.hypot(e.clientX - c.x, e.clientY - c.y) >= 10) {
      window.clearTimeout(c.timer);
      c.timer = null;
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    punteros.current.delete(e.pointerId);
    const c = toque.current;
    if (!c || e.pointerId !== c.id) return;
    if (c.timer !== null) window.clearTimeout(c.timer);
    toque.current = null;
    if (c.hecho) {
      // El índice ya se abrió al mantener: el clic sintético de soltar no debe elegir una entrada.
      suprimirClic.current = performance.now() + 500;
      return;
    }
    const ancho = (e.currentTarget as HTMLElement).clientWidth;
    const g = clasificarGesto({ x0: c.x, y0: c.y, x1: e.clientX, y1: e.clientY, dt: e.timeStamp - c.t, ancho, multiToque: c.multi, zonaLibre: c.libre });
    if (g === "indice") {
      suprimirClic.current = performance.now() + 500;
      ejecutar({ tipo: "indice" });
    }
    else if (g) ejecutar({ tipo: g });
  };
  const onPointerCancel = (e: React.PointerEvent) => {
    punteros.current.delete(e.pointerId);
    const c = toque.current;
    if (!c) return;
    // El navegador cancela el puntero al reconocer su propia pulsación larga: si el dedo sigue
    // quieto se conserva el temporizador del índice; si se desplazó (scroll vertical) se descarta.
    const quieto = Math.hypot(e.clientX - c.x, e.clientY - c.y) < 10;
    if (quieto && c.timer !== null && !c.multi) {
      const t = c.timer;
      window.setTimeout(() => {
        if (toque.current === c) toque.current = null;
      }, 700);
      void t;
      return;
    }
    if (c.timer !== null) window.clearTimeout(c.timer);
    toque.current = null;
  };

  // Los enlaces de fuente a /evidencias/ se abren como demo (retorno exacto), no navegan.
  const onClickCaptura = (e: React.MouseEvent) => {
    if (performance.now() < suprimirClic.current) {
      e.preventDefault();
      e.stopPropagation();
      suprimirClic.current = 0;
      return;
    }
    const a = (e.target as Element).closest("a[href]");
    if (!a) return;
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("/evidencias/")) {
      e.preventDefault();
      const i = href.indexOf("#");
      ejecutar({ tipo: "abrir-demo", demo: "evidencias", ...(i >= 0 ? { ancla: href.slice(i) } : {}) });
    }
  };

  const pos = estado.pos;
  const sec = seccionDe(deck, pos);
  const dia = diapositivaDe(deck, pos);
  const zoom = zoomDe(deck, pos);
  const capa = dia.escenario?.capa ?? "ninguna";
  const claveZoom = `${zoom}|${capa}|${dia.escenario?.foco ?? ""}`;
  // Solo se anima el cambio de nivel de zoom (no los beats ni los retornos de demo).
  const [zoomPrevio, setZoomPrevio] = useState(claveZoom);
  const [animar, setAnimar] = useState(false);
  if (zoomPrevio !== claveZoom) {
    setZoomPrevio(claveZoom);
    setAnimar(!estado.sinTransicion && !reducido);
  }
  const ord = ordinal(deck, pos);
  const origen = estado.origenAnexo ? `${seccionDe(deck, estado.origenAnexo).clave} · ${seccionDe(deck, estado.origenAnexo).titulo}` : null;
  const volverA = estado.demo ? `${seccionDe(deck, estado.demo.retorno.pos).clave} · ${seccionDe(deck, estado.demo.retorno.pos).titulo}` : "";
  const modo = modoDe(estado);

  return (
    <div
      className={`pres${retrato ? " pres--retrato" : ""}`}
      data-testid="presentacion"
      data-pos={`${pos.s}/${pos.d}/${pos.b}`}
      data-seccion={sec.clave}
      data-diapositiva={dia.id}
      data-beat={pos.b}
      data-beats={numBeats(dia)}
      data-zoom={zoom}
      data-modo={modo}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onContextMenu={(e) => {
        if (!(e.target as Element).closest(SEL_LIBRE)) e.preventDefault();
      }}
      onClickCapture={onClickCaptura}
    >
      <section className="pres__marco" aria-roledescription="presentación" aria-label={`Diapositiva ${ord.n} de ${ord.total}`}>
        <div className="pres__escenario">
          <Escenario zoom={zoom} capa={capa} {...(dia.escenario?.foco ? { foco: dia.escenario.foco } : {})} variante={dia.variante} retrato={retrato} animar={animar} ancha={!!dia.objetivos?.length} />
        </div>
        <div className="pres__contenido" key={`${pos.s}-${pos.d}-${estado.reinicio}`}>
          <Lamina
            seccion={sec}
            dia={dia}
            beat={pos.b}
            zoom={zoom}
            ordinal={ord}
            origenAnexo={origen}
            onDemo={(id, ancla) => ejecutar({ tipo: "abrir-demo", demo: id, ...(ancla ? { ancla } : {}) })}
            onPantallaCompleta={() => ejecutar({ tipo: "pantalla-completa" })}
            pantallaCompleta={pantallaCompleta}
          />
        </div>
      </section>

      {estado.hud ? (
        <p className="hud mono" data-testid="hud">
          {sec.anexo ? "A" : sec.clave.padStart(2, "0")} · {sec.titulo} · {pos.d + 1}/{sec.diapositivas.length} · beat {pos.b + 1}/{numBeats(dia)} · {ZOOM_ETIQUETA[zoom]}
          <RelojHud crono={estado.crono} />
        </p>
      ) : null}

      {estado.demo ? <MarcoDemo demo={estado.demo} volverA={volverA} reinicio={estado.reinicio} onVolver={() => ejecutar({ tipo: "volver-demo" })} /> : null}
      {estado.menu === "indice" ? (
        <Indice sel={estado.selIndice} actual={pos} onIr={(p) => ejecutar({ tipo: "ir", pos: p })} onCerrar={() => ejecutar({ tipo: "cerrar" })} />
      ) : null}
      {estado.menu === "demos" ? <MenuDemos sel={estado.selDemo} onAbrir={(i) => ejecutar({ tipo: "elegir-demo", i })} onCerrar={() => ejecutar({ tipo: "cerrar" })} /> : null}
      {estado.menu === "ayuda" ? <Ayuda onCerrar={() => ejecutar({ tipo: "cerrar" })} /> : null}
      {estado.panelExpositor ? (
        <div className="panel-expositor">
          <Expositor estado={estado} pantallaCompleta={pantallaCompleta} enviar={ejecutar} modo="panel" onCerrar={() => ejecutar({ tipo: "panel-expositor" })} />
        </div>
      ) : null}
      {estado.pantalla ? <div className={`pantalla pantalla--${estado.pantalla}`} data-testid="pantalla" data-pantalla={estado.pantalla} onClick={() => ejecutar({ tipo: "cerrar" })} /> : null}

      <p className="visually-hidden" aria-live="polite" data-testid="deck-live">
        {`Sección ${sec.anexo ? "A" : sec.clave} · ${sec.titulo} · diapositiva ${pos.d + 1} de ${sec.diapositivas.length}`}
      </p>
    </div>
  );
}

/** Segunda ventana: recibe el estado y envía comandos (no tiene estado propio). */
function VentanaExpositor() {
  const [datos, setDatos] = useState<EstadoPublico | null>(null);
  const canal = useRef<BroadcastChannel | null>(null);
  const datosRef = useRef(datos);
  const disponible = typeof window !== "undefined" && canalDisponible();

  useEffect(() => {
    if (!canalDisponible()) return;
    const bc = new BroadcastChannel(CANAL);
    canal.current = bc;
    bc.onmessage = (ev: MessageEvent<unknown>) => {
      const m = ev.data;
      if (esMensaje(m) && m.tipo === "estado") {
        datosRef.current = m.datos;
        setDatos(m.datos);
      }
    };
    bc.postMessage({ tipo: "hola" } satisfies Mensaje);
    document.documentElement.classList.add("modo-presentacion");
    return () => {
      bc.close();
      document.documentElement.classList.remove("modo-presentacion");
    };
  }, []);

  const enviar = useCallback((a: Accion) => canal.current?.postMessage({ tipo: "accion", accion: a } satisfies Mensaje), []);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const d = datosRef.current;
      if (!d || ev.defaultPrevented) return;
      const c = teclaAComando(ev, focoActual(), modoDe(d.estado));
      if (!c) return;
      ev.preventDefault();
      if (c.tipo === "ignorar" || c.tipo === "expositor") return;
      enviar(c);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enviar]);

  if (!disponible) {
    return (
      <div className="pres pres--expositor" data-testid="expositor-sin-canal">
        <p>Este navegador no tiene BroadcastChannel: use la tecla S en la vista pública (panel en la misma ventana).</p>
      </div>
    );
  }
  return (
    <div className="pres pres--expositor" data-testid="ventana-expositor">
      {datos ? (
        <Expositor estado={datos.estado} pantallaCompleta={datos.pantallaCompleta} enviar={enviar} modo="ventana" />
      ) : (
        <p className="expositor__espera">Esperando la vista pública (abra /presentacion/ en este mismo navegador)…</p>
      )}
    </div>
  );
}

export function Presentacion() {
  const vista = useSyncExternalStore(
    () => () => undefined,
    () => (new URLSearchParams(window.location.search).get("vista") === "expositor" ? "expositor" : "publica"),
    () => "publica",
  );
  return vista === "expositor" ? <VentanaExpositor /> : <VistaPublica />;
}
