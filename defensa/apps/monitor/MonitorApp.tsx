"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import osmPlaces from "../../data/monitor/places.json";
import type { BBox } from "../../shared/geo/geo-core.ts";
import { Cierre } from "./Cierre.tsx";
import type { Zona } from "./Cierre.tsx";
import { PanelGuia, PausaNarrativa } from "./Guia.tsx";
import type { Tiempos } from "./Guia.tsx";
import { Leyenda } from "./Leyenda.tsx";
import { factorCronometrado, paradaCruzada, paradas, pasadaCritica, pasadas, sinGoes } from "./paradas.ts";
import type { Avance } from "./paradas.ts";
import { PASOS_GUIA, pasoGuia } from "./guion.ts";
import { FRP_COLOR } from "./MapView.tsx";
import { CellPanel } from "./CellPanel.tsx";
import { SeriesChart } from "./Charts.tsx";
import { MapView } from "./MapView.tsx";
import type { Layers } from "./MapView.tsx";
import { Timeline } from "./Timeline.tsx";
import {
  HOUR, NARRACION, SPEEDS, extCounts, extensionIndex, nearestPlace, riskCells, compass, faseAt, fmtChile, fmtUTC, hitsUpTo, nearestNode, parseT, presets, southSectorBox, stepAt, timebase,
} from "./model.ts";
import type { Speed } from "./model.ts";
import { DANO_EMSN188, dmcAt, esConfirmado, evMs, nextEvent, prevEvent } from "./narrative.ts";
import { FichaCentral } from "./FichaCentral.tsx";
import { fichaDeteccion, fichaEstacion, fichaEvento, fichaGoes, fichaPaso, horasFirms, numerar } from "./fichas.ts";
import { CONTEXTO_DESDE, NARRACION_HASTA, avanzar } from "./ritmo.ts";
import { EXPERIMENTAL, cobertura, comoCeldas, estadosExperimental } from "./experimental.ts";
import { EVOLUCION, LICENCIA_GOES } from "./evolucion.ts";
import { ESTADO_COLOR, ESTADO_TXT, FUENTES, celdaDe, estadosEn, serieCelda } from "./semaforo.ts";
import type { Estado, Fuente } from "./semaforo.ts";
import { Luz } from "./SemaforoCelda.tsx";
import { ImpactoPanel } from "./ImpactoPanel.tsx";
import { RosaCompacta, RosaVientos } from "./RosaVientos.tsx";
import { BrújulaOP22, AcontecimientoCeroOP22, ResumenAcontecimientoOP22 } from "./InterfazOP22.tsx";
import { buscar, celdaPorId, cifrasCobertura, describirCelda, vientoEn } from "./territorio.ts";
import type { NarrEvent } from "./narrative.ts";
import { DATA, FIN_DETECCIONES, NARR, PREVIA } from "./datos.ts";
import { activeCut, op19Narrative } from "./op19.ts";
import type { RankingOP19 } from "./op19.ts";
import { PriorizacionH6 } from "./PriorizacionH6.tsx";
import { instanteOP20, programaOP20 } from "./cronometro-op20.ts";
import { PanelMovil } from "./PanelMovil.tsx";
import { actualizarColaOP21, etapaOP21, paradasOP21, secuenciaOP21 } from "./secuencia-op21.ts";
import { instanteDemoOP21, programaDemoOP21, EVENTO_CERO_OP22 } from "./demo-op21.ts";
import type { DemoOP21Plan } from "./demo-op21.ts";

const SHA = process.env.NEXT_PUBLIC_SAPI_SHA ?? "desconocido";
const NUM = numerar(NARR);
const SECUENCIA_OP21 = secuenciaOP21(NARR, DATA);
const NARR_OP21 = { ...NARR, eventos: SECUENCIA_OP21.todos };
const NUM_OP21 = numerar(NARR_OP21);
const PASOS = horasFirms(DATA).map((p) => p.ms);
const PARADAS = paradas(NARR, DATA);
const PARADAS_SIN_GOES = sinGoes(PARADAS);
const OP19_GUIA = op19Narrative(NARR, PARADAS);
const OP19_SIN_GOES = sinGoes(OP19_GUIA.paradas);
const PASADAS = pasadas(DATA);
const tonoEventoOP21 = (event: NarrEvent | undefined): "previo" | "evidencia" | "maximo" | "posterior" | undefined => {
  if (!event) return undefined;
  if (event.id === "d-pico" || event.id === "metric-count-snp-max-pass" || event.id === "metric-frp-snp-max") return "maximo";
  if (event.t === null || event.etapa === "impacto") return "posterior";
  if (event.etapa === "previo") return "previo";
  if (event.etapa === "inicio" || event.categoria === "deteccion" || event.categoria === "inicio") return "evidencia";
  return undefined;
};
const CRITICA = pasadaCritica(DATA);
const places = osmPlaces as { name: string; lon: number; lat: number }[];

const CHIP: Record<string, { txt: string; cls: string }> = {
  observado: { txt: "OBSERVADO", cls: "obs" },
  reprocesado: { txt: "REPROCESADO", cls: "rep" },
  base: { txt: "BASE", cls: "base" },
};

/** Rótulo de evidencia de un acontecimiento. */
function evBadge(ev: NarrEvent): { txt: string; cls: string } {
  if (ev.id === "d-goes") return { txt: "VERIFICADO EN DATASET", cls: "obs" };
  if (esConfirmado(ev.id)) return { txt: "CONFIRMADO · DATASET V2.5", cls: "obs" };
  if (ev.evidencia === "reportado") return { txt: "REPORTADO", cls: "rep" };
  if (ev.evidencia === "reportado-prensa") return { txt: "REPORTADO POR PRENSA (FUENTE SECUNDARIA)", cls: "rep" };
  if (ev.evidencia === "pendiente-investigador") return { txt: "PENDIENTE DEL INVESTIGADOR", cls: "sim" };
  return { txt: "LECTURA DE LOS DATOS (SIN CONFIRMAR)", cls: "viz" };
}

function Check({ v, label }: { v: boolean | null; label: string }) {
  return (
    <li className={v === null ? "c c--na" : v ? "c c--on" : "c c--off"}>
      <span aria-hidden="true">{v === null ? "–" : v ? "●" : "○"}</span> {label}: <b>{v === null ? "sin dato" : v ? "cumple" : "no cumple"}</b>
    </li>
  );
}

const PANELES = { izq: 272, der: 340, verIzq: true, verDer: true, abajo: 330, plegado: false, texto: 1 };
/** Altura de los controles cuando el panel temporal está plegado. */
const ABAJO_PLEGADO = 118;
const ABAJO_MIN = 270;

export function MonitorApp({ op19, op20 = false, op21: op21Prop = false, op22: op22Prop = false, op23: op23Prop = false, op24 = false }: { op19?: RankingOP19; op20?: boolean; op21?: boolean; op22?: boolean; op23?: boolean; op24?: boolean } = {}) {
  const op23 = op23Prop || op24;
  const op21 = op21Prop || op23;
  const op22 = op22Prop || op23;
  const d = DATA;
  const tb = useMemo(() => timebase(d), [d]);
  const ext = useMemo(() => extensionIndex(d), [d]);
  // Vista inicial: 48 h antes del inicio reportado.
  const [tMs, setT] = useState(CONTEXTO_DESDE);
  const [ampliada, setAmpliada] = useState(false);
  const [playing, renderPlaying] = useState(false);
  const playingRef = useRef(false);
  const setPlaying = useCallback((value: boolean) => {
    playingRef.current = value;
    renderPlaying(value);
  }, []);
  const [speed, setSpeed] = useState<Speed>(NARRACION);
  /** Acontecimientos del marcador agrupado que se está recorriendo. */
  const [grupo, setGrupo] = useState<string[] | null>(null);
  const [layers, setLayers] = useState<Layers>({ matriz: true, extension: true, focos: true, historicas: true, flechas: true, particulas: true, estacion: true, lugares: true, perimetro: false, afectacion: false, conaf: false, anotaciones: true, semaforo: true, experimental: false, goes: true, envolventes: false });
  const [fuente, setFuente] = useState<Fuente>("dmc");
  const [activeH, setActiveH] = useState(12);
  const [selEvent, setSelEvent] = useState<string | null>(op22 ? EVENTO_CERO_OP22 : null);
  const selEventRef = useRef<string | null>(op22 ? EVENTO_CERO_OP22 : null);
  const [colaEventos, setColaEventos] = useState<string[]>([]);
  const colaRef = useRef<string[]>([]);
  const [registroAbierto, setRegistroAbierto] = useState(false);
  const [perim, setPerim] = useState<number[][] | null>(null);
  const [damage, setDamage] = useState<number[] | null>(null);
  const [cellWindowH, setCellWindowH] = useState(24);
  const [selected, setSelected] = useState<string | null>(null);
  const [fs, setFs] = useState(false);
  const [help, setHelp] = useState(false);
  const [impacto, setImpacto] = useState(false);
  const [rosaGrande, setRosa] = useState(false);
  /** Ficha centrada abierta: acontecimiento, estación o celda. */
  const [abierta, setAbierta] = useState<string | null>(op22 ? "ev:op22-a0" : null);
  const [version, setVersion] = useState(false);
  /** Multiplicador de la narración: ×1 son los 300 s base. */
  const [mult, setMult] = useState(1);
  const [guiado, setGuiado] = useState(false);
  // En pantallas angostas el recorrido pliega el panel derecho (la rosa ya muestra la estación) para ganar mapa.
  const angosta = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-width: 1500px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 1500px)").matches,
    () => false,
  );
  // En pantallas bajas, la pausa pliega las pistas temporales para que la explicación se lea entera.
  const baja = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-height: 899px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-height: 899px)").matches,
    () => false,
  );
  const [cierre, setCierre] = useState(false);
  const [mostrarH6, setMostrarH6] = useState(!!op19);
  const cutH6 = op19 && mostrarH6 && !cierre ? activeCut(op19.cuts, tMs) : null;
  const [zona, setZona] = useState<Zona>("perimetro");
  /** Pausa narrativa en pantalla; las ya mostradas no se repiten hasta reiniciar el recorrido. */
  const [parada, setParada] = useState<string | null>(null);
  const pausaRef = useRef<string | null>(null);
  const [encuadre, setEncuadre] = useState<(typeof PARADAS)[number] | null>(null);
  const [programa, setPrograma] = useState<{ inicio: number; plan: ReturnType<typeof programaOP20> | DemoOP21Plan } | null>(null);
  const [cuenta, setCuenta] = useState(0);
  const [demoCompleta, setDemoCompleta] = useState(false);
  const [revision, setRevision] = useState(0);
  const revisionRef = useRef(0);
  const vistas = useRef(new Set<string>());
  const [avance, setAvance] = useState<Avance>("manual");
  const [tiempos, setTiempos] = useState<Tiempos>({ reproduccion: 0, pausas: 0 });
  /** Hay un recorrido que se puede retomar después de explorar. */
  const [iniciado, setIniciado] = useState(false);
  const [animarSiempre, setAnimarSiempre] = useState(false);
  const [seguimiento, setSeguimiento] = useState(!op23);
  const [camaraDirecta, setCamaraDirecta] = useState<{ id: string; evento: NarrEvent } | null>(null);
  const [consulta, setConsulta] = useState("");
  const [sinResultado, setSinResultado] = useState(false);
  const [irA, setIrA] = useState<{ n: number; box: BBox } | null>(null);
  const [defensaReset, setDefensaReset] = useState(0);
  // Paneles laterales: ancho y plegado, recordados en este navegador.
  const [paneles, setPaneles] = useState(() => op23 ? { ...PANELES, verIzq: false, verDer: false } : PANELES);
  const reduced = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  const [start, setStart] = useState(false);
  const [auto, setAuto] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // Reloj histórico único: la referencia se escribe a la vez que el estado, para que el bucle de reproducción
  // nunca sobrescriba un salto o un retroceso hecho por la persona.
  const tRef = useRef(tMs);
  const colaClockRef = useRef(tMs);
  const reloj = useCallback((ms: number) => {
    tRef.current = ms;
    setT(ms);
  }, []);
  const actualizarCola = useCallback((ids: string[]) => {
    colaRef.current = ids;
    setColaEventos(ids);
  }, []);
  const arrastre = useRef(false);
  const abiertaRef = useRef<string | null>(null);
  const grupoRef = useRef<string[] | null>(null);

  // Un solo interruptor para GOES: la capa del mapa y todo lo que el recorrido muestra de ese satélite.
  const lista = useMemo(() => {
    const normales = op19 ? (layers.goes ? OP19_GUIA.paradas : OP19_SIN_GOES) : (layers.goes ? PARADAS : PARADAS_SIN_GOES);
    return op21 ? paradasOP21(NARR, DATA, normales) : normales;
  }, [op19, op21, layers.goes]);
  const mostrarPausa = useCallback((p: (typeof PARADAS)[number] | null) => {
    pausaRef.current = p?.id ?? null;
    setParada(pausaRef.current);
    if (!p) return;
    vistas.current.add(p.id);
    reloj(p.t);
    setPlaying(false);
    setAbierta(null);
    const idActivo = op21 && p.id === "critico" ? "metric-count-snp-max-pass" : p.eventos.find((id) => {
      const ev = NARR.eventos.find((e) => e.id === id);
      return ev?.t !== null && ev && evMs(ev) === p.t;
    }) ?? p.eventos.at(-1)!;
    selEventRef.current = idActivo;
    setSelEvent(idActivo);
    if (op21) {
      const simultaneos = SECUENCIA_OP21.conHora.filter((e) => evMs(e) === p.t).map((e) => e.id);
      setGrupo(simultaneos.length > 1 ? simultaneos : null);
      setAbierta(`ev:${idActivo}`);
      const event = SECUENCIA_OP21.todos.find((item) => item.id === idActivo);
      setCamaraDirecta(event ? { id: idActivo, evento: event } : null);
    }
    if (p.vista !== "general" || p.id === "pasada" || p.id === "critico") setEncuadre(p);
  }, [reloj, setPlaying, op21]);
  const invalidar = useCallback(() => {
    if (!op20) return;
    setRevision(++revisionRef.current);
    setPrograma(null);
    setDemoCompleta(false);
    if (op21) {
      setGuiado(false);
      colaClockRef.current = tRef.current;
    }
  }, [op20, op21]);

  useEffect(() => {
    if (!programa || revision !== revisionRef.current) return;
    let raf = 0;
    let last = -Infinity;
    const loop = (now: number) => {
      if (revision !== revisionRef.current) return;
      const s = Math.max(0, (now - programa.inicio) / 1000);
      const { plan } = programa;
      if (now - last >= 62 || s >= plan.fin) {
        last = now;
        if (op21) {
          const f = instanteDemoOP21(plan as DemoOP21Plan, s);
          reloj(f.t);
          const item = f.eventId === EVENTO_CERO_OP22 && op22 ? null : SECUENCIA_OP21.todos.find((event) => event.id === f.eventId);
          if (f.eventId === EVENTO_CERO_OP22 && op22 && selEventRef.current !== EVENTO_CERO_OP22) {
            selEventRef.current = EVENTO_CERO_OP22;
            setSelEvent(EVENTO_CERO_OP22);
            setAbierta(`ev:${EVENTO_CERO_OP22}`);
            setGrupo(null);
            setRegistroAbierto(false);
            setCamaraDirecta(null);
          }
          if (item && selEventRef.current !== item.id) {
            selEventRef.current = item.id;
            setSelEvent(item.id);
            setAbierta(`ev:${item.id}`);
            setRegistroAbierto(false);
            setGrupo(item.t === null ? null : SECUENCIA_OP21.conHora.filter((event) => evMs(event) === evMs(item)).map((event) => event.id));
            if (item.ancla && !op23) setCamaraDirecta({ id: item.id, evento: item });
            actualizarCola(colaRef.current.filter((id) => id !== item.id));
          }
          setPlaying(!f.completa);
          setCierre(f.narrativaCompleta);
          setCuenta(Math.ceil(f.restanteEvento));
          setTiempos({ reproduccion: Math.min(s, 270), pausas: Math.max(0, s - 270) });
        } else {
          const planOP20 = plan as ReturnType<typeof programaOP20>;
          const f = instanteOP20(planOP20, s);
          if ((f.parada?.id ?? null) !== pausaRef.current) mostrarPausa(f.parada);
          reloj(f.t);
          setPlaying(!f.parada && s < planOP20.cierre);
          setCierre(s >= planOP20.cierre);
          setCuenta(f.restante);
          setTiempos({ reproduccion: f.reproduccion, pausas: f.pausas });
        }
        if (s >= plan.fin) {
          if (op21) {
            setPlaying(false);
            setCierre(true);
          }
          setDemoCompleta(true);
          return;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [programa, revision, mostrarPausa, reloj, setPlaying, op21, op23, actualizarCola]);

  // Reproducción: 1× = 1 hora histórica por segundo real.
  useEffect(() => {
    if (!playing || programa) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      if (op20 && (!playingRef.current || revision !== revisionRef.current)) return;
      if (op20 && now - last < 62) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const dt = Math.max(0, op20 ? (now - last) / 1000 : Math.min(0.25, (now - last) / 1000));
      last = now;
      const ritmo = guiado && avance === "cinco" ? factorCronometrado(lista) : mult;
      let next = arrastre.current ? tRef.current : speed === NARRACION ? avanzar(tRef.current, dt * ritmo) : tRef.current + dt * speed * HOUR;
      if (guiado && (op20 || speed === NARRACION) && !arrastre.current) {
        const p = paradaCruzada(lista, tRef.current, next, vistas.current);
        if (p) {
          if (op20) {
            mostrarPausa(p);
            return;
          }
          vistas.current.add(p.id);
          reloj(p.t);
          setPlaying(false);
          setAbierta(null);
          setSelEvent(p.eventos[0]!);
          setParada(p.id);
          return;
        }
      }
      // La narración se detiene en el resultado documentado; la ventana de investigación, al final de sus 288 h.
      const narrativo = op20 ? guiado || (speed === NARRACION && !ampliada) : speed === NARRACION;
      const fin = narrativo && (op20 ? !ampliada : tRef.current < NARRACION_HASTA) ? NARRACION_HASTA : tb.endMs;
      if (next >= fin && !arrastre.current) {
        next = fin;
        reloj(next);
        setPlaying(false);
        if (narrativo && fin === NARRACION_HASTA) setCierre(true);
        return;
      }
      if (!arrastre.current) reloj(next);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, mult, guiado, avance, lista, tb.endMs, reloj, op20, programa, revision, mostrarPausa, setPlaying, ampliada]);

  // Cronómetro del recorrido: separa el tiempo con el reloj en marcha del tiempo en pausa. Se congela en el cierre.
  useEffect(() => {
    if (!guiado || cierre || programa) return;
    let last = performance.now();
    const sumar = () => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setTiempos((t) => (playing ? { ...t, reproduccion: t.reproduccion + dt } : { ...t, pausas: t.pausas + dt }));
    };
    const id = window.setInterval(sumar, 250);
    return () => {
      window.clearInterval(id);
      sumar();
    };
  }, [guiado, cierre, playing, programa]);

  // Perímetro final y puntos de daño: se cargan (trozo local) solo al encender su capa.
  useEffect(() => {
    if ((layers.perimetro || cierre) && !perim) void import("../../data/monitor/perimetro.json").then((m) => setPerim((m.default as { anillos: number[][] }).anillos));
  }, [layers.perimetro, cierre, perim]);
  useEffect(() => {
    if ((layers.afectacion || cierre) && !damage) void import("../../data/monitor/afectacion.json").then((m) => setDamage((m.default as { puntos: number[] }).puntos));
  }, [layers.afectacion, cierre, damage]);

  const origen = useMemo(() => {
    const p = NARR.eventos.find((e) => e.id === "a-conaf")?.ancla;
    return p ? celdaDe(NARR, p[0], p[1])?.id ?? null : null;
  }, []);

  // Parámetros de inicio (?t=<salto o fecha ISO>&speed=<n>&play=1&fs=1). Pantalla completa exige un gesto: con fs=1 se muestra un botón.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = requestAnimationFrame(() => {
      const tp = presets(d).find((p) => p.id === q.get("t"))?.tMs ?? Date.parse(q.get("t") ?? "");
      if (Number.isFinite(tp)) reloj(Math.max(tb.startMs, Math.min(tb.endMs, tp)));
      const sp = SPEEDS.find((x) => String(x) === q.get("speed"));
      if (sp !== undefined) setSpeed(sp); // 0 es la narración
      const play = q.get("play") === "1";
      setAuto(play);
      if (q.get("fs") === "1") setStart(true);
      else if (play) setPlaying(true);
    });
    return () => cancelAnimationFrame(id);
  }, [d, tb.startMs, tb.endMs, reloj, setPlaying]);

  const seek = useCallback((ms: number) => {
    const destino = Math.max(tb.startMs, Math.min(tb.endMs, ms));
    if (op20) {
      invalidar();
      setPlaying(false);
      setAvance((mode) => mode === "cinco" ? "manual" : mode);
      mostrarPausa(null);
      for (const p of lista) if (p.t >= ms) vistas.current.delete(p.id);
      if (op21 && !op24 && abierta?.startsWith("ev:") && !registroAbierto) {
        const active = SECUENCIA_OP21.conHora.filter((e) => evMs(e) <= destino).at(-1);
        if (active) {
          const when = evMs(active);
          const group = SECUENCIA_OP21.conHora.filter((e) => evMs(e) === when).map((e) => e.id);
          selEventRef.current = active.id;
          setSelEvent(active.id);
          setAbierta(`ev:${active.id}`);
          setGrupo(group.length > 1 ? group : null);
          if (seguimiento && !op23) setCamaraDirecta({ id: active.id, evento: active });
        } else {
          setAbierta(null);
          selEventRef.current = null;
          setSelEvent(null);
          setGrupo(null);
          setCamaraDirecta(null);
        }
      } else if (!op24) {
        setAbierta(null);
        selEventRef.current = null;
        setSelEvent(null);
      }
    }
    // Retroceder pausa: a varias horas por segundo, el reloj alcanzaría el punto elegido de inmediato.
    if (ms < tRef.current - 60_000 && !arrastre.current) setPlaying(false);
    reloj(destino);
    setCierre(false);
    setParada(null);
  }, [tb, reloj, op20, op21, op23, op24, invalidar, setPlaying, mostrarPausa, lista, abierta, seguimiento, registroAbierto]);
  // Nada se reinicia solo: al llegar al final la reproducción se detiene y «Reiniciar» es una acción aparte.
  const togglePlay = useCallback((p: boolean) => {
    if (op20) {
      p = !playingRef.current;
      invalidar();
      if (p) {
        mostrarPausa(null);
        if (!op21) setAbierta(null);
        setCamaraDirecta(null);
        for (const item of lista) if (item.t === tRef.current) vistas.current.add(item.id);
      }
      if (tRef.current >= (guiado || (speed === NARRACION && !ampliada) ? NARRACION_HASTA : tb.endMs)) return;
      if (avance === "cinco") setAvance("manual");
    }
    setPlaying(p && tRef.current < tb.endMs);
    if (p) {
      setCierre(false);
      setParada(null);
    }
  }, [tb, op20, op21, invalidar, mostrarPausa, guiado, speed, ampliada, avance, setPlaying, lista]);
  const scrubbing = useCallback((activo: boolean) => {
    arrastre.current = activo;
  }, []);
  // Una selección narrativa permanece fijada; el reloj y el foco de presentación son estados separados.
  useEffect(() => {
    abiertaRef.current = abierta;
    grupoRef.current = grupo;
  }, [abierta, grupo]);
  useEffect(() => {
    if (!op21 || programa) return;
    const desde = colaClockRef.current;
    actualizarCola(actualizarColaOP21(colaRef.current, SECUENCIA_OP21.conHora, desde, tMs));
    colaClockRef.current = tMs;
  }, [op21, tMs, actualizarCola, programa]);
  const selectOP21 = useCallback((id: string, syncClock = true, openRegister = false, preservePlayback = false) => {
    const event = SECUENCIA_OP21.todos.find((x) => x.id === id);
    if (!event) return;
    selEventRef.current = id;
    setSelEvent(id);
    setAbierta(`ev:${id}`);
    setRegistroAbierto(openRegister);
    const when = event.t === null ? null : evMs(event);
    const simultaneous = when === null ? [] : SECUENCIA_OP21.conHora.filter((x) => evMs(x) === when).map((x) => x.id);
    setGrupo(simultaneous.length > 1 ? simultaneous : null);
    if (syncClock) {
      const continuePlaying = preservePlayback && playingRef.current;
      invalidar();
      setPlaying(continuePlaying);
      if (when !== null) reloj(when);
       setCamaraDirecta(!op23 && event.ancla ? { id, evento: event } : null);
    }
    actualizarCola(colaRef.current.filter((x) => x !== id));
  }, [reloj, actualizarCola, setPlaying, invalidar, op23]);
  const moverFicha = useCallback((dir: 1 | -1) => {
    const [tipo, id] = (abiertaRef.current ?? "").split(/:(.*)/);
    if (tipo === "paso") {
      const j = PASOS.indexOf(Number(id)) + dir;
      if (j < 0 || j >= PASOS.length) return;
      seek(PASOS[j]!);
      setAbierta(`paso:${PASOS[j]}`);
      return;
    }
    if (op21 && tipo === "ev") {
      const i = SECUENCIA_OP21.conHora.findIndex((event) => event.id === selEventRef.current);
      const event = SECUENCIA_OP21.conHora[i + dir];
      if (event) selectOP21(event.id, true, false, true);
      return;
    }
    const g = grupoRef.current;
    const otro = g?.[g.indexOf(id!) + dir];
    const ev = otro ? NARR.eventos.find((x) => x.id === otro) : undefined;
    if (!ev) return;
    if (ev.t) seek(evMs(ev));
    selEventRef.current = ev.id;
    setSelEvent(ev.id);
    setAbierta(`ev:${ev.id}`);
  }, [seek, op21, selectOP21]);
  const irMiembro = useCallback((x: string) => {
    if (op21) { selectOP21(x); return; }
    const ev = NARR.eventos.find((e) => e.id === x);
    if (!ev) return;
    if (ev.t) seek(evMs(ev));
    selEventRef.current = x;
    setSelEvent(x);
    setAbierta(`ev:${x}`);
  }, [seek, op21, selectOP21]);
  const abrirRegistro = useCallback(() => {
    invalidar();
    setPlaying(false);
    setAvance("manual");
    setRegistroAbierto(true);
    if (!selEventRef.current) {
      const event = SECUENCIA_OP21.conHora.findLast((item) => evMs(item) <= tRef.current);
      if (event) selectOP21(event.id, false, true);
    }
  }, [selectOP21, invalidar, setPlaying]);
  const revisarCola = useCallback(() => {
    const id = colaRef.current[0];
    if (id) { invalidar(); setPlaying(false); setAvance("manual"); selectOP21(id, false); }
  }, [selectOP21, setPlaying, invalidar]);

  const reiniciar = useCallback(() => {
    setPlaying(false);
    seek(op24 ? CONTEXTO_DESDE : ampliada ? tb.startMs : CONTEXTO_DESDE);
    if (op20) {
      setEncuadre(null);
      setAvance("manual");
      setTiempos({ reproduccion: 0, pausas: 0 });
    }
    selEventRef.current = op24 ? EVENTO_CERO_OP22 : null;
    setSelEvent(op24 ? EVENTO_CERO_OP22 : null);
    setAbierta(op24 ? `ev:${EVENTO_CERO_OP22}` : null);
    setGrupo(null);
    setRegistroAbierto(false);
  }, [seek, tb.startMs, ampliada, setPlaying, op20, op24]);
  const iniciarRecorrido = useCallback(() => {
    if (op20) {
      setGuiado(true);
      setIniciado(true);
      return;
    }
    setAmpliada(false);
    seek(CONTEXTO_DESDE);
    selEventRef.current = null;
    setSelEvent(null);
    setAbierta(null);
    setSpeed(NARRACION);
    setMult(1);
    setGuiado(true);
    setIniciado(true);
    vistas.current = new Set();
    setTiempos({ reproduccion: 0, pausas: 0 });
    setPlaying(!op19 || avance !== "manual");
  }, [seek, op19, op20, avance, setPlaying]);
  const continuar = useCallback(() => {
    if (op20) {
      if (!pausaRef.current) return;
      invalidar();
      mostrarPausa(null);
      setAvance((mode) => mode === "cinco" ? "manual" : mode);
    }
    setParada(null);
    setAbierta(null);
    setPlaying(true);
  }, [op20, invalidar, mostrarPausa, setPlaying]);
  /** Exploración libre: el reloj queda quieto y no hay pausas ni cámara automáticas. */
  const explorar = useCallback(() => {
    invalidar();
    if (op20) {
      mostrarPausa(null);
      setAvance((mode) => mode === "cinco" ? "manual" : mode);
    }
    setPlaying(false);
    setParada(null);
    setGuiado(false);
  }, [op20, invalidar, mostrarPausa, setPlaying]);
  const volver = useCallback(() => {
    setAbierta(null);
    setCierre(false);
    if (!op20) setSpeed(NARRACION);
    setGuiado(true);
  }, [op20]);
  const verCierre = useCallback(() => {
    setPlaying(false);
    setAmpliada(false);
    setAbierta(null);
    seek(NARRACION_HASTA);
    setZona("perimetro");
    setCierre(true);
  }, [seek, setPlaying]);
  const navegaGuia = useCallback((dir: 1 | -1) => {
    const tiempo = tRef.current;
    const p = dir > 0 ? lista.find((item) => item.t > tiempo) : lista.findLast((item) => item.t < tiempo);
    if (!p) {
      if (dir > 0) verCierre();
      return;
    }
    invalidar();
    if (avance === "cinco") setAvance("manual");
    for (const item of lista) if (item.t > p.t) vistas.current.delete(item.id);
    setCierre(false);
    mostrarPausa(p);
  }, [lista, verCierre, invalidar, mostrarPausa, avance]);
  const siguiente = useCallback(() => {
    if (op20) {
      navegaGuia(1);
      return;
    }
    const p = lista.find((item) => item.t >= tRef.current && !vistas.current.has(item.id));
    if (!p) {
      verCierre();
      return;
    }
    vistas.current.add(p.id);
    setPlaying(false);
    reloj(p.t);
    setAbierta(null);
    setSelEvent(p.eventos[0]!);
    setParada(p.id);
  }, [lista, reloj, verCierre, op20, navegaGuia, setPlaying]);
  const cambiarAvance = (mode: Avance) => {
    if (op20) {
      invalidar();
      setAvance(mode);
      if (op21 && mode === "cinco") {
        setSpeed(NARRACION);
        setMult(1);
        setAmpliada(false);
        setCierre(false);
        setAbierta(op22 ? `ev:${EVENTO_CERO_OP22}` : null);
        setGrupo(null);
        setRegistroAbierto(false);
        setGuiado(false);
        setSelEvent(op22 ? EVENTO_CERO_OP22 : null);
        selEventRef.current = op22 ? EVENTO_CERO_OP22 : null;
        actualizarCola([]);
        colaClockRef.current = CONTEXTO_DESDE;
        reloj(CONTEXTO_DESDE);
        setCamaraDirecta(null);
        const plan = programaDemoOP21(SECUENCIA_OP21.todos, op22);
        setPrograma({ inicio: performance.now(), plan });
        setPlaying(true);
        return;
      }
      if (mode === "cinco" && tRef.current < NARRACION_HASTA) {
        mostrarPausa(null);
        setSpeed(NARRACION);
        setMult(1);
        setAmpliada(false);
        setCierre(false);
        setAbierta(null);
        setGrupo(null);
        const desde = tRef.current;
        // Un salto manual ya deja al usuario en ese acontecimiento: la demo no debe volver
        // a detenerse en el mismo instante al comenzar desde allí.
        const vistasDemo = op21
          ? new Set([...vistas.current, ...lista.filter((item) => item.t <= desde).map((item) => item.id)])
          : vistas.current;
        setPrograma({ inicio: performance.now(), plan: programaOP20(desde, lista, vistasDemo) });
        setPlaying(true);
      } else if (!pausaRef.current) {
        setPlaying(mode !== "manual");
      }
      return;
    }
    setAvance(mode);
    if (op19 && !parada) setPlaying(mode !== "manual");
  };
  const goEvent = useCallback((dir: 1 | -1) => {
    if (op20 && guiado && !op21) {
      navegaGuia(dir);
      return;
    }
    if (op22) {
      const events = SECUENCIA_OP21.todos;
      const current = selEventRef.current === EVENTO_CERO_OP22 ? -1 : events.findIndex((event) => event.id === selEventRef.current);
      const nextIndex = current >= 0 ? current + dir : dir > 0 ? events.findIndex((event) => event.t === null || evMs(event) >= tRef.current) : -1;
      if (op23 && !op24 && dir > 0 && nextIndex >= events.length) {
        verCierre();
        return;
      }
      if (nextIndex === -1 && dir < 0) {
        invalidar();
        setPlaying(playingRef.current);
        selEventRef.current = EVENTO_CERO_OP22;
        setSelEvent(EVENTO_CERO_OP22);
        setAbierta(`ev:${EVENTO_CERO_OP22}`);
        setGrupo(null);
        setRegistroAbierto(false);
        setCamaraDirecta(null);
        reloj(CONTEXTO_DESDE);
      } else {
        const event = events[nextIndex];
        if (event) selectOP21(event.id, true, false, true);
      }
      return;
    }
    if (op21) {
      const events = SECUENCIA_OP21.todos;
      const current = selEventRef.current ? events.findIndex((event) => event.id === selEventRef.current) : -1;
      const nextIndex = current >= 0
        ? current + dir
        : dir > 0
          ? events.findIndex((event) => event.t === null || evMs(event) >= tRef.current)
          : events.findLastIndex((event) => event.t !== null && evMs(event) <= tRef.current);
      const event = events[nextIndex];
      if (event) selectOP21(event.id, true, false, true);
      return;
    }
    const ev = dir > 0 ? nextEvent(NARR, tRef.current) : prevEvent(NARR, tRef.current);
    if (!ev) return;
    const when = evMs(ev);
    const simultaneos = NARR.eventos.filter((e) => e.t !== null && evMs(e) === when).map((e) => e.id);
    seek(evMs(ev));
    setSelEvent(ev.id);
    setAbierta((a) => (op20 || a?.startsWith("ev:") ? `ev:${ev.id}` : a));
    setGrupo(simultaneos.length > 1 ? simultaneos : null);
    if (op21 && !op23) setCamaraDirecta({ id: ev.id, evento: ev });
  }, [seek, op20, op21, op22, op23, op24, guiado, navegaGuia, selectOP21, verCierre]);
  const abrirEvento = useCallback((id: string, miembros?: string[]) => {
    if (op21) { selectOP21(id); return; }
    setSelEvent(id);
    setAbierta(`ev:${id}`);
    setGrupo(miembros && miembros.length > 1 ? miembros : null);
    if (op21) {
      const evento = NARR.eventos.find((e) => e.id === id);
      if (evento) setCamaraDirecta({ id, evento });
    }
  }, [op21, selectOP21]);

  // El panel de impacto no depende del reloj: al abrirlo se pausa la reproducción para no distraer.
  const abrirImpacto = useCallback(() => {
    invalidar();
    setPlaying(false);
    setImpacto(true);
  }, [invalidar, setPlaying]);
  const cambiarVelocidad = useCallback((s: Speed) => {
    if (op20) {
      invalidar();
      if (avance === "cinco") setAvance("manual");
    }
    setSpeed(s);
  }, [op20, invalidar, avance]);

  const ajustar = useCallback((p: Partial<typeof PANELES>) => {
    setPaneles((a) => {
      const n = { ...a, ...p };
      n.izq = Math.max(220, Math.min(480, n.izq));
      n.der = Math.max(260, Math.min(560, n.der));
      n.abajo = Math.max(ABAJO_MIN, Math.min(Math.max(ABAJO_MIN, window.innerHeight - 360), n.abajo));
      n.texto = Math.max(0.85, Math.min(1.4, n.texto));
      try {
        window.localStorage.setItem("sapi-monitor-paneles", JSON.stringify(n));
      } catch {
        /* opcional */
      }
      return n;
    });
  }, []);
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (op23) {
        ajustar({ ...PANELES, verIzq: false, verDer: false, abajo: window.innerHeight < 900 ? 300 : PANELES.abajo });
        return;
      }
      let g: Partial<typeof PANELES> = {};
      try {
        g = (JSON.parse(window.localStorage.getItem("sapi-monitor-paneles") ?? "null") as Partial<typeof PANELES> | null) ?? {};
      } catch {
        /* sin almacenamiento: se usan los tamaños por defecto */
      }
      ajustar({ abajo: window.innerHeight < 900 ? 300 : PANELES.abajo, ...g });
    });
    return () => cancelAnimationFrame(raf);
  }, [ajustar, op23]);
  const restablecer = useCallback(() => {
    if (op22) window.dispatchEvent(new Event("sapi:restablecer-paneles-op22"));
    if (op21) window.dispatchEvent(new Event("sapi:restablecer-paneles-op21"));
    ajustar({ ...PANELES, abajo: window.innerHeight < 900 ? 300 : PANELES.abajo });
  }, [ajustar, op21, op22]);
  const restablecerDefensa = useCallback(() => {
    window.dispatchEvent(new Event("sapi:restablecer-paneles-op23"));
    ajustar({ ...PANELES, verIzq: false, verDer: false, abajo: window.innerHeight < 900 ? 300 : PANELES.abajo });
    setCamaraDirecta(null);
    setSeguimiento(false);
    setCierre(false);
    setImpacto(false);
    setIrA(null);
    setDefensaReset((n) => n + 1);
  }, [ajustar]);
  /** Asa de redimensionado: arrastre o flechas del teclado. */
  const asa = (lado: "izq" | "der") => ({
    role: "separator" as const,
    tabIndex: 0,
    "aria-orientation": "vertical" as const,
    "aria-label": `Ancho del panel ${lado === "izq" ? "izquierdo" : "derecho"}`,
    "aria-valuenow": paneles[lado],
    "data-testid": `asa-${lado}`,
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      ajustar({ [lado]: lado === "izq" ? e.clientX : window.innerWidth - e.clientX });
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      e.stopPropagation();
      const d = (e.key === "ArrowRight" ? 20 : -20) * (lado === "izq" ? 1 : -1);
      ajustar({ [lado]: paneles[lado] + d });
    },
  });

  const toggleFs = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  }, []);
  useEffect(() => {
    const f = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (op20 && (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat ||
          el.closest("input, select, textarea, [contenteditable], a, [role=separator]") ||
          (e.key === " " && el.closest("button, summary")))) return;
      if (el && (el.tagName === "SELECT" || (el.tagName === "INPUT" && (el as HTMLInputElement).type !== "range" && (el as HTMLInputElement).type !== "checkbox"))) return;
      if (impacto) {
        if (e.key === "Escape") setImpacto(false);
        return;
      }
      if (e.key === "Escape") {
        setAbierta(null);
        setVersion(false);
        setHelp(false);
        return;
      }
      if ((e.key === " " && el.tagName !== "BUTTON" && el.tagName !== "SUMMARY") || e.key === "k" || e.key === "K") {
        e.preventDefault();
        togglePlay(!playing);
      } else if (e.key === "Home" && el.tagName !== "INPUT") {
        e.preventDefault();
        reiniciar();
      } else if (e.key === "End" && el.tagName !== "INPUT") {
        e.preventDefault();
        seek(tb.endMs);
      } else if (e.key === "ArrowRight" && el.tagName !== "INPUT") seek(tRef.current + (e.shiftKey ? 6 : 1) * HOUR);
      else if (e.key === "ArrowLeft" && el.tagName !== "INPUT") seek(tRef.current - (e.shiftKey ? 6 : 1) * HOUR);
      else if (e.key === "f" || e.key === "F") toggleFs();
      else if (e.key === ".") goEvent(1);
      else if (e.key === ",") goEvent(-1);
      else if (e.key === "?" || e.key === "h") setHelp((v) => !v);
      else if (e.key === "]") cambiarVelocidad(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(speed) + 1)]!);
      else if (e.key === "[") cambiarVelocidad(SPEEDS[Math.max(0, SPEEDS.indexOf(speed) - 1)]!);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, impacto, reiniciar, tb.endMs, seek, togglePlay, toggleFs, goEvent, op20, cambiarVelocidad, speed]);

  const step = stepAt(tb, tMs);
  const fase = faseAt(d, tMs);
  const st = d.estacion;
  const dmc = dmcAt(NARR, tMs);
  const wd = dmc?.windDirFrom ?? null;
  const eraNode = nearestNode(d.era5.nodos, st.lon, st.lat);
  const eraS = eraNode.windKmh[step] ?? null;
  const eraD = eraNode.windDirFrom[step] ?? null;
  const eraG = eraNode.gustKmh[step] ?? null;
  const cob = d.meta.cobertura.firms;
  const shown = useMemo(() => hitsUpTo(d.firms, tMs), [d, tMs]);
  const shownGrid = shown.filter((h) => h.cell).length;
  const extNow = useMemo(() => extCounts(d, ext, tMs, cellWindowH > 0 ? cellWindowH : 1e6), [d, ext, tMs, cellWindowH]);
  const cellIds = useMemo(() => riskCells(d).map((c) => c.cell_id), [d]);

  const sem = useMemo(() => estadosEn(NARR, fuente, tMs), [fuente, tMs]);
  const semExp = useMemo(() => (layers.experimental ? estadosExperimental(NARR, fuente, tMs) : null), [layers.experimental, fuente, tMs]);
  const celdaRef = selected ?? origen;
  // Con la estación como fuente todas las celdas tendrían el mismo valor: se muestra una vez, en la estación.
  const semComun = fuente === "dmc" && layers.semaforo && !cierre ? (origen ? sem.get(origen) ?? null : null) : null;
  const paso = pasoGuia(tMs);
  const enPausa = guiado && !cierre ? lista.find((p) => p.id === parada) ?? null : null;
  const plegado = paneles.plegado || cierre || (!!enPausa && baja);
  const etapaActual = etapaOP21(tMs);
  const eventoActivoCamara = op21 ? SECUENCIA_OP21.conHora.filter((e) => e.t !== null && evMs(e) <= tMs).at(-1) ?? null : null;
  const navPrevOP22 = !!(op22 && selEvent !== EVENTO_CERO_OP22 && (selEvent === SECUENCIA_OP21.todos[0]?.id || SECUENCIA_OP21.todos.findIndex((event) => event.id === selEvent) > 0));
  const navNextOP22 = !!(op22 && (selEvent === EVENTO_CERO_OP22 || SECUENCIA_OP21.todos.findIndex((event) => event.id === selEvent) < SECUENCIA_OP21.todos.length - 1 || op23 && !op24 && SECUENCIA_OP21.todos.findIndex((event) => event.id === selEvent) === SECUENCIA_OP21.todos.length - 1));
  // Encuadres del cierre: perímetro, edificaciones con daño evaluado y el interior forestal del sur.
  const cajas = useMemo(() => {
    const caja = (pts: number[], paso: number): [number, number, number, number] | undefined => {
      if (!pts.length) return undefined;
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let k = 0; k + 1 < pts.length; k += paso) {
        x0 = Math.min(x0, pts[k]!);
        x1 = Math.max(x1, pts[k]!);
        y0 = Math.min(y0, pts[k + 1]!);
        y1 = Math.max(y1, pts[k + 1]!);
      }
      return [x0, y0, x1, y1];
    };
    return { perimetro: caja(perim?.flat() ?? [], 2), urbano: caja(damage ?? [], 3), forestal: southSectorBox(d) ?? undefined };
  }, [perim, damage, d]);
  const camara = op23 ? null : cierre
    ? (op20 || zona !== "perimetro") && cajas[zona]
      ? { id: `zona-${zona}`, vista: "caja" as const, caja: cajas[zona] }
      : { id: "cierre", vista: "cierre" as const }
    : op21
      ? camaraDirecta
        ? { id: `seleccion-${camaraDirecta.id}`, vista: camaraDirecta.evento.ancla ? "punto" as const : "general" as const, punto: camaraDirecta.evento.ancla }
        : playing && seguimiento && eventoActivoCamara && (speed <= 1 || speed === NARRACION)
          ? { id: `evento-${eventoActivoCamara.id}`, vista: eventoActivoCamara.ancla ? "punto" as const : "general" as const, punto: eventoActivoCamara.ancla }
          : null
    : op20
      ? guiado ? encuadre ? { id: encuadre.id, vista: encuadre.vista, punto: encuadre.punto } : { id: "op20-general", vista: "general" as const } : null
    : enPausa
      ? { id: `pausa-${enPausa.id}`, vista: enPausa.vista, punto: enPausa.punto }
      : guiado
        ? { id: `general-${paso.id}`, vista: "general" as const }
        : null;
  const serieRef = useMemo(() => {
    const cell = NARR.celdas.find((x) => x.id === celdaRef) ?? comoCeldas(NARR).find((x) => x.id === celdaRef);
    return cell ? serieCelda(NARR, cell, fuente) : null;
  }, [celdaRef, fuente]);
  const origenSem = origen ? sem.get(origen) ?? null : null;
  const cob57 = useMemo(() => cobertura(NARR, NARR.celdas, fuente), [fuente]);
  const cob207 = useMemo(() => cobertura(NARR, comoCeldas(NARR), fuente), [fuente]);
  const describir = useCallback((id: string) => describirCelda(NARR, places, id, fuente, tMs), [fuente, tMs]);
  const viento = vientoEn(NARR, selected, fuente, tMs);
  // El color de la rosa solo resume los tres criterios de su referencia; la aguja no cambia de color.
  const estadoRosa = !selected || fuente === "dmc" ? dmcAt(NARR, tMs)?.crit.estado ?? "gris" : describirCelda(NARR, places, selected, fuente, tMs)?.estado ?? "gris";
  const cifras = useMemo(() => cifrasCobertura(), []);
  const bboxDe = useCallback((id: string): [number, number, number, number] | null => {
    const e = EXPERIMENTAL.celdas.find((x) => x.id === id);
    if (e) return e.bbox;
    const c = celdaPorId(NARR, id);
    return c ? [c.lon - 0.02055, c.lat - 0.0175, c.lon + 0.02055, c.lat + 0.0175] : null;
  }, []);
  // Seleccionar una celda experimental enciende su capa.
  const seleccionar = useCallback((id: string | null) => {
    setSelected(id);
    if (id?.startsWith("V3-")) setLayers((l) => (l.experimental ? l : { ...l, experimental: true }));
  }, []);
  const irABusqueda = useCallback(() => {
    const r = buscar(NARR, places, consulta, bboxDe);
    setSinResultado(!r);
    if (!r) return;
    if (r.id) seleccionar(r.id);
    setIrA((a) => ({ n: (a?.n ?? 0) + 1, box: r.box }));
  }, [consulta, bboxDe, seleccionar]);

  const setLayer = (k: keyof Layers) => {
    // Ocultar GOES con su pausa abierta la hace desaparecer: el recorrido sigue en vez de quedar detenido.
    if (op20 && k === "goes") {
      invalidar();
      if (avance === "cinco") setAvance("manual");
      if (layers.goes && pausaRef.current === "goes") mostrarPausa(null);
    } else if (k === "goes" && layers.goes && parada === "goes") {
      if (op19 && avance === "manual") siguiente();
      else continuar();
    }
    setLayers((l) => ({ ...l, [k]: !l[k] }));
  };
  const GROUPS: { titulo: string; filas: [keyof Layers, string, string][] }[] = [
    { titulo: "Detecciones", filas: [
      ["focos", "Detecciones activas (FIRMS)", "observado · vigentes"],
      ["historicas", "Detecciones anteriores", "observado · tenues"],
      ["goes", "Píxeles térmicos GOES-16 (última hora)", "observado · no es ignición"],
      ...(!op20 ? [["envolventes", "Envolventes de detecciones", "derivado · no es área quemada"] as [keyof Layers, string, string]] : []),
    ] },
    { titulo: "Territorio", filas: [
      ["matriz", "Matriz académica de 50 celdas", "congelada · detecciones observadas"],
      ["extension", "Extensión descriptiva (celdas EXT)", "fuera de la matriz · no académica"],
      ["experimental", `Matriz experimental V3-01 (${EXPERIMENTAL.celdas.length} celdas)`, "trama · no reemplaza la académica"],
      ["lugares", "Nombres de lugares", "OSM"],
    ] },
    { titulo: "Viento y condiciones meteorológicas", filas: [
      ["flechas", "Flechas de viento", "ERA5 · interpolado"],
      ["particulas", "Partículas de viento", "visualización"],
      ["estacion", "Estación DMC 330007", "observado"],
    ] },
    { titulo: "Área quemada y afectación (posterior al evento)", filas: [
      ["perimetro", "Perímetro final EMSR715", "posterior · visible desde 5 feb"],
      ["afectacion", "Puntos de daño EMSN188", "posterior · visible desde 5 feb"],
      ["conaf", "Registro CONAF Las Tablas", "retrospectivo · sin hora"],
    ] },
    { titulo: "Narrativa", filas: [
      ["anotaciones", "Anotaciones sobre el mapa", "borrador si no está confirmada"],
    ] },
  ];
  const annotationsAll = useMemo(() => NARR.eventos.filter((e) => e.t !== null && e.ancla && e.evidencia !== "pendiente-investigador").map((ev) => ({ ev, confirmado: esConfirmado(ev.id) })), []);
  const annotations = op24 ? annotationsAll.filter((annotation) => annotation.ev.id === selEvent && evMs(annotation.ev) <= tMs) : annotationsAll;
  const conafPoint = useMemo(() => NARR.eventos.find((e) => e.id === "a-conaf")?.ancla ?? null, []);
  const nActive = shown.filter((h) => h.ageH <= activeH).length;
  const h6Panel = op19 && <PriorizacionH6 ranking={op19} cut={cutH6} checked={mostrarH6} onToggle={() => setMostrarH6((v) => !v)} selected={selected} modoDefensa={op23} op24={op24} vistaDoble={op24} onSelect={(id) => { seleccionar(id); if (!op23) { const box = bboxDe(id); if (box) setIrA((a) => ({ n: (a?.n ?? 0) + 1, box })); } }} />;
  const rosa = <RosaVientos
    estado={estadoRosa}
    observado={!selected || fuente === "dmc"}
    v={viento}
    tMs={tMs}
    grande={rosaGrande}
    onGrande={() => setRosa((v) => !v)}
    campo={fuente === "era5land" ? "ERA5-Land no trae viento: sin flechas ni partículas." : "Flechas y partículas del mapa: campo estimado con 4 nodos ERA5 (otra fuente que la estación), solo dentro del recuadro."}
  />;

  return (
    <div className={`mon${op19 ? " mon--op19" : ""}${op20 ? " mon--op20" : ""}${op21 ? " mon--op21" : ""}${op22 ? " mon--op22" : ""}${op23 ? " mon--op23" : ""}${op24 ? " mon--op24" : ""}${cierre ? " mon--cierre" : ""}${guiado ? " mon--guiado" : ""}${paneles.verIzq && !cierre ? "" : " mon--sin-izq"}${paneles.verDer && !cierre && !(guiado && angosta) ? "" : " mon--sin-der"}${plegado ? " mon--tl-plegado" : ""}`} style={{ "--izq": `${paneles.izq}px`, "--der": `${paneles.der}px`, "--abajo": `${plegado ? ABAJO_PLEGADO : paneles.abajo}px`, "--fila": `${Math.max(15, Math.min(34, Math.floor((paneles.abajo - 168) / 8)))}px`, "--texto": paneles.texto } as React.CSSProperties} data-sha={SHA} ref={root} data-testid="monitor" data-fase={fase} data-step={step} data-fs={fs ? "1" : "0"} data-demo-completa={op20 ? String(demoCompleta) : undefined}>
      <header className="mon-top">
        <div className="mon-top__brand">
          <span className="mon-logo" aria-hidden="true"><i /><i /><i /><i /></span>
          <div>
            <strong>SAPI · Monitor territorial histórico</strong>
            <small>Megaincendio de febrero de 2024 · Región de Valparaíso</small>
          </div>
        </div>
        <div className="mon-top__mode" role="status">
          <span className="mon-badge mon-badge--hist">REPRODUCCIÓN HISTÓRICA</span>
          <span className="mon-top__no">No es tiempo real · no es una predicción</span>
        </div>
        <div className={`mon-phase mon-phase--${fase}`} data-testid="phase">
          {fase === "previo" ? "CONDICIONES PREVIAS" : "DURANTE EL EVENTO"}
        </div>
        <div className="mon-top__btns">
          <span className="mon-texto" role="group" aria-label="Tamaño del texto">
            <button type="button" className="mon-btn" onClick={() => ajustar({ texto: paneles.texto - 0.1 })} aria-label="Reducir el texto" data-testid="texto-menos">A−</button>
            <button type="button" className="mon-btn" onClick={() => ajustar({ texto: paneles.texto + 0.1 })} aria-label="Ampliar el texto" data-testid="texto-mas">A+</button>
          </span>
          <button type="button" className="mon-btn mon-version" onClick={() => setVersion((v) => !v)} aria-expanded={version} data-testid="version">Versión {op24 ? "OP26" : op23 ? "OP23" : op22 ? "OP22" : op21 ? "OP21" : op20 ? "OP20" : op19 ? "OP19" : "OP14"} · {SHA.slice(0, 7)}{SHA.includes("+") ? "*" : ""}</button>
          <button type="button" className="mon-btn" onClick={abrirImpacto} aria-haspopup="dialog" data-testid="impacto-btn">Impacto documentado</button>
          {op23 ? null : op21 ? <button type="button" className="mon-btn" aria-pressed={seguimiento} onClick={() => setSeguimiento((v) => !v)} data-testid="seguimiento-eventos">{seguimiento ? "Seguimiento automático" : "Seguimiento desactivado"}</button> : <>
            {iniciado && !guiado && <button type="button" className="mon-btn" onClick={volver} data-testid="guia-volver">↩ Volver al recorrido</button>}
            <button type="button" className="mon-btn mon-btn--primary" onClick={iniciarRecorrido} data-testid="guia-iniciar">▶ Recorrido guiado</button>
          </>}
          <button type="button" className="mon-btn" onClick={verCierre} data-testid="cierre-ver">Cierre</button>
          <button type="button" className="mon-btn" onClick={() => setHelp((v) => !v)} aria-expanded={help}>? Ayuda</button>
          <button type="button" className="mon-btn" onClick={toggleFs} data-testid="fullscreen" aria-pressed={fs}>
            {fs ? "⤢ Salir de pantalla completa" : "⛶ Pantalla completa"}
          </button>
        </div>
      </header>

      <aside className="mon-left" aria-label="Capas y procedencia">
        <form className="mon-buscar" role="search" onSubmit={(e) => { e.preventDefault(); irABusqueda(); }}>
          <label htmlFor="mon-buscar">Buscar celda o lugar</label>
          <div>
            <input id="mon-buscar" type="search" list="mon-buscar-lista" value={consulta} onChange={(e) => { setConsulta(e.target.value); setSinResultado(false); }} placeholder="VP-017, V3-r3c8, Quilpué…" data-testid="buscar" />
            <button type="submit" className="mon-btn" data-testid="buscar-ir">Ir</button>
          </div>
          <datalist id="mon-buscar-lista">
            {NARR.celdas.map((x) => (<option key={x.id} value={x.id} />))}
            {places.slice(0, 80).map((x) => (<option key={`${x.name}${x.lon}`} value={x.name} />))}
          </datalist>
          {sinResultado && <p className="mon-note" role="status">Sin resultados para «{consulta}».</p>}
        </form>
        <section data-testid="semaforo-panel">
          <h2>Semáforo meteorológico</h2>
          <ul className="mon-tres" data-testid="tres-capas">
            <li><b>Estación (meteorología):</b> {fuente === "dmc" ? "una medición en un punto; se muestra en la estación y no tiñe las celdas." : fuente === "era5" ? `reanálisis estimado; las celdas toman uno de ${cob57.series} nodos y cambian por bloques.` : "ERA5-Land no trae viento: sin evaluación."}</li>
            <li><b>Priorización territorial:</b> {op19 ? "consulta la leyenda violeta del Modelo D." : "no disponible en este monitor (sin salida sellada de un modelo para estas fechas)."}</li>
            <li><b>Detecciones satelitales:</b> observadas; {fuente === "dmc" ? "el relleno de cada celda cuenta las suyas." : "puntos y píxeles sobre el mapa."}</li>
          </ul>
          <label className="mon-layers__sem"><input type="checkbox" checked={layers.semaforo} onChange={() => setLayer("semaforo")} data-testid="layer-semaforo" /> <span>Mostrar en el mapa</span></label>
          <label className="mon-sel mon-sel--block">
            Fuente (una sola para los tres criterios)
            <select value={fuente} onChange={(e) => setFuente(e.target.value as Fuente)} data-testid="sem-fuente">
              {FUENTES.map((f) => (<option key={f.id} value={f.id}>{f.label}</option>))}
            </select>
          </label>
          <ul className="mon-semleg" data-testid="sem-leyenda">
            {(Object.keys(ESTADO_TXT) as Estado[]).map((e) => (<li key={e}><i style={{ background: ESTADO_COLOR[e] }} aria-hidden="true" /> {e}: {ESTADO_TXT[e]}</li>))}
          </ul>
          <p className="mon-note" data-testid="convencion-color">Amarillo, naranja y rojo se usan en tres cosas distintas: <b>anillo o relleno meteorológico</b> (criterios cumplidos), <b>relleno de celda</b> sin meteorología (cuántas detecciones) y <b>puntos</b> (potencia radiativa).</p>
          <p className="mon-note">T ≥ 30 °C · HR ≤ 30 % · viento ≥ 30 km/h. Condiciones meteorológicas, <b>no probabilidad de incendio</b>. Verde no significa «seguro». {fuente === "dmc" ? "Una sola estación: una sola condición, no un valor por celda." : fuente === "era5" ? "Cuatro nodos de 0,25°: el color cambia por bloques, no celda a celda." : "ERA5-Land no trae viento: todo queda en gris."}</p>
          {layers.experimental && fuente === "dmc" && <p className="mon-note" data-testid="exp-nota">Con la estación DMC no se tiñe ninguna matriz: la <b>matriz experimental V3-01</b> (0,02°, con trama) muestra solo la elevación. Para ver estados por bloques elige ERA5. No reemplaza la matriz académica.</p>}
          {layers.experimental && fuente !== "dmc" && <p className="mon-note" data-testid="exp-nota">El semáforo pinta ahora la <b>matriz experimental V3-01</b> (0,02°, con trama), con las mismas fuentes: no gana resolución meteorológica. Fuera de los nodos ERA5 queda gris. No reemplaza la matriz académica.</p>}
          <table className="mon-cob" data-testid="sem-cobertura-mallas">
            <caption>Qué se puede evaluar con esta fuente</caption>
            <thead><tr><th scope="col">Malla</th><th scope="col">Celdas</th><th scope="col">Evaluables</th><th scope="col">Series distintas</th></tr></thead>
            <tbody>
              <tr><th scope="row">Académica + EXT</th><td>{cob57.celdas}</td><td>{cob57.evaluables}</td><td>{cob57.series}</td></tr>
              <tr><th scope="row">Experimental V3-01</th><td>{cob207.celdas}</td><td>{cob207.evaluables}</td><td>{cob207.series}</td></tr>
            </tbody>
          </table>
          <p className="mon-note">Muchas celdas comparten una misma serie: las celdas <b>no son observaciones independientes</b>.</p>
          <details className="mon-por-que" data-testid="por-que">
            <summary>¿Por qué muchas celdas tienen el mismo color?</summary>
            <p className="mon-note">El color depende de la <b>serie meteorológica</b>, no de la celda. La estación DMC Rodelillo es una observación puntual aplicada como referencia regional; ERA5 tiene nodos de 0,25° (≈ 25 km); ERA5-Land no trae viento utilizable en el dataset adquirido. La humedad es la <b>relativa del aire</b>, no la del suelo.</p>
          </details>
          <details className="mon-por-que" data-testid="cifras-cobertura">
            <summary>Cobertura territorial ({cifras.total} celdas experimentales)</summary>
            <ul className="mon-src">
              <li>Temperatura: <b>{cifras.temperatura}/{cifras.total}</b> · humedad relativa: <b>{cifras.humedad}/{cifras.total}</b></li>
              <li>Viento inventariado: <b>{cifras.viento}/{cifras.total}</b> = {cifras.tresEra5} con ERA5 + {cifras.soloNoaa} solo con estaciones NOAA</li>
              <li>Tres criterios evaluables (ERA5): <b>{cifras.tresEra5}/{cifras.total}</b>. NOAA no entra en el semáforo porque el dataset NOAA adquirido no trae humedad relativa.</li>
              <li>Cobertura parcial: <b>{cifras.parcial}</b> · sin información suficiente: <b>{cifras.sinInformacion}</b></li>
            </ul>
          </details>
          {origenSem && (
            <p className="mon-sub" data-testid="origen-estado">Celda del origen ({origen}): <Luz estado={origenSem.estado} /> <button type="button" className="mon-chip" onClick={() => setSelected(origen)} data-testid="ver-origen">Ver ficha</button></p>
          )}
        </section>
        <section>
          <h2>Capas</h2>
          {GROUPS.map((g) => (
            <div key={g.titulo} className="mon-lg">
              <h3>{g.titulo}</h3>
              <ul className="mon-layers">
                {g.filas.map(([k, label, tag]) => (
                  <li key={k}>
                    <label>
                      <input type="checkbox" checked={layers[k]} onChange={() => setLayer(k)} data-testid={`layer-${k}`} />
                      <span>{label}</span>
                      <em>{tag}</em>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="mon-lg">
            <h3>Respuesta documentada</h3>
            <ul className="mon-layers">
              <li>
                <label className="is-off" title="El contrato no incluye hitos de respuesta con fecha y fuente">
                  <input type="checkbox" checked={false} disabled data-testid="layer-respuesta" aria-describedby="resp-nota" />
                  <span>Hitos de respuesta y control</span>
                  <em id="resp-nota">sin datos acreditados</em>
                </label>
              </li>
            </ul>
          </div>
          <label className="mon-sel mon-sel--block">
            Una detección está «activa» durante
            <select value={activeH} onChange={(e) => setActiveH(Number(e.target.value))} data-testid="activeh">
              <option value={6}>6 h</option>
              <option value={12}>12 h</option>
              <option value={24}>24 h</option>
            </select>
          </label>
          <label className="mon-sel mon-sel--block">
            Color de la matriz: detecciones en
            <select value={cellWindowH} onChange={(e) => setCellWindowH(Number(e.target.value))} data-testid="cellwindow">
              <option value={6}>las últimas 6 h</option>
              <option value={24}>las últimas 24 h</option>
              <option value={0}>toda la ventana (acumulado)</option>
            </select>
          </label>
        </section>

        <details className="mon-fold" data-testid="fold-prov">
          <summary>Procedencia de lo que se ve</summary>
          <ul className="mon-prov" data-testid="provenance">
            <li><span className="mon-badge mon-badge--obs">OBSERVADO</span> <span>Focos FIRMS (VIIRS), estación DMC 330007</span></li>
            <li><span className="mon-badge mon-badge--rep">REPROCESADO</span> <span>Viento ERA5 (reanálisis, 4 nodos de 0,25°)</span></li>
            <li><span className="mon-badge mon-badge--viz">VISUALIZACIÓN</span> <span>Flechas y partículas: campo <b>estimado</b> por interpolación de 4 nodos ERA5, solo dentro de su recuadro; la longitud y el ritmo son ilustrativos</span></li>
            <li><span className="mon-badge mon-badge--sim">SIMULADO</span> <span><b>Ninguno</b> en esta vista</span></li>
          </ul>
          <p className="mon-note">Las partículas muestran el viento horario; no son una simulación física validada de la propagación del fuego.</p>
          <details>
            <summary>Fuentes y archivos (SHA-256)</summary>
            <ul className="mon-src">
              {d.meta.fuentes.map((s) => (
                <li key={s.id}>
                  <span className={`mon-badge mon-badge--${CHIP[s.clase]!.cls}`}>{CHIP[s.clase]!.txt}</span> <b>{s.nombre}</b>
                  {s.archivos.map((a) => (<code key={a.archivo} title={a.sha256}>{a.archivo.split("/").pop()} · {a.sha256.slice(0, 12)}…</code>))}
                  <small>{s.nota}</small>
                </li>
              ))}
            </ul>
          </details>
        </details>
        <details className="mon-fold" data-testid="fold-leyenda">
          <summary>Cómo leer el mapa</summary>
          <ul className="mon-legend">
            <li><span className="sw sw--amber" /> Matriz académica (relleno): 1–2 detecciones en la celda</li>
            <li><span className="sw sw--orange" /> 3–9</li>
            <li><span className="sw sw--red" /> 10 o más</li>
            <li data-testid="legend-firms"><span className="dot dot--obs" /> Foco FIRMS observado · <b style={{ color: FRP_COLOR[1] }}>amarillo</b> &lt;5 MW · <b style={{ color: FRP_COLOR[2] }}>naranja</b> 5–20 · <b style={{ color: FRP_COLOR[3] }}>rojo</b> ≥20 (potencia radiativa); se atenúa con la edad. Es intensidad observada, no riesgo ni predicción. Clic para su ficha</li>
            <li><span className="ext" /> Extensión EXT (trama y borde discontinuo): misma malla fuera de la matriz, mismos colores por conteo</li>
            <li><span className="dot dot--low" /> Anillo discontinuo: confianza baja (VIIRS «l», {cob.confianzaBaja})</li>
            <li data-testid="legend-dano">Edificaciones EMSN188 (capa «Puntos de daño», posterior al evento): {DANO_EMSN188.map((x) => (<span key={x.codigo} className="mon-dmg"><i style={{ background: x.color }} aria-hidden="true" /> {x.etiqueta}</span>))}</li>
            <li data-testid="legend-goes">Cuadro naranja hueco: píxel térmico GOES-16 (≈2 km; {EVOLUCION.meta.goesRegionales} píxeles en {EVOLUCION.meta.goesImagenes} imágenes, del 2-feb 09:00 al 3-feb 09:00; punto tenue = observado antes)</li>
            <li><span className="dia" /> Estación DMC con su flecha de viento</li>
            <li><span className="box" /> Recuadro ERA5: dentro se interpola (estimación); fuera no se dibuja viento</li>
            <li><span className="arr" /> Flecha/partícula: hacia dónde sopla el viento</li>
            <li data-testid="legend-tl">Línea temporal: barras ámbar = detecciones FIRMS por hora (filtradas al encuadre: {NARR.meta.firms.enEncuadre} de {NARR.meta.firms.regionalEnVentana} regionales; dentro del perímetro final: {NARR.meta.firms.dentroDelPerimetroFinal}, serie V2.5); la posición de un acontecimiento es su hora, no la de publicación</li>
          </ul>
          <p className="mon-note">El relleno por conteo se ve solo con el semáforo apagado. La matriz cuenta detecciones observadas: no es riesgo, probabilidad ni predicción.</p>
        </details>

        <details className="mon-fold" data-testid="coverage">
          <summary>Cobertura de los focos</summary>
          <ul className="mon-src">
            <li>{cob.enVentana} detecciones FIRMS en la ventana: {cob.dentroDeLaGrilla} dentro de la grilla, {cob.fueraDeLaGrillaDentroDelEncuadre} en el encuadre pero fuera de ella ({cob.alSurDeLaGrilla} al sur) y {cob.fueraDelEncuadre} fuera del encuadre.</li>
            <li>{cob.nota}</li>
          </ul>
        </details>
        <details className="mon-fold" data-testid="grupos">
          <summary>Grupos temporales FIRMS ({PREVIA.grupos.length})</summary>
          <p className="mon-note">Detecciones agrupadas por cercanía en espacio y tiempo (5 km, 6 h). Un grupo <b>no es un incendio</b> y los grupos no se unen. Clic para ir a su primera hora; la capa «Envolventes» los dibuja.</p>
          <ul className="mon-src" data-testid="grupos-lista">
            {PREVIA.grupos.map((g) => (
              <li key={g.id}>
                <button type="button" className="mon-chip" onClick={() => { seek(Math.ceil(g.desde / HOUR) * HOUR); setLayers((l) => ({ ...l, envolventes: true })); }} data-testid={`grupo-${g.id}`}>{g.id}</button>{" "}
                <b>{g.n}</b> det. · {fmtChile(g.desde)}{g.enEncuadre === 0 ? " · fuera del encuadre" : g.enEncuadre < g.n ? ` · ${g.enEncuadre} en el encuadre` : ""}
              </li>
            ))}
          </ul>
        </details>
        <details className="mon-fold" data-testid="extension">
          <summary>Extensión descriptiva (fuera de la matriz)</summary>
          <p className="mon-note">Casillas EXT: la <b>misma malla</b> (origen y paso de la matriz) prolongada solo donde hay detecciones. <b>No modifica ni forma parte</b> de la matriz académica y <b>no agrupa focos por incendio</b>: dos casillas vecinas pueden contener focos de orígenes distintos. El lugar OSM más cercano es solo una referencia de orientación.</p>
          <ul className="mon-src" data-testid="extension-list">
            {ext.cells.map((c) => {
              const np = nearestPlace(places, c.centroid[0], c.centroid[1]);
              const n = extNow.get(c.id) ?? 0;
              return (
                <li key={c.id}>
                  <button type="button" className="mon-chip" onClick={() => setSelected(c.id)} data-testid={`ext-${c.row}-${c.col}`}>{c.id}</button>{" "}
                  <b>{n}</b> det. {cellWindowH > 0 ? `(${cellWindowH} h)` : "(acum.)"}
                  <small>{np ? `referencia: ${np.name}, a ${np.km.toFixed(1)} km del centro de la casilla` : "sin referencia"}</small>
                </li>
              );
            })}
          </ul>
          <p className="mon-note">Las Tablas no figura en la cartografía OSM local y no se le asigna una coordenada; el informe v3.1 §7.3 sitúa su origen fuera de la matriz.</p>
        </details>
      </aside>

      <main className="mon-center" aria-label="Mapa territorial">
        {op24 && selEvent && abierta !== `ev:${selEvent}` && <button type="button" className="op24-restore-event" data-testid="restaurar-acontecimiento" onClick={() => setAbierta(`ev:${selEvent}`)}>Restaurar acontecimiento activo</button>}
        <MapView
          data={d}
          ext={ext}
          tMs={tMs}
          cellWindowH={cellWindowH}
          layers={cierre ? { ...layers, semaforo: false, experimental: false, perimetro: true, afectacion: true, focos: false, historicas: false, goes: false, envolventes: false, anotaciones: false, flechas: false, particulas: false } : { ...layers, ...(guiado ? { anotaciones: false } : {}), ...(enPausa && enPausa.vista !== "general" ? { particulas: false } : {}), ...(enPausa?.id === "critico" ? { particulas: false, flechas: false, goes: false, historicas: false } : {}), ...(fuente === "era5land" ? { flechas: false, particulas: false } : {}) }}
          selected={selected}
          onSelect={(id) => {
            seleccionar(id);
            if (!op24) setAbierta(id ? `celda:${id}` : null);
          }}
          windRate={speed}
          reducedMotion={(op20 && guiado) || (reduced && !animarSiempre)}
          activeH={enPausa?.id === "critico" ? 1 : activeH}
          pleno={!!enPausa}
          perim={perim}
          damage={damage}
          annotations={annotations}
          selectedAnnotationId={op24 ? selEvent : null}
          conafPoint={conafPoint}
          sem={sem}
          describir={describir}
          estacionViento={vientoEn(NARR, null, "dmc", tMs)}
          irA={irA}
          semExp={semExp}
          fuenteCorta={fuente === "dmc" ? "DMC" : fuente === "era5" ? "ERA5" : "ERA5-Land"}
          escalaTexto={paneles.texto}
          onEvento={abrirEvento}
          onEstacion={() => { if (!op24) setAbierta("estacion"); }}
          onDeteccion={(i) => { if (op24) seleccionar(d.firms[i]?.cell ?? null); else setAbierta(`det:${i}`); }}
          fichaAbierta={!!abierta}
          semComun={semComun}
          camara={camara}
          resetView={op23 ? defensaReset : undefined}
          preserveViewOnResize={op23}
          eventFocus={op23 && !op24 && !cierre && selEvent ? { id: selEvent, point: SECUENCIA_OP21.todos.find((event) => event.id === selEvent)?.ancla ?? null } : null}
          onManualExplore={op21 ? () => { setSeguimiento(false); setCamaraDirecta(null); } : undefined}
          destacar={enPausa?.id === "critico" ? CRITICA.t : null}
          onGoes={(lon, lat) => { if (!op24) setAbierta(`goes:${lon},${lat}`); }}
          atenuar={cierre}
          sobrio={guiado}
          h6={cutH6}
          cierreOp19={!!op19 && cierre}
          op20={op20}
          op21={op21}
          op23={op23}
          op24={op24}
          compassOverlay={op22 ? <BrújulaOP22 v={viento} tMs={tMs} defensa={op23} estado={estadoRosa} /> : undefined}
        />
        {op20 && op19 ? (
          <PanelMovil id="h6" namespace={op23 ? "op23" : op22 ? "op22" : op21 ? "op21" : undefined} avoidCompass={op24} titulo={op24 ? "Priorización territorial H6 — Modelo D" : "Priorización H6"} resumen={
            cutH6 ? `${fmtChile(Date.parse(cutH6.t_utc))} · 50 celdas · ${cutH6.score_levels} niveles · dentro de muestra · score no probabilístico` :
              mostrarH6 ? "Sin corte visible · 50 celdas académicas · dentro de muestra · score no probabilístico" : "Capa desactivada · 50 celdas · score no probabilístico"
          } resumenCompacto={op22 ? (onExpand) => <button type="button" className="op22-h6-resumen" onClick={onExpand} data-testid="h6-resumen-compacto"><b>{op24 ? "Priorización territorial H6 — Modelo D" : "H6 · 6 h"}</b><span>{cutH6 ? `R1 · ${cutH6.rows.filter((row) => row.display_rank === 1).length} celdas` : "sin corte"}</span><small>{op24 ? "Ejercicio exploratorio dentro de la muestra de entrenamiento. El ranking representa prioridades relativas, no probabilidades de incendio ni una predicción validada." : "exploratorio · score relativo"}</small></button> : undefined}>{h6Panel}</PanelMovil>
        ) : !cierre && h6Panel}
        {guiado && !op21 && !cierre && !enPausa && (
          <PanelGuia paso={paso.id} indice={PASOS_GUIA.indexOf(paso) + 1} total={PASOS_GUIA.length} titulo={paso.titulo} texto={layers.goes ? paso.texto : paso.sinGoes ?? paso.texto} goes={layers.goes} onGoes={() => setLayer("goes")} avance={avance} onAvance={cambiarAvance} tiempos={tiempos} onExplorar={explorar}
            onSiguiente={op19 && avance === "manual" ? siguiente : undefined} />
        )}
        {enPausa && !op21 && (
          <PausaNarrativa
            key={`${enPausa.id}-${avance}`}
            parada={enPausa}
            indice={lista.indexOf(enPausa) + 1}
            total={lista.length}
            goes={layers.goes}
            onGoes={() => setLayer("goes")}
            narr={op19 ? OP19_GUIA.narr : NARR}
            op19={!!op19}
            op20={op20}
            cuentaOP20={programa ? cuenta : undefined}
            numero={(x) => NUM.get(x) ?? ""}
            ficha={(x) => fichaEvento(NARR, d, x)}
            pasadasLista={PASADAS}
            onContinuar={() => {
              if (op20 && pausaRef.current !== enPausa.id) return;
              if (op19 && avance === "manual") siguiente();
              else continuar();
            }}
            onMiembro={setSelEvent}
            avance={avance}
            onAvance={cambiarAvance}
            tiempos={tiempos}
            onExplorar={explorar}
          />
        )}
        {enPausa?.id === "critico" && <div className="mon-enfasis" aria-hidden="true" />}
        {!cierre && <Leyenda enEncuadre={cob.dentroDelEncuadre} />}
        {cierre && <Cierre narr={NARR} data={d} goes={layers.goes} zona={zona} onZona={setZona} onClose={() => setCierre(false)} onDetalle={abrirImpacto} op19={op19?.status} />}
        <>
            <button type="button" className="mon-plegar mon-plegar--izq" onClick={() => ajustar({ verIzq: !paneles.verIzq })} aria-expanded={paneles.verIzq} aria-label={paneles.verIzq ? "Plegar panel izquierdo" : "Desplegar panel izquierdo"} data-testid="plegar-izq">{paneles.verIzq ? "◂" : "▸"}</button>
            <button type="button" className="mon-plegar mon-plegar--der" onClick={() => ajustar({ verDer: !paneles.verDer })} aria-expanded={paneles.verDer} aria-label={paneles.verDer ? "Plegar panel derecho" : "Desplegar panel derecho"} data-testid="plegar-der">{paneles.verDer ? "▸" : "◂"}</button>
            {paneles.verIzq && <div className="mon-asa mon-asa--izq" {...asa("izq")} />}
            {paneles.verDer && <div className="mon-asa mon-asa--der" {...asa("der")} />}
          </>
        {op22 ? null : op20 ? <PanelMovil id="viento" namespace={op21 ? "op21" : undefined} titulo={op21 ? "Brújula de viento" : "Rosa de los vientos"}
          resumen={viento.insuficiente ? `${viento.referencia} · datos insuficientes` : `${viento.referencia} · desde ${compass(viento.desdeDeg!)} · ${viento.kmh!.toFixed(1)} km/h`}
          resumenCompacto={op21 ? (onExpand) => <RosaCompacta v={viento} onExpand={onExpand} /> : undefined}
          onExpandCompacto={op21 ? () => setRosa(true) : undefined}>
          {rosa}
        </PanelMovil> : !cierre && rosa}
        {op20 && !cierre && (layers.focos || layers.historicas || layers.goes) && <p className="op20-detecciones" data-testid="reconstruccion-op20">
          Reconstrucción visual de observaciones satelitales · marcas en su posición observada · {shown.length} detecciones FIRMS acumuladas
        </p>}
        {reduced && layers.particulas && (
          <p className="mon-reducido" data-testid="animacion-reducida">
            El sistema pide menos movimiento: el viento se dibuja detenido.{" "}
            <label><input type="checkbox" checked={animarSiempre} onChange={(e) => setAnimarSiempre(e.target.checked)} data-testid="animar-siempre" /> Animar de todos modos</label>
          </p>
        )}
        {abierta && (() => {
          const [tipo, id] = abierta.split(/:(.*)/);
          if (op22 && tipo === "ev" && id === EVENTO_CERO_OP22) {
            return <PanelMovil id="evento" namespace={op23 ? "op23" : "op22"} avoidCompass={op24} titulo="Acontecimiento 0 · Condiciones iniciales" eventId={EVENTO_CERO_OP22} tono={op23 ? "inicio" : "previo"} resumen="0/27 · Contexto inicial" onClose={() => setAbierta(null)}>
              {op24 && <p className="op24-event-clock" data-testid="evento-relojes"><b>Reloj actual:</b> {fmtChile(tMs)} · <b>Contexto inicial:</b> {fmtChile(CONTEXTO_DESDE)}</p>}
              <AcontecimientoCeroOP22 instant={CONTEXTO_DESDE} tempC={dmc?.tempC ?? null} rh={dmc?.rh ?? null} windKmh={dmc?.wind10Kmh ?? null} estado={dmc?.crit.estado ?? "gris"} cut={cutH6} />
            </PanelMovil>;
          }
          const ficha =
            tipo === "goes"
              ? fichaGoes(tMs, Number(id!.split(",")[0]), Number(id!.split(",")[1]))
              : tipo === "paso"
              ? fichaPaso(NARR, d, Number(id))
              : tipo === "det"
                ? fichaDeteccion(NARR, d, Number(id))
                : tipo === "estacion"
              ? fichaEstacion(NARR, st.nombre, st.codigo, tMs)
              : tipo === "ev"
                ? fichaEvento(op21 ? NARR_OP21 : NARR, d, id!, op21 ? SECUENCIA_OP21.todos.find((item) => item.id === id!) : undefined, op21 ? NUM_OP21.get(id!) : undefined)
                : (() => {
                    const x = describirCelda(NARR, places, id!, fuente, tMs);
                    return x && {
                      clave: abierta,
                      sobretitulo: id!.startsWith("V3-") ? "Celda experimental V3-01" : id!.startsWith("EXT") ? "Celda de la extensión descriptiva" : "Celda de la matriz académica",
                      titulo: x.id,
                      texto: [],
                      filas: [
                        { rotulo: "Hora histórica", valor: fmtChile(tMs) },
                        { rotulo: "Sector", valor: x.sector },
                        { rotulo: "Estado", valor: `${x.estado.toUpperCase()} · ${x.estadoTxt}` },
                        ...x.criterios.map((k) => ({ rotulo: k.txt.split(":")[0]!, valor: `${k.txt.split(":").slice(1).join(":").trim()} · ${k.ok === null ? "sin dato" : k.ok ? "cumple" : "no cumple"}` })),
                        { rotulo: "Fuente", valor: x.fuente },
                        { rotulo: "Cobertura", valor: x.cobertura },
                      ],
                    };
                  })();
          const g = tipo === "ev" && grupo?.includes(id!) ? grupo : null;
          const miembros = g?.map((x) => {
            const e = op21 ? SECUENCIA_OP21.todos.find((y) => y.id === x)! : NARR.eventos.find((y) => y.id === x)!;
            return { id: x, numero: NUM.get(x) ?? "", hora: e.t === null ? "sin hora" : fmtChile(evMs(e)), titulo: e.titulo, actual: x === id };
          });
          const k = g ? g.indexOf(id!) : tipo === "paso" ? PASOS.indexOf(Number(id)) : -1;
          const tarjeta = ficha ? <FichaCentral
              ficha={ficha}
              nav={
                g
                  ? { texto: `${k + 1} de ${g.length} en este marcador`, hayAnterior: k > 0, haySiguiente: k < g.length - 1 }
                  : tipo === "paso" && k >= 0
                    ? { texto: `hora ${k + 1} de ${PASOS.length} con detecciones`, hayAnterior: k > 0, haySiguiente: k < PASOS.length - 1 }
                    : undefined
              }
              onMover={moverFicha}
              miembros={miembros}
              onIr={irMiembro}
              onClose={() => { setAbierta(null); setGrupo(null); }}
              accion={tipo === "celda" ? { texto: "Ver la ficha completa en el panel derecho", onClick: () => { ajustar({ verDer: true }); setAbierta(null); requestAnimationFrame(() => document.querySelector("[data-testid=cell]")?.scrollIntoView({ block: "start" })); } } : undefined}
            /> : null;
          if (!tarjeta) return null;
          if (op21 && tipo === "ev") {
            const ev = SECUENCIA_OP21.todos.find((x) => x.id === id);
            const eventIndex = SECUENCIA_OP21.todos.findIndex((x) => x.id === id);
            const sameTimeIndex = ev?.t === null || !ev ? -1 : SECUENCIA_OP21.conHora.filter((x) => evMs(x) === evMs(ev)).findIndex((x) => x.id === id);
            const simultaneousCount = ev?.t === null || !ev ? 0 : SECUENCIA_OP21.conHora.filter((x) => evMs(x) === evMs(ev)).length;
            const momento = ev?.t === null || !ev ? "sin hora acreditada" : fmtChile(evMs(ev));
            const eventoPosterior = !!op24 && !!ev && ev.t !== null && evMs(ev) > tMs;
            const num = NUM_OP21.get(id!) ?? "—";
            const focused = ev?.t === null || !ev ? "Resultado posterior sin hora acreditada" : `${etapaActual.titulo} · acontecimiento ${eventIndex + 1} de ${SECUENCIA_OP21.todos.length}`;
            return <PanelMovil id="evento" namespace={op23 ? "op23" : op22 ? "op22" : "op21"} avoidCompass={op24} titulo="Acontecimiento" eventId={id} anchor={ev?.ancla} tono={tonoEventoOP21(ev)} resumen={`${num}/${SECUENCIA_OP21.todos.length} · ${ev?.titulo ?? "—"}`} onClose={() => { setAbierta(null); setGrupo(null); setRegistroAbierto(false); }}>
              <p className="op21-evento-relojes" data-testid="evento-relojes"><b>Reloj del reproductor:</b> {fmtChile(tMs)} · <b>hora de la fuente:</b> {momento}</p>
              {eventoPosterior && <p className="op24-event-future" data-testid="evento-futuro">Acontecimiento seleccionado posterior al reloj actual; se conserva como referencia y no indica que ya haya ocurrido.</p>}
              <p className="op21-progreso" data-testid="op21-progreso">{focused}{simultaneousCount > 1 ? ` · ${sameTimeIndex + 1} de ${simultaneousCount} del mismo instante (orden de navegación, no histórico)` : ""}</p>
              {registroAbierto && <section className="op21-registro" data-testid="op21-registro-lista" aria-label="Registro cronológico de acontecimientos">
                <h3>Registro cronológico · {SECUENCIA_OP21.todos.length} elementos</h3>
                <p>Los IDs ordenan la navegación cuando la hora coincide; no representan una secuencia histórica demostrada. Los resultados sin hora se ubican aparte.</p>
                <ol>
                  {SECUENCIA_OP21.todos.map((item, index) => {
                    const same = item.t === null ? [] : SECUENCIA_OP21.conHora.filter((x) => evMs(x) === evMs(item));
                    return <li key={item.id} className={item.id === id ? "is-active" : ""}>
                      <button type="button" onClick={() => selectOP21(item.id)} data-testid={`registro-${item.id}`}>
                        <b>{NUM_OP21.get(item.id) ?? `S${index + 1}`} · {item.t === null ? "sin hora acreditada" : fmtChile(evMs(item))}</b>
                        <span>{item.titulo}</span><small>{item.sector ?? "Ubicación no especificada"} · {item.fuente?.nombre ?? "Fuente no acreditada"}{same.length > 1 ? " · mismo instante" : ""}</small>
                      </button>
                    </li>;
                  })}
                </ol>
              </section>}
              <details className="op21-contexto" data-testid="contexto-temporal">
                <summary>Contexto de la etapa: {etapaActual.titulo}</summary>
                <p>{etapaActual.texto}</p>
              </details>
              {op22 ? <>{ficha && <ResumenAcontecimientoOP22 ficha={ficha} />}<details className="op22-evento__tecnico" data-testid="evento-ficha-completa"><summary>Registro y ficha técnica completa</summary>{tarjeta}</details></> : tarjeta}
            </PanelMovil>;
          }
          return tarjeta;
        })()}
        <div className="mon-map-top">
        {tMs >= FIN_DETECCIONES && <p className="mon-map-note" data-testid="sin-detecciones">Desde el 5 feb 21:00 (hora de Chile) <b>no hay serie de detecciones ni acontecimientos</b> en el dataset: solo continúa la meteorología. No significa que no hubiera calor.</p>}
        <div className="mon-map-hud" aria-hidden="true">
          <b data-testid="hud-activas">{nActive}</b> activas (últimas {activeH} h) · <b>{shown.length}</b> acumuladas {op19 ? "en el encuadre hasta la hora del reloj" : `(serie filtrada al encuadre: ${NARR.meta.firms.enEncuadre} de ${NARR.meta.firms.regionalEnVentana} regionales)`} · <b>{shownGrid}</b> dentro de la grilla{!op19 && ` · ${cob.fueraDelEncuadre} fuera del encuadre no se dibujan (ver «Cobertura de los focos»)`}
        </div>
        <p className="mon-map-note" data-testid="coverage-note">
          {op19
            ? <><b>La malla H6 cubre las 50 celdas VP.</b> El origen reportado queda al sur, en el sector Peñuelas–Las Tablas. Las casillas EXT sirven para ubicar observaciones.</>
            : <><b>La matriz de 50 celdas no cubre el foco principal.</b> {cob.alSurDeLaGrilla} de las {cob.dentroDelEncuadre} detecciones del encuadre quedan al sur de la grilla (Peñuelas y Las Tablas): el origen y los frentes del 2-feb están fuera de las celdas. Las casillas con trama (EXT) son una extensión descriptiva, no la matriz académica.</>}
        </p>
        </div>
      </main>

      <aside className="mon-right" aria-label="Condiciones y celda">
        <section data-testid="station">
          <h2>Estación DMC {st.codigo} · {st.nombre} <span className="mon-badge mon-badge--obs">OBSERVADO</span></h2>
          <button type="button" className="mon-chip" onClick={() => setAbierta("estacion")} data-testid="ver-estacion">Ver ficha de la estación</button>
          <dl className="mon-kv">
            <div><dt>Temperatura</dt><dd>{dmc?.tempC === null || dmc?.tempC === undefined ? "sin dato" : `${dmc.tempC.toFixed(1)} °C`}</dd></div>
            <div><dt>Humedad relativa</dt><dd>{dmc?.rh === null || dmc?.rh === undefined ? "sin dato" : `${dmc.rh} %`}</dd></div>
            <div><dt>Viento (prom. 10 min)</dt><dd>{dmc?.wind10Kmh === null || dmc?.wind10Kmh === undefined || wd === null ? "sin dato" : `${dmc.wind10Kmh.toFixed(1)} km/h · desde ${wd}° ${compass(wd)}`}</dd></div>
          </dl>
          <p className="mon-sub">30-30-30 en la estación (regla práctica, no probabilidad):</p>
          <ul className="mon-crit" data-testid="crit">
            <Check v={dmc?.crit.t ?? null} label="T ≥ 30 °C" />
            <Check v={dmc?.crit.rh ?? null} label="HR ≤ 30 %" />
            <Check v={dmc?.crit.v ?? null} label="Viento ≥ 30 km/h" />
          </ul>
          <p className="mon-sub" data-testid="era-station">
            <span className="mon-badge mon-badge--rep">REPROCESADO</span> Nodo ERA5 más cercano, fuera de cobertura ({eraNode.id}, a {Math.hypot((eraNode.lon - st.lon) * 93.3, (eraNode.lat - st.lat) * 111.13).toFixed(1)} km, 0,25°, sin interpolar; la estación queda fuera del recuadro de nodos), solo como contexto:{" "}
            {eraS === null || eraD === null ? "sin dato" : `${eraS.toFixed(1)} km/h desde ${Math.round(eraD)}° ${compass(eraD)}`}
            {eraG === null ? "" : ` · ráfaga ERA5 ${eraG.toFixed(0)} km/h`}. El DMC no registra ráfagas.
          </p>
        </section>

        <CellPanel narr={NARR} data={d} ext={ext} places={places} selected={selected} onSelect={seleccionar} tMs={tMs} shown={shown} cellIds={cellIds} fuente={fuente} onSeek={seek} origen={origen} />

        <details className="mon-fold" data-testid="fold-series">
          <summary>Serie horaria de la estación</summary>
          <SeriesChart data={d} title="Temperatura" unit="°C" obs={st.serie.tempC} step={step} domain={[10, 35]} threshold={{ value: 30, label: "30 °C" }} />
          <SeriesChart data={d} title="Humedad relativa" unit="%" obs={st.serie.rh} step={step} domain={[0, 100]} threshold={{ value: 30, label: "30 %" }} />
          <SeriesChart
            data={d}
            title="Viento"
            unit="km/h"
            obs={st.serie.windKmh}
            compare={d.era5.nodos[0]!.windKmh}
            refLabel={`ERA5 nodo ${d.era5.nodos[0]!.id} (reprocesado)`}
            step={step}
            domain={[0, 40]}
            threshold={{ value: 30, label: "30 km/h" }}
          />
        </details>

        <section data-testid="chronology">
          <h2>Cronología <span className="mon-note mon-note--inline">clic para ir y ver la ficha</span></h2>
          <p className="mon-note">Solo se presentan como <b>confirmadas</b> las del dataset V2.5 de Reserve A (GOES, primer paso S-NPP, CONAF, perímetro, daños). El resto es <b>borrador</b>; los hitos de prensa son fuente secundaria y no se confirman. Lo pendiente no tiene hora ni se dibuja.</p>
          <ol className="mon-chron">
            {[...NARR.eventos].sort((a, b) => (a.t === null ? 1 : b.t === null ? -1 : evMs(a) - evMs(b) || a.id.localeCompare(b.id))).map((ev) => {
              const bd = evBadge(ev);
              return (
                <li key={ev.id} className={`mon-chron__i${selEvent === ev.id ? " is-on" : ""}${ev.t && evMs(ev) <= tMs ? " is-past" : ""}`} data-testid={`ev-${ev.id}`}>
                  <button type="button" className="mon-chron__b" onClick={() => { if (ev.t) seek(evMs(ev)); abrirEvento(ev.id); }}>
                    <span className="mon-chron__n">{NUM.get(ev.id)}</span>
                    <span className={`mon-badge mon-badge--${bd.cls}`}>{bd.txt}</span>
                    <b>{ev.titulo}</b>
                    <small>{ev.t ? `${fmtChile(evMs(ev))} (${fmtUTC(evMs(ev)).slice(-9)})` : ev.evidencia === "pendiente-investigador" ? "sin hora · pendiente" : "posterior al evento · sin hora"}</small>
                  </button>
                </li>
              );
            })}
          </ol>
          <details>
            <summary>Otras referencias reportadas</summary>
            {d.eventos.filter((e) => e.id === "t0-ref").map((ev) => (
              <p key={ev.id} className="mon-ev">
                <span className="mon-badge mon-badge--rep">REPORTADO</span> {ev.etiqueta}: {fmtChile(parseT(ev.desde))} ({fmtUTC(parseT(ev.desde)).slice(-9)})
                <small className="mon-note">{ev.fuente}</small>
              </p>
            ))}
          </details>
        </section>
      </aside>

      <footer className="mon-bottom">
        <div
          className="mon-asa-abajo"
          role="separator"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-label="Altura del panel temporal"
          aria-valuenow={paneles.abajo}
          data-testid="asa-abajo"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            ajustar({ abajo: window.innerHeight - e.clientY, plegado: false });
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            e.stopPropagation();
            ajustar({ abajo: paneles.abajo + (e.key === "ArrowUp" ? 24 : -24), plegado: false });
          }}
        />
        <Timeline data={d} narr={op21 ? NARR_OP21 : NARR} ext={ext} places={places} tMs={tMs} playing={playing} speed={speed} selectedEvent={selEvent} serie={serieRef} serieLabel={`${celdaRef ?? "—"} · ${fuente === "dmc" ? "DMC" : fuente === "era5" ? "ERA5" : "ERA5-Land"}`} plegado={plegado} onTogglePlegado={() => ajustar({ plegado: !paneles.plegado })} onRestablecer={op23 ? restablecerDefensa : restablecer} op23Reset={op23} onSeek={seek} onScrubbing={scrubbing} onReset={reiniciar} onPlay={togglePlay} onSpeed={cambiarVelocidad} mult={mult} onMult={(m) => { cambiarVelocidad(NARRACION); setMult(m); if (avance === "cinco") setAvance("manual"); }} onOpenEvent={abrirEvento} onOpenPaso={(ms) => setAbierta(`paso:${ms}`)} ampliada={ampliada} onAmpliada={setAmpliada}
          soloObservaciones={op20} factorDemo={programa && "factor" in programa.plan ? programa.plan.factor : undefined}
          demo5={op21 ? { active: guiado || !!programa, onToggle: () => {
            if (guiado || programa) {
              invalidar();
              setGuiado(false);
              setAvance("manual");
              setParada(null);
              setPlaying(false);
            } else {
              cambiarAvance("cinco");
            }
          } } : undefined}
          op21Events={op21 ? { stage: etapaActual, pending: colaEventos.length, total: SECUENCIA_OP21.todos.length, openRegister: abrirRegistro, reviewQueue: revisarCola, hideQueue: op22 } : undefined}
          navegacion={op20 ? { anterior: op22 ? navPrevOP22 : !guiado || op21 ? (op21 && selEvent ? SECUENCIA_OP21.todos.findIndex((event) => event.id === selEvent) > 0 : !!prevEvent(op21 ? NARR_OP21 : NARR, tMs)) : lista.some((p) => p.t < tMs), siguiente: op22 ? navNextOP22 : !guiado || op21 ? (op21 && selEvent ? SECUENCIA_OP21.todos.findIndex((event) => event.id === selEvent) < SECUENCIA_OP21.todos.length - 1 : !!nextEvent(op21 ? NARR_OP21 : NARR, tMs)) : tMs < NARRACION_HASTA, mover: goEvent } : undefined} />
        {demoCompleta && <p className="op20-demo-fin" role="status">{op21 ? "Demostración de cinco minutos completa" : "Recorrido cronometrado completo"} <button type="button" className="mon-btn" onClick={verCierre} data-testid="demo-impacto-final">Ver impacto documentado</button></p>}
        <p className="mon-disc" data-testid="disclaimer">
          Reproducción descriptiva de datos históricos (meteorología de 288 h, del 25 ene 21:00 al 6 feb 20:00 hora de Chile; detecciones y acontecimientos del 30 ene 21:00 al 5 feb 21:00). No muestra probabilidades ni predicciones. Las partículas de viento visualizan el reanálisis y no son una simulación de propagación.
          Hora de Chile: {fmtChile(tMs)}.
        </p>
      </footer>

      {start && (
        <div className="mon-start" role="dialog" aria-label="Inicio de la demostración" data-testid="start">
          <div>
            <h2>Monitor territorial histórico · febrero de 2024</h2>
            <p>Reproducción descriptiva de datos históricos. No es tiempo real ni una predicción.</p>
            <button type="button" className="mon-btn mon-btn--primary" data-testid="start-fs" onClick={() => { toggleFs(); setStart(false); if (auto) setPlaying(true); }}>
              ⛶ Entrar en pantalla completa{auto ? " y reproducir" : ""}
            </button>
            <button type="button" className="mon-btn" data-testid="start-skip" onClick={() => { setStart(false); if (auto) setPlaying(true); }}>Continuar sin pantalla completa</button>
          </div>
        </div>
      )}

      {version && (
        <div className="mon-version-caja" role="dialog" aria-label="Versión" data-testid="version-caja">
          <p><b>Monitor territorial histórico · {op19 ? "OP19" : "OP14"}</b></p>
          <p>SHA compilado: <code data-testid="version-sha">{SHA}</code></p>
          <p>Datos: narrativa V2.5 sellada · meteorología de 288 h (V3-01) · impacto (Frente E).</p>
          <button type="button" className="mon-btn" onClick={() => setVersion(false)}>Cerrar</button>
        </div>
      )}

      {impacto && <ImpactoPanel tMs={tMs} onClose={() => setImpacto(false)} />}

      {help && (
        <div className="mon-help" role="dialog" aria-label="Ayuda" onClick={() => setHelp(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <h2>Atajos</h2>
            <ul>
              <li><kbd>Espacio</kbd> o <kbd>K</kbd> reproducir / pausar · <kbd>Inicio</kbd> <kbd>Fin</kbd> ir a los extremos</li>
              <li>Línea temporal: clic o arrastre (ratón o dedo) en cualquier punto de las capas</li>
              <li><kbd>←</kbd> <kbd>→</kbd> ±1 hora (con <kbd>Shift</kbd> ±6 h)</li>
              <li><kbd>[</kbd> <kbd>]</kbd> velocidad · ×1 a ×4 aceleran la narración</li>
              <li>Línea temporal: <kbd>Ctrl</kbd> + rueda para acercar o alejar</li>
              <li><kbd>,</kbd> <kbd>.</kbd> acontecimiento anterior / siguiente</li>
              <li>Ritmo «narración de 5 min»: de 48 h antes del inicio reportado a la adquisición del perímetro final (unas 120 h) en 300 s, a ritmo variable</li>
              <li>Recorrido guiado: se detiene en {lista.length} momentos. «Demostración de 5 min exactos» incluye las pausas y deja 30 s para el cierre. En una pausa, <kbd>←</kbd> <kbd>→</kbd> recorren el grupo; sus acontecimientos son cercanos en el tiempo (hasta 51 minutos), no necesariamente simultáneos</li>
              <li>Máximo de detecciones (3 feb 02:56 Chile) y máximo de potencia radiativa sumada por pasada (3 feb 15:19 Chile) son métricas distintas</li>
              <li data-testid="ayuda-licencia">{LICENCIA_GOES} Interruptor: capa «Píxeles térmicos GOES-16» o «Mostrar GOES-16» en el recorrido.</li>
              <li>Panel temporal: arrastra su borde superior (o flechas ↑ ↓ sobre él) para cambiar la altura</li>
              <li>Interfaces anteriores, como antecedentes (no son este monitor): <a href="/operaciones/">operaciones</a>, <a href="/dashboard/">dashboard del modelo</a>, <a href="/evidencias/">evidencias</a></li>
              <li>En la línea temporal: <kbd>←</kbd> <kbd>→</kbd> ±15 min, <kbd>Inicio</kbd> <kbd>Fin</kbd>; los marcadores se alcanzan con <kbd>Tab</kbd></li>
              <li><kbd>F</kbd> pantalla completa · <kbd>?</kbd> ayuda</li>
              <li>Rueda del ratón: zoom · arrastrar: mover · clic: seleccionar celda</li>
            </ul>
            <button type="button" className="mon-btn" onClick={() => setHelp(false)}>Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}
