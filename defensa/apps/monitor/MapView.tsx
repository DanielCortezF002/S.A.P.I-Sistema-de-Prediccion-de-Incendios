"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { assign } from "../../shared/geo/geo-core.ts";
import {
  HOUR, cellCounts, compass, countBand, extCounts, fitView, frpBand, hitsUpTo, parseT, project, riskCells, southSectorBox, stepAt, timebase, unproject, windAt, windUV,
} from "./model.ts";
import type { BBox } from "../../shared/geo/geo-core.ts";
import type { ExtensionIndex, MonitorData, View } from "./model.ts";
import { ESTADO_COLOR } from "./semaforo.ts";
import { EXPERIMENTAL } from "./experimental.ts";
import type { DescripcionCelda } from "./territorio.ts";
import { PERIMETRO_DESDE, envolventesEn, goesAnteriores, goesEn } from "./evolucion.ts";
import type { Estado } from "./semaforo.ts";
import { DANO_EMSN188, annotationAlpha } from "./narrative.ts";
import type { NarrEvent } from "./narrative.ts";
import { rankColor } from "./op19.ts";
import type { CutH6 } from "./op19.ts";

export interface Layers {
  matriz: boolean;
  extension: boolean;
  focos: boolean;
  flechas: boolean;
  particulas: boolean;
  estacion: boolean;
  lugares: boolean;
  /** Detecciones anteriores a la ventana de vigencia (tenues). `focos` = detecciones activas. */
  historicas: boolean;
  /** Perímetro final EMSR715 (posterior al evento, sin dimensión temporal). */
  perimetro: boolean;
  /** Puntos de daño EMSN188 (evaluación posterior al evento). */
  afectacion: boolean;
  /** Anotaciones narrativas (borrador hasta que el investigador confirme). */
  anotaciones: boolean;
  /** Registro CONAF Las Tablas: capa retrospectiva sin hora. */
  conaf: boolean;
  /** Semáforo meteorológico por celda (V3). Encendido, reemplaza el relleno por conteo de detecciones. */
  semaforo: boolean;
  /** Matriz territorial experimental V3-01: se dibuja con trama y borde discontinuo. */
  experimental: boolean;
  /** Píxeles térmicos GOES-16 de la última hora. */
  goes: boolean;
  /** Envolventes de detecciones por grupo y hora (no son área quemada). */
  envolventes: boolean;
}

export interface MapAnnotation {
  ev: NarrEvent;
  confirmado: boolean;
}

export interface MapViewProps {
  data: MonitorData;
  ext: ExtensionIndex;
  tMs: number;
  /** Horas de la ventana para el color de la matriz (0 = toda la ventana). */
  cellWindowH: number;
  layers: Layers;
  h6?: CutH6 | null;
  cierreOp19?: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Horas de viento por segundo real con que avanzan las partículas. */
  windRate: number;
  reducedMotion: boolean;
  /** Vigencia (horas) de una detección «activa». */
  activeH: number;
  /** Anillos del perímetro final (lon,lat planos) o null si aún no se cargó. */
  perim: number[][] | null;
  /** Puntos de daño (lon,lat,grado planos) o null si aún no se cargó. */
  damage: number[] | null;
  annotations: MapAnnotation[];
  /** Punto del registro CONAF Las Tablas (sin hora). */
  conafPoint: [number, number] | null;
  /** Estado del semáforo por celda en el instante actual (una sola fuente). */
  sem: Map<string, { estado: Estado; n: number }> | null;
  /** Estado del semáforo en la matriz experimental (solo si la capa está encendida). */
  semExp: Map<string, { estado: Estado; n: number }> | null;
  /** Viento de la estación en el instante: la misma lectura que muestra la rosa. */
  estacionViento: { kmh: number | null; desdeDeg: number | null };
  /** Descripción de una celda para el tooltip. */
  describir: (id: string) => DescripcionCelda | null;
  /** Si la persona mueve o cambia el encuadre, se suspende el seguimiento automático. */
  onManualExplore?: () => void;
  /** Petición de centrar el mapa (búsqueda); `n` cambia con cada una. */
  irA: { n: number; box: BBox } | null;
  /** Nombre corto de la fuente elegida. */
  fuenteCorta: string;
  /** Escala del texto del mapa (control explícito de tamaño). */
  escalaTexto: number;
  /** Abre la ficha de un acontecimiento o de la estación. */
  onEvento: (id: string) => void;
  onEstacion: () => void;
  onDeteccion: (indice: number) => void;
  /** Con una ficha abierta no se muestra el tooltip: la información no se duplica. */
  fichaAbierta: boolean;
  /** Condición única de la estación: si existe, no se tiñe ninguna celda con ella. */
  semComun: { estado: Estado; n: number } | null;
  /** Encuadre pedido por el recorrido guiado; solo se mueve cuando cambia `id`. */
  camara: { id: string; vista: "general" | "origen" | "cierre" | "punto" | "caja"; punto?: [number, number] | null; caja?: readonly [number, number, number, number] } | null;
  resetView?: number;
  preserveViewOnResize?: boolean;
  eventFocus?: { id: string; point: [number, number] | null } | null;
  op20?: boolean;
  op21?: boolean;
  op23?: boolean;
  op24?: boolean;
  selectedAnnotationId?: string | null;
  compassOverlay?: ReactNode;
  /** Reloj detenido en una pausa: las detecciones recién llegadas se ven completas, sin transición de entrada. */
  pleno: boolean;
  /** Hora de la pasada que se destaca (momento crítico). */
  destacar: number | null;
  onGoes: (lon: number, lat: number) => void;
  /** Cierre: la matriz pasa a segundo plano para dejar ver el impacto. */
  atenuar: boolean;
  /** Recorrido guiado: sin rótulos secundarios del viento, que chocan en pantallas pequeñas. */
  sobrio: boolean;
}

interface Feat {
  kind: string;
  name?: string;
  place?: string;
  c: [number, number][];
}

// Paleta: grafito + grises; ámbar/naranja/rojo solo para prioridad. Sin azules.
const C = {
  sea: "#0B0C0E",
  urban: "#25282d",
  road: "#464b53",
  roadMajor: "#6a707a",
  water: "#4A4E55",
  coast: "#A2A8B0",
  cell: "#6A6F77",
  amber: "#F2B134",
  orange: "#E8702A",
  red: "#D6372F",
  text: "#E9EAEC",
};
/** Potencia radiativa observada (FRP): baja, media, alta. No es riesgo ni predicción. */
export const FRP_COLOR = ["#F2D13A", "#F2D13A", "#FF8A1F", "#E8342A"] as const;
const TOP_INSET = 124;
const BOTTOM_INSET = 46;
const BAND = [C.amber, C.amber, C.orange, C.red] as const;
const BAND_FILL = ["rgba(0,0,0,0)", "rgba(242,177,52,0.26)", "rgba(232,112,42,0.40)", "rgba(214,55,47,0.55)"] as const;

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

let hatchPattern: CanvasPattern | null = null;
/** Trama diagonal tenue que marca la zona de viento extendido. */
function hatch(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  if (hatchPattern) return hatchPattern;
  const c = document.createElement("canvas");
  c.width = 10;
  c.height = 10;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(190,195,202,0.16)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, 10);
  g.lineTo(10, 0);
  g.stroke();
  hatchPattern = ctx.createPattern(c, "repeat");
  return hatchPattern ?? "rgba(190,195,202,0.05)";
}

const bandHatch = new Map<string, CanvasPattern | null>();
/** Trama diagonal de color: así la extensión descriptiva no se confunde con las celdas rellenas de la matriz. */
function colorHatch(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | string {
  if (!bandHatch.has(color)) {
    const c = document.createElement("canvas");
    c.width = 8;
    c.height = 8;
    const g = c.getContext("2d")!;
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-1, 9);
    g.lineTo(9, -1);
    g.moveTo(-1, 1);
    g.lineTo(1, -1);
    g.moveTo(7, 9);
    g.lineTo(9, 7);
    g.stroke();
    bandHatch.set(color, ctx.createPattern(c, "repeat"));
  }
  return bandHatch.get(color) ?? color;
}

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, toDeg: number, len: number, width: number, color: string) {
  const a = (toDeg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const x2 = x + dx * len;
  const y2 = y + dy * len;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x - dx * len * 0.5, y - dy * len * 0.5);
  ctx.lineTo(x2 - dx * len * 0.5, y2 - dy * len * 0.5);
  ctx.stroke();
  const hx = x2 - dx * len * 0.5;
  const hy = y2 - dy * len * 0.5;
  const s = Math.max(4, len * 0.28);
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx - dx * s - dy * s * 0.6, hy - dy * s + dx * s * 0.6);
  ctx.lineTo(hx - dx * s + dy * s * 0.6, hy - dy * s - dx * s * 0.6);
  ctx.closePath();
  ctx.fill();
}

export function MapView(p: MapViewProps) {
  const { data, tMs, layers } = p;
  const wrap = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const trailRef = useRef<HTMLCanvasElement>(null);
  const vecRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View | null>(null);
  const [feats, setFeats] = useState<Feat[] | null>(null);
  const [baseState, setBaseState] = useState<"cargando" | "listo" | "error">("cargando");
  const [hover, setHover] = useState<string | null>(null);
  const [raton, setRaton] = useState({ x: 0, y: 0 });
  const cells = useMemo(() => riskCells(data), [data]);
  const tb = useMemo(() => timebase(data), [data]);
  const frame = data.grid.frame;
  const gridBox = useMemo<[number, number, number, number]>(() => {
    const w = Math.min(...cells.map((c) => c.bbox[0]));
    const s = Math.min(...cells.map((c) => c.bbox[1]));
    const e = Math.max(...cells.map((c) => c.bbox[2]));
    const n = Math.max(...cells.map((c) => c.bbox[3]));
    return [w, s, e, n];
  }, [cells]);

  const wideBox = useMemo<[number, number, number, number]>(
    () => [Math.max(frame[0], gridBox[0] - 0.09), frame[1], Math.min(frame[2], gridBox[2] + 0.03), Math.min(frame[3], gridBox[3] + 0.04)],
    [frame, gridBox],
  );
  const h6 = useMemo(() => {
    if (!p.h6) return null;
    const ranks = [...new Set(p.h6.rows.map((row) => row.display_rank))];
    return new Map(p.h6.rows.map(({ cell_id, display_rank }) => [cell_id, {
      label: `R${display_rank}`, color: rankColor(display_rank, ranks),
    }]));
  }, [p.h6]);

  // Estado mutable leído por el bucle de animación.
  const live = useRef({ ...p, h6, view: null as View | null, size });
  useEffect(() => {
    live.current = { ...p, h6, view, size };
  });
  const hoverRef = useRef<string | null>(null);
  const particles = useRef<{ lon: number; lat: number; age: number; px: number; py: number }[]>([]);
  const readyRef = useRef(false);
  /** Presencia visual (0..1) del relleno de cada celda: suaviza el cambio de color, no cambia ningún conteo. */
  const presence = useRef(new Map<string, number>());
  /** Color mostrado (r,g,b) por celda del semáforo: transición cromática suave hacia el estado vigente. */
  const semColor = useRef(new Map<string, [number, number, number]>());
  /** Opacidad mostrada de cada píxel GOES (transición en tiempo real). */
  const goesAlfa = useRef(new Map<string, { lon: number; lat: number; a: number; meta: number }>());
  /** Rectángulos de las tarjetas de anotación y desplazamiento que la persona les haya dado. */
  const rects = useRef<{ id: string; x: number; y: number; w: number; h: number }[]>([]);
  const desplaz = useRef(new Map<string, { dx: number; dy: number }>());
  const enAnot = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  /** Capa estática (perímetro y daños): se redibuja solo al cambiar la vista. */
  const staticCache = useRef<{ key: string; cv: HTMLCanvasElement | null }>({ key: "", cv: null });

  // Cartografía base local (sin red externa).
  useEffect(() => {
    let alive = true;
    fetch("/cartografia/valparaiso-osm.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((g: { features: { properties: Record<string, string>; geometry: { type: string; coordinates: unknown } }[] }) => {
        if (!alive) return;
        const out: Feat[] = g.features.map((f) => ({
          kind: f.properties.kind ?? "",
          name: f.properties.name,
          place: f.properties.place,
          c: f.geometry.type === "Point" ? [f.geometry.coordinates as [number, number]] : (f.geometry.coordinates as [number, number][]),
        }));
        setFeats(out);
        setBaseState("listo");
      })
      .catch(() => alive && setBaseState("error"));
    return () => {
      alive = false;
    };
  }, []);

  // Tamaño del contenedor.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(200, Math.round(r.width)), h: Math.max(200, Math.round(r.height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Vista inicial: encuadra la grilla con margen; se recalcula al cambiar el tamaño si el usuario no la movió.
  const moved = useRef(false);
  const initializedView = useRef(false);
  useEffect(() => {
    if (p.preserveViewOnResize && initializedView.current) return;
    if (!moved.current) {
      setView(fitView(wideBox, size.w, size.h, 30, TOP_INSET, BOTTOM_INSET));
      if (p.preserveViewOnResize) {
        initializedView.current = true;
        moved.current = true;
      }
    }
  }, [size, wideBox, p.preserveViewOnResize]);

  useEffect(() => {
    if (!p.resetView) return;
    const rect = wrap.current?.getBoundingClientRect();
    const v = fitView(wideBox, rect?.width ?? size.w, rect?.height ?? size.h, 30, TOP_INSET, BOTTOM_INSET);
    moved.current = true;
    live.current.view = v;
    setView(v);
  }, [p.resetView, wideBox]);

  // Búsqueda: centra la vista en la celda o el lugar pedido.
  const pedido = p.irA;
  useEffect(() => {
    if (!pedido) return;
    const el = wrap.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    moved.current = true;
    const v = fitView(pedido.box, r.width, r.height, 120, 40, 40);
    const raf = requestAnimationFrame(() => setView({ ...v, ppd: Math.min(v.ppd, 12000) }));
    return () => cancelAnimationFrame(raf);
  }, [pedido]);

  // Límites: el centro no sale de la matriz (ampliada al sur, donde está el origen) y el zoom queda acotado, de modo
  // que el territorio estudiado nunca desaparece de la pantalla.
  const acotar = (v: View): View => {
    const minPpd = fitView(wideBox, size.w, size.h, 30, TOP_INSET, BOTTOM_INSET).ppd * 0.8;
    return {
      lon: Math.max(gridBox[0], Math.min(gridBox[2], v.lon)),
      lat: Math.max(gridBox[1] - 0.09, Math.min(gridBox[3], v.lat)),
      ppd: Math.max(minPpd, Math.min(9000, v.ppd)),
    };
  };

  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  useEffect(() => {
    for (const r of [baseRef, trailRef, vecRef]) {
      const c = r.current;
      if (!c) continue;
      c.width = Math.round(size.w * dpr);
      c.height = Math.round(size.h * dpr);
      c.style.width = `${size.w}px`;
      c.style.height = `${size.h}px`;
    }
  }, [size, dpr]);

  // Capa base (se redibuja solo al cambiar vista/tamaño/capas de lugares).
  useEffect(() => {
    const c = baseRef.current;
    if (!c || !view) return;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.sea;
    ctx.fillRect(0, 0, size.w, size.h);
    if (!feats) return;
    const P = (lon: number, lat: number) => project(view, size.w, size.h, lon, lat);
    const draw = (kind: string, stroke: string, lw: number, fill?: string, filter?: (f: Feat) => boolean) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineJoin = "round";
      for (const f of feats) {
        if (f.kind !== kind || (filter && !filter(f)) || f.c.length < 2) continue;
        ctx.beginPath();
        f.c.forEach(([lon, lat], i) => {
          const [x, y] = P(lon, lat);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        const closed = f.c[0]![0] === f.c[f.c.length - 1]![0] && f.c[0]![1] === f.c[f.c.length - 1]![1];
        if (fill && closed) {
          ctx.fillStyle = fill;
          ctx.fill();
        }
        if (stroke) ctx.stroke();
      }
    };
    draw("urban", "rgba(70,74,82,0.5)", 0.6, C.urban);
    draw("water", C.water, 0.8, "#101114");
    const z = view.ppd;
    draw("road", C.road, z > 2500 ? 1.1 : 0.6);
    draw("coastline", C.coast, 1.6);
    if (layers.lugares) {
      ctx.font = "600 11px system-ui, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      for (const f of feats) {
        if (f.kind !== "place" || !f.name) continue;
        if (f.place !== "city" && f.place !== "town" && z < 1900) continue;
        const [x, y] = P(f.c[0]![0], f.c[0]![1]);
        if (x < 0 || y < 0 || x > size.w || y > size.h) continue;
        ctx.fillStyle = "rgba(233,234,236,0.78)";
        ctx.strokeStyle = "rgba(0,0,0,0.85)";
        ctx.lineWidth = 3;
        ctx.strokeText(f.name, x, y);
        ctx.fillText(f.name, x, y);
      }
    }
  }, [feats, view, size, dpr, layers.lugares]);

  // Al mover la vista se borran las estelas dibujadas, pero las partículas siguen donde estaban (geográficamente).
  useEffect(() => {
    const c = trailRef.current;
    if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
  }, [view, size, layers.particulas]);

  // Bucle de animación: partículas (con estela) y capa vectorial.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const L = live.current;
      const v = L.view;
      if (!v) return;
      const { w, h } = L.size;
      const step = stepAt(tb, L.tMs);
      const tctx = trailRef.current?.getContext("2d");
      const vctx = vecRef.current?.getContext("2d");
      if (!tctx || !vctx) return;
      const D = Math.min(2, window.devicePixelRatio || 1);

      // ---- Partículas: campo ESTIMADO (interpolación de 4 nodos ERA5) solo dentro de su recuadro y de lo visible.
      tctx.setTransform(D, 0, 0, D, 0, 0);
      tctx.globalCompositeOperation = "destination-out";
      tctx.fillStyle = "rgba(0,0,0,0.12)";
      tctx.fillRect(0, 0, w, h);
      tctx.globalCompositeOperation = "source-over";
      let vistas = 0;
      if (L.layers.particulas) {
        const box = L.data.meta.convenciones.recuadroNodosERA5;
        const [lonA, latA] = unproject(v, w, h, 0, h);
        const [lonB, latB] = unproject(v, w, h, w, 0);
        const w0 = Math.max(box.oeste, lonA), e0 = Math.min(box.este, lonB), s0 = Math.max(box.sur, latA), n0 = Math.min(box.norte, latB);
        if (e0 > w0 && n0 > s0) {
          const [px0, py1] = project(v, w, h, w0, s0);
          const [px1, py0] = project(v, w, h, e0, n0);
          // La cantidad depende del área visible con cobertura, no del zoom geográfico.
          const N = Math.round(Math.max(60, Math.min(900, ((px1 - px0) * (py1 - py0)) / 1400)));
          const ps = particles.current;
          const nace = () => ({ lon: w0 + Math.random() * (e0 - w0), lat: s0 + Math.random() * (n0 - s0), age: Math.floor(Math.random() * 90), px: 0, py: 0 });
          while (ps.length < N) ps.push(nace());
          ps.length = N;
          const trazo = new Path2D();
          for (const q of ps) {
            if (q.lon < w0 || q.lon > e0 || q.lat < s0 || q.lat > n0 || q.age > 110) Object.assign(q, nace(), { age: 0 });
            const ws = windAt(L.data.era5.nodos, step, q.lon, q.lat);
            if (!ws) continue;
            const { u, v: vv } = windUV(ws.speedKmh, ws.dirFrom);
            const mag = Math.hypot(u, vv) || 1;
            // Velocidad en pantalla proporcional al viento (ilustrativa), igual a cualquier zoom y velocidad de reloj.
            const pxs = 14 + ws.speedKmh * 3;
            const dx = (u / mag), dy = -(vv / mag);
            const [x, y] = project(v, w, h, q.lon, q.lat);
            const mueve = L.reducedMotion ? 0 : pxs * dt;
            const largo = 5 + Math.min(16, ws.speedKmh * 0.6);
            trazo.moveTo(x - dx * largo, y - dy * largo);
            trazo.lineTo(x, y);
            if (mueve) {
              const [lon2, lat2] = unproject(v, w, h, x + dx * mueve, y + dy * mueve);
              q.lon = lon2;
              q.lat = lat2;
              q.age++;
            }
            vistas++;
          }
          tctx.lineWidth = 1.4;
          tctx.lineCap = "round";
          tctx.strokeStyle = "rgba(186,240,248,0.62)";
          tctx.stroke(trazo);
        }
      }
      if (wrap.current && wrap.current.dataset.particulas !== String(vistas)) wrap.current.dataset.particulas = String(vistas);

      // ---- Capa vectorial
      vctx.setTransform(D, 0, 0, D, 0, 0);
      vctx.clearRect(0, 0, w, h);
      const P = (lon: number, lat: number) => project(v, w, h, lon, lat);

      const posterior = L.tMs >= PERIMETRO_DESDE;
      if (posterior && ((L.layers.perimetro && L.perim) || (L.layers.afectacion && L.damage))) {
        const sc = staticCache.current;
        const key = `${v.lon}|${v.lat}|${v.ppd}|${w}|${h}|${L.layers.perimetro}|${L.layers.afectacion}|${L.perim?.length}|${L.damage?.length}|${L.cierreOp19 ?? false}`;
        if (sc.key !== key) {
          const cv = sc.cv ?? document.createElement("canvas");
          cv.width = Math.round(w * D);
          cv.height = Math.round(h * D);
          const c2 = cv.getContext("2d")!;
          c2.setTransform(D, 0, 0, D, 0, 0);
          c2.clearRect(0, 0, w, h);
          if (L.layers.perimetro && L.perim) {
            c2.beginPath();
            for (const ring of L.perim) {
              for (let k = 0; k + 1 < ring.length; k += 2) {
                const [px, py] = project(v, w, h, ring[k]!, ring[k + 1]!);
                if (k === 0) c2.moveTo(px, py);
                else c2.lineTo(px, py);
              }
              c2.closePath();
            }
            c2.fillStyle = L.op20 ? "rgba(103,15,34,0.63)" : L.cierreOp19 ? "rgba(226,50,54,0.34)" : "rgba(214,55,47,0.20)";
            c2.fill();
            c2.strokeStyle = L.op20 ? "#9f2942" : L.cierreOp19 ? "#ff4e57" : "rgba(214,55,47,0.75)";
            c2.lineWidth = L.op20 ? 2.2 : L.cierreOp19 ? 1.45 : 0.8;
            c2.stroke();
          }
          if (L.layers.afectacion && L.damage) {
            for (const grado of [1, 2, 3]) for (let k = 0; k + 2 < L.damage.length; k += 3) {
              const g = L.damage[k + 2]!;
              if (g !== grado) continue;
              const [px, py] = project(v, w, h, L.damage[k]!, L.damage[k + 1]!);
              if (px < -4 || py < -4 || px > w + 4 || py > h + 4) continue;
              c2.fillStyle = DANO_EMSN188.find((x) => x.codigo === g)?.color ?? "#9a9fa6";
              c2.fillRect(px - 1.2, py - 1.2, 2.4, 2.4);
            }
          }
          sc.cv = cv;
          sc.key = key;
        }
        if (sc.cv) vctx.drawImage(sc.cv, 0, 0, w, h);
      }

      const semOn = L.layers.semaforo && !!L.sem && !L.semComun;
      if (semOn && !L.layers.experimental) {
        vctx.textAlign = "center";
        const all = [...cells.map((c) => ({ id: c.cell_id, bbox: c.bbox, ext: false })), ...L.ext.cells.map((c) => ({ id: c.id, bbox: c.bbox, ext: true }))];
        for (const c of all) {
          const s = L.sem!.get(c.id);
          if (!s) continue;
          const to = rgb(ESTADO_COLOR[s.estado]);
          const cur = semColor.current.get(c.id) ?? to;
          const k = L.reducedMotion ? 1 : Math.min(1, dt * 1.6);
          const col: [number, number, number] = [cur[0] + (to[0] - cur[0]) * k, cur[1] + (to[1] - cur[1]) * k, cur[2] + (to[2] - cur[2]) * k];
          semColor.current.set(c.id, col);
          const [x0, y1] = P(c.bbox[0], c.bbox[1]);
          const [x1, y0] = P(c.bbox[2], c.bbox[3]);
          const rgbs = `${Math.round(col[0])},${Math.round(col[1])},${Math.round(col[2])}`;
          vctx.fillStyle = `rgba(${rgbs},${s.estado === "gris" ? 0.22 : 0.36})`;
          vctx.fillRect(x0, y0, x1 - x0, y1 - y0);
          vctx.strokeStyle = `rgba(${rgbs},0.95)`;
          vctx.lineWidth = 1;
          if (c.ext) vctx.setLineDash([6, 4]);
          vctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
          vctx.setLineDash([]);
          // El número acompaña al color: el estado se lee sin depender de distinguir tonos.
          if (x1 - x0 > 34) {
            const t = s.estado === "gris" ? "s/d" : `${s.n}/3`;
            vctx.font = "700 11px system-ui, Segoe UI, sans-serif";
            vctx.strokeStyle = "rgba(0,0,0,0.85)";
            vctx.lineWidth = 3;
            vctx.strokeText(t, (x0 + x1) / 2, y1 - 6);
            vctx.fillStyle = "#FFFFFF";
            vctx.fillText(t, (x0 + x1) / 2, y1 - 6);
          }
          if (L.selected === c.id) {
            vctx.strokeStyle = "#FFFFFF";
            vctx.lineWidth = 2.5;
            vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
          }
        }
      }

      if (L.layers.experimental) {
        vctx.textAlign = "center";
        for (const c of EXPERIMENTAL.celdas) {
          const [x0, y1] = P(c.bbox[0], c.bbox[1]);
          const [x1, y0] = P(c.bbox[2], c.bbox[3]);
          if (x1 < 0 || y1 < 0 || x0 > w || y0 > h) continue;
          const s = semOn ? L.semExp?.get(c.id) : undefined;
          // Sin semáforo, el relleno es la elevación media (grises); con semáforo, el estado meteorológico.
          const g = Math.round(45 + Math.min(1, Math.max(0, c.elevM) / 900) * 150);
          vctx.fillStyle = s ? ESTADO_COLOR[s.estado] : `rgb(${g},${g},${g})`;
          vctx.globalAlpha = s ? (s.estado === "gris" ? 0.2 : 0.34) : 0.42;
          vctx.fillRect(x0, y0, x1 - x0, y1 - y0);
          vctx.globalAlpha = 1;
          vctx.fillStyle = hatch(vctx);
          vctx.fillRect(x0, y0, x1 - x0, y1 - y0);
          vctx.setLineDash([4, 3]);
          vctx.strokeStyle = s ? ESTADO_COLOR[s.estado] : "rgba(220,223,228,0.6)";
          vctx.lineWidth = 0.9;
          vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
          vctx.setLineDash([]);
          if (s && x1 - x0 > 34) {
            vctx.font = "700 10px system-ui, Segoe UI, sans-serif";
            vctx.fillStyle = "#FFFFFF";
            vctx.fillText(s.estado === "gris" ? "s/d" : `${s.n}/3`, (x0 + x1) / 2, (y0 + y1) / 2 + 3);
          }
        }
        const selExp = L.selected ? EXPERIMENTAL.celdas.find((c) => c.id === L.selected) : undefined;
        if (selExp) {
          const [x0, y1] = P(selExp.bbox[0], selExp.bbox[1]);
          const [x1, y0] = P(selExp.bbox[2], selExp.bbox[3]);
          vctx.strokeStyle = "#FFFFFF";
          vctx.lineWidth = 3;
          vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
        }
        vctx.font = "700 11px system-ui, Segoe UI, sans-serif";
        vctx.textAlign = "left";
        vctx.strokeStyle = "rgba(0,0,0,0.92)";
        vctx.lineWidth = 3.5;
        const lab = "MATRIZ EXPERIMENTAL V3-01 (trama) · no reemplaza la matriz académica de 50 celdas";
        vctx.strokeText(lab, 12, h - 84);
        vctx.fillStyle = "#FFFFFF";
        vctx.fillText(lab, 12, h - 84);
      }

      if (L.atenuar && !L.op23) {
        vctx.strokeStyle = "rgba(150,155,163,0.18)";
        vctx.lineWidth = 0.8;
        for (const c of cells) {
          const [x0, y1] = P(c.bbox[0], c.bbox[1]);
          const [x1, y0] = P(c.bbox[2], c.bbox[3]);
          vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
        }
      }

      if (L.layers.matriz && !L.atenuar) {
        const counts = cellCounts(L.data.firms, L.tMs, L.cellWindowH > 0 ? L.cellWindowH : 1e6);
        vctx.font = "600 10px system-ui, Segoe UI, sans-serif";
        vctx.textAlign = "center";
        for (const c of cells) {
          const [x0, y1] = P(c.bbox[0], c.bbox[1]);
          const [x1, y0] = P(c.bbox[2], c.bbox[3]);
          const band = countBand(counts.get(c.cell_id) ?? 0);
          const pr = presence.current;
          const cur = pr.get(c.cell_id) ?? 0;
          const nxt = L.reducedMotion ? (band > 0 ? 1 : 0) : cur + ((band > 0 ? 1 : 0) - cur) * Math.min(1, dt * 7);
          pr.set(c.cell_id, nxt);
          if (!semOn && (band > 0 || nxt > 0.01)) {
            vctx.fillStyle = BAND_FILL[Math.max(1, band) as 1 | 2 | 3];
            vctx.globalAlpha = nxt;
            vctx.fillRect(x0, y0, x1 - x0, y1 - y0);
            vctx.globalAlpha = 1;
          }
          vctx.strokeStyle = "rgba(150,155,163,0.55)";
          vctx.lineWidth = 0.8;
          vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
          if (x1 - x0 > 52) {
            vctx.fillStyle = "rgba(233,234,236,0.55)";
            vctx.fillText(c.cell_id, (x0 + x1) / 2, y0 + 12);
          }
        }
        const sel = L.selected && cells.find((c) => c.cell_id === L.selected);
        if (sel) {
          const [x0, y1] = P(sel.bbox[0], sel.bbox[1]);
          const [x1, y0] = P(sel.bbox[2], sel.bbox[3]);
          vctx.strokeStyle = "#FFFFFF";
          vctx.lineWidth = 2.5;
          vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
        }
      }

      if (L.layers.extension && !L.atenuar) {
        const ec = extCounts(L.data, L.ext, L.tMs, L.cellWindowH > 0 ? L.cellWindowH : 1e6);
        vctx.font = "700 10px system-ui, Segoe UI, sans-serif";
        vctx.textAlign = "center";
        for (const c of L.ext.cells) {
          const n = ec.get(c.id) ?? 0;
          const curE = presence.current.get(c.id) ?? 0;
          const nxtE = L.reducedMotion ? (n > 0 ? 1 : 0) : curE + ((n > 0 ? 1 : 0) - curE) * Math.min(1, dt * 7);
          presence.current.set(c.id, nxtE);
          if (n === 0 || semOn) continue;
          const band = countBand(n);
          const [x0, y1] = P(c.bbox[0], c.bbox[1]);
          const [x1, y0] = P(c.bbox[2], c.bbox[3]);
          vctx.fillStyle = colorHatch(vctx, BAND[band]);
          vctx.globalAlpha = 0.75 * nxtE;
          vctx.fillRect(x0, y0, x1 - x0, y1 - y0);
          vctx.globalAlpha = 1;
          vctx.setLineDash([6, 4]);
          vctx.strokeStyle = BAND[band];
          vctx.lineWidth = 1.6;
          vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
          vctx.setLineDash([]);
          if (x1 - x0 > 44) {
            vctx.strokeStyle = "rgba(0,0,0,0.9)";
            vctx.lineWidth = 3;
            vctx.strokeText(`${c.id} · ${n}`, (x0 + x1) / 2, y0 + 13);
            vctx.fillStyle = "#FFFFFF";
            vctx.fillText(`${c.id} · ${n}`, (x0 + x1) / 2, y0 + 13);
          }
          if (L.selected === c.id) {
            vctx.strokeStyle = "#FFFFFF";
            vctx.lineWidth = 2.5;
            vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
          }
        }
      }

      if (L.h6) {
        vctx.save();
        vctx.font = "700 12px system-ui, sans-serif";
        vctx.textAlign = "center";
        for (const cell of cells) {
          const score = L.h6.get(cell.cell_id);
          if (!score) continue;
          const [left, bottom] = P(cell.bbox[0], cell.bbox[1]);
          const [right, top] = P(cell.bbox[2], cell.bbox[3]);
          if (right < 0 || bottom < 0 || left > w || top > h || right - left < 12) continue;
          const x = (left + right) / 2;
          const y = (top + bottom) / 2;
          vctx.fillStyle = "#21172d";
          vctx.strokeStyle = score.color;
          vctx.lineWidth = 1.4;
          if (right - left > 34) {
            vctx.fillRect(x - 16, y - 9, 32, 17);
            vctx.strokeRect(x - 16, y - 9, 32, 17);
            vctx.fillStyle = score.color;
            vctx.fillText(score.label, x, y + 4);
          } else {
            vctx.beginPath();
            vctx.arc(x, y, 3, 0, Math.PI * 2);
            vctx.fill();
            vctx.stroke();
          }
        }
        vctx.restore();
      }
      if (L.layers.flechas || L.layers.particulas) {
        // Recuadro de los 4 nodos ERA5: dentro se interpola; fuera se extiende el valor del borde.
        const nb = L.data.meta.convenciones.recuadroNodosERA5;
        const [bx0, by1] = P(nb.oeste, nb.sur);
        const [bx1, by0] = P(nb.este, nb.norte);
        // Fuera del recuadro el viento es una extensión del borde: se marca con trama diagonal.
        vctx.save();
        vctx.beginPath();
        vctx.rect(0, 0, w, h);
        vctx.rect(bx0, by0, bx1 - bx0, by1 - by0);
        vctx.clip("evenodd");
        vctx.fillStyle = hatch(vctx);
        vctx.fillRect(0, 0, w, h);
        vctx.restore();
        vctx.setLineDash([7, 5]);
        vctx.strokeStyle = "rgba(220,223,228,0.9)";
        vctx.lineWidth = 1.4;
        vctx.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);
        vctx.setLineDash([]);
        vctx.font = "700 10px system-ui, Segoe UI, sans-serif";
        vctx.textAlign = "left";
        const halo = (t: string, x: number, y: number) => {
          vctx.strokeStyle = "rgba(0,0,0,0.92)";
          vctx.lineWidth = 3.5;
          vctx.strokeText(t, x, y);
          vctx.fillStyle = "#DCDFE4";
          vctx.fillText(t, x, y);
        };
        // Rótulo pegado al borde inferior visible del recuadro, lejos de los nombres de lugares.
        if (!L.sobrio) halo("Viento ERA5 solo dentro de este recuadro (4 nodos) · fuera no hay cobertura", Math.min(Math.max(8, bx0 + 6), w - 470), Math.min(by1 - 6, h - 12));
        for (const n of L.data.era5.nodos) {
          const [nx, ny] = P(n.lon, n.lat);
          if (nx < 0 || ny < 0 || nx > w || ny > h) continue;
          vctx.strokeStyle = "#DCDFE4";
          vctx.lineWidth = 1.5;
          vctx.strokeRect(nx - 4, ny - 4, 8, 8);
          if (!L.sobrio) halo(n.id, nx + 7, ny - 6);
        }
      }

      if (L.layers.flechas) {
        const [w0, s0, e0, n0] = L.data.grid.frame;
        const cols = 11;
        const rows = 6;
        for (let i = 0; i < cols; i++) {
          for (let j = 0; j < rows; j++) {
            const lon = w0 + 0.12 + ((e0 - w0 - 0.24) * i) / (cols - 1);
            const lat = s0 + 0.04 + ((n0 - s0 - 0.08) * j) / (rows - 1);
            const ws = windAt(L.data.era5.nodos, step, lon, lat);
            if (!ws || ws.zona !== "interpolado") continue;
            const [x, y] = P(lon, lat);
            if (x < 6 || y < 6 || x > w - 6 || y > h - 6) continue;
            const len = 10 + Math.min(26, ws.speedKmh * 1.3);
            arrow(vctx, x, y, (ws.dirFrom + 180) % 360, len, 1.6, "rgba(233,234,236,0.62)");
          }
        }
      }

      if (L.layers.envolventes) {
        const vis = envolventesEn(L.tMs, L.activeH);
        for (const e of vis) {
          // Cada grupo se dibuja aparte; la opacidad solo refleja la edad de la observación.
          const edad = (L.tMs - e.t) / (L.activeH * HOUR);
          vctx.beginPath();
          for (let k = 0; k + 1 < e.anillo.length; k += 2) {
            const [x, y] = P(e.anillo[k]!, e.anillo[k + 1]!);
            if (k === 0) vctx.moveTo(x, y);
            else vctx.lineTo(x, y);
          }
          vctx.closePath();
          vctx.globalAlpha = Math.max(0.2, 1 - edad);
          vctx.fillStyle = "rgba(232,112,42,0.12)";
          vctx.fill();
          vctx.setLineDash([3, 3]);
          vctx.strokeStyle = "#FFD2A6";
          vctx.lineWidth = 2;
          vctx.stroke();
          vctx.setLineDash([]);
          if (v.ppd > 4200) {
            vctx.font = "700 10px system-ui, Segoe UI, sans-serif";
            vctx.textAlign = "left";
            const [gx, gy] = P(e.anillo[0]!, e.anillo[1]!);
            vctx.fillStyle = "#FFD2A6";
            vctx.fillText(`${e.grupo} · ${e.n} det.`, gx + 4, gy - 4);
          }
          vctx.globalAlpha = 1;
        }
        vctx.font = "700 11px system-ui, Segoe UI, sans-serif";
        vctx.textAlign = "left";
        vctx.strokeStyle = "rgba(0,0,0,0.92)";
        vctx.lineWidth = 3.5;
        const lab = "Líneas punteadas: envolvente de detecciones por grupo, NO área quemada";
        vctx.strokeText(lab, 12, h - 100);
        vctx.fillStyle = "#F3C79A";
        vctx.fillText(lab, 12, h - 100);
      }

      if (L.layers.goes) {
        // GOES-16: píxel de ~2 km (cuadro hueco rojo), opacidad según la potencia. Detección térmica, no ignición.
        if (L.layers.historicas) {
          vctx.fillStyle = "rgba(255,159,64,0.35)";
          for (const [, lon, lat] of goesAnteriores(L.tMs)) {
            const [x, y] = P(lon, lat);
            if (x >= 0 && y >= 0 && x <= w && y <= h) vctx.fillRect(x - 1.5, y - 1.5, 3, 3);
          }
        }
        // Cada píxel entra y sale con una transición en tiempo real: las imágenes llegan cada 10 minutos y sin
        // ella los cuadros parpadean. La opacidad no es un dato; el conjunto dibujado sí (última hora observada).
        const vivos = new Set<string>();
        for (const [ms, lon, lat] of goesEn(L.tMs)) {
          const k = `${lon},${lat}`;
          vivos.add(k);
          const edad = (L.tMs - ms) / HOUR;
          const meta = Math.max(0.35, 1 - edad * 0.6);
          const p0 = goesAlfa.current.get(k);
          goesAlfa.current.set(k, { lon, lat, meta, a: p0?.a ?? (L.reducedMotion || L.pleno ? meta : 0) });
        }
        for (const [k, g] of goesAlfa.current) {
          const meta = vivos.has(k) ? g.meta : 0;
          g.a = L.reducedMotion ? meta : g.a + (meta - g.a) * Math.min(1, dt * 2.2);
          if (g.a < 0.03 && meta === 0) {
            goesAlfa.current.delete(k);
            continue;
          }
          const [x, y] = P(g.lon, g.lat);
          if (x < -8 || y < -8 || x > w + 8 || y > h + 8) continue;
          vctx.globalAlpha = g.a;
          vctx.strokeStyle = "#FF9F40";
          vctx.lineWidth = 1.8;
          vctx.strokeRect(x - 5, y - 5, 10, 10);
          vctx.globalAlpha = 1;
        }
      } else goesAlfa.current.clear();

      if (L.layers.focos || L.layers.historicas) {
        const shown = hitsUpTo(L.data.firms, L.tMs);
        for (const hh of shown) {
          const active = hh.ageH <= L.activeH;
          if (active ? !L.layers.focos : !L.layers.historicas) continue;
          const [x, y] = P(hh.lon, hh.lat);
          if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
          if (!active) {
            // Detección anterior a la ventana de vigencia: marca tenue, sin anillo.
            vctx.globalAlpha = 0.3;
            vctx.fillStyle = FRP_COLOR[frpBand(hh.frp)];
            vctx.beginPath();
            vctx.arc(x, y, 2.2, 0, Math.PI * 2);
            vctx.fill();
            vctx.globalAlpha = 1;
            continue;
          }
          const b = frpBand(hh.frp);
          // Opacidad según la edad real de la detección: entra en unos 20 min y sale despacio al final de su vigencia.
          const fadeIn = L.op20 || L.reducedMotion || L.pleno ? 1 : Math.min(1, hh.ageH / (1 / 3));
          const left = L.activeH - hh.ageH;
          const fadeOut = left < 2 ? 0.3 + 0.7 * (left / 2) : 1;
          const alpha = Math.max(0.05, (hh.ageH < 3 ? 1 : 0.8) * fadeIn * fadeOut);
          const r = b === 1 ? 3.2 : b === 2 ? 4.6 : 6.4;
          vctx.globalAlpha = alpha;
          vctx.beginPath();
          vctx.arc(x, y, r, 0, Math.PI * 2);
          if (hh.conf === "l") {
            // Confianza baja (VIIRS «l»): anillo discontinuo sin relleno.
            vctx.setLineDash([2, 2]);
            vctx.strokeStyle = FRP_COLOR[b];
            vctx.lineWidth = 1.6;
            vctx.stroke();
            vctx.setLineDash([]);
          } else {
            vctx.fillStyle = FRP_COLOR[b];
            vctx.fill();
            vctx.strokeStyle = "#0B0C0E";
            vctx.lineWidth = 1.4;
            vctx.stroke();
          }
          if (!L.op20 && hh.ageH < 1.5 && !L.reducedMotion) {
            const ph = (now / 900) % 1;
            vctx.globalAlpha = (1 - ph) * 0.8 * fadeIn;
            vctx.strokeStyle = FRP_COLOR[b];
            vctx.beginPath();
            vctx.arc(x, y, r + 3 + ph * 14, 0, Math.PI * 2);
            vctx.stroke();
          }
          vctx.globalAlpha = 1;
        }
      }

      rects.current.length = 0;
      if (L.layers.anotaciones) {
        // La tarjeta se puede arrastrar; el punto observado y su línea nunca cambian de coordenadas.
        const vis = L.annotations
          .map((a) => ({ a, al: L.op24 && L.selectedAnnotationId === a.ev.id ? 1 : annotationAlpha(a.ev, L.tMs) }))
          .filter((x) => x.al > 0 && x.a.ev.ancla)
          .sort((m2, n2) => n2.a.ev.t!.localeCompare(m2.a.ev.t!) || Number(n2.a.ev.importante) - Number(m2.a.ev.importante))
          .slice(0, 3);
        vctx.textAlign = "left";
        const e = L.escalaTexto;
        const f1 = Math.round(13 * e), f2 = Math.round(11 * e), alto = f1 + f2 + 18;
        let ly = TOP_INSET + 6;
        for (const { a, al } of vis) {
          const [ax, ay] = P(a.ev.ancla![0], a.ev.ancla![1]);
          const title = a.ev.titulo.length > 52 ? `${a.ev.titulo.slice(0, 51)}…` : a.ev.titulo;
          const estacion = a.ev.categoria.startsWith("meteo");
          const tag = a.confirmado ? "CONFIRMADO · DATASET V2.5" : `${estacion ? "ESTACIÓN · NO ES FOCO" : a.ev.evidencia === "reportado" ? "REPORTADO" : "DATO"} · sin confirmar`;
          vctx.font = `700 ${f1}px system-ui, Segoe UI, sans-serif`;
          const wT = vctx.measureText(title).width;
          vctx.font = `600 ${f2}px system-ui, Segoe UI, sans-serif`;
          const bw2 = Math.max(wT, vctx.measureText(tag).width) + 18;
          const off = desplaz.current.get(a.ev.id) ?? { dx: 0, dy: 0 };
          const lx = Math.max(4, Math.min(w - bw2 - 4, w - bw2 - 16 + off.dx));
          const by = Math.max(4, Math.min(h - alto - 4, ly + off.dy));
          vctx.globalAlpha = al;
          vctx.strokeStyle = "rgba(255,255,255,0.85)";
          vctx.lineWidth = 1.2;
          vctx.setLineDash(a.confirmado ? [] : [4, 3]);
          vctx.beginPath();
          if (estacion) {
            vctx.moveTo(ax, ay - 11);
            vctx.lineTo(ax + 11, ay);
            vctx.lineTo(ax, ay + 11);
            vctx.lineTo(ax - 11, ay);
            vctx.closePath();
          } else vctx.arc(ax, ay, 10, 0, Math.PI * 2);
          vctx.stroke();
          vctx.beginPath();
          vctx.moveTo(ax + (ax < lx ? 10 : -10), ay);
          vctx.lineTo(ax < lx ? lx : lx + bw2, by + alto / 2);
          vctx.stroke();
          vctx.fillStyle = "rgba(12,14,17,0.97)";
          vctx.fillRect(lx, by, bw2, alto);
          vctx.strokeStyle = a.confirmado ? "#FFFFFF" : "#F2B134";
          vctx.strokeRect(lx, by, bw2, alto);
          vctx.setLineDash([]);
          vctx.fillStyle = "#FFFFFF";
          vctx.font = `700 ${f1}px system-ui, Segoe UI, sans-serif`;
          vctx.fillText(title, lx + 9, by + f1 + 5);
          vctx.fillStyle = a.confirmado ? "#E9EAEC" : "#F2B134";
          vctx.font = `600 ${f2}px system-ui, Segoe UI, sans-serif`;
          vctx.fillText(tag, lx + 9, by + f1 + f2 + 10);
          vctx.globalAlpha = 1;
          rects.current.push({ id: a.ev.id, x: lx, y: by, w: bw2, h: alto });
          ly += alto + 10;
        }
      }
      if (wrap.current) {
        const txt = rects.current.map((r) => `${r.id}:${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}`).join(";");
        if (wrap.current.dataset.anotaciones !== txt) wrap.current.dataset.anotaciones = txt;
      }

      if (L.layers.conaf && L.conafPoint) {
        // Registro CONAF (sin hora): marca fija y rotulada, no pertenece a ningún instante.
        const [cx, cy] = P(L.conafPoint[0], L.conafPoint[1]);
        vctx.strokeStyle = "#FFFFFF";
        vctx.lineWidth = 2;
        vctx.strokeRect(cx - 7, cy - 7, 14, 14);
        vctx.beginPath();
        vctx.moveTo(cx - 11, cy);
        vctx.lineTo(cx + 11, cy);
        vctx.moveTo(cx, cy - 11);
        vctx.lineTo(cx, cy + 11);
        vctx.stroke();
        vctx.font = "700 11px system-ui, Segoe UI, sans-serif";
        vctx.textAlign = "left";
        vctx.strokeStyle = "rgba(0,0,0,0.92)";
        vctx.lineWidth = 3.5;
        const lab = "CONAF Las Tablas · registro sin hora (resultado final)";
        vctx.strokeText(lab, cx + 14, cy + 4);
        vctx.fillStyle = "#FFFFFF";
        vctx.fillText(lab, cx + 14, cy + 4);
      }

      if (L.semComun && L.layers.semaforo && L.layers.estacion) {
        // El semáforo de estación se dibuja en la estación: es una sola medición, no una evaluación por celda.
        const [sx, sy] = P(L.data.estacion.lon, L.data.estacion.lat);
        vctx.beginPath();
        vctx.arc(sx, sy, 17, 0, Math.PI * 2);
        vctx.strokeStyle = "rgba(0,0,0,0.9)";
        vctx.lineWidth = 8;
        vctx.stroke();
        vctx.strokeStyle = ESTADO_COLOR[L.semComun.estado];
        vctx.lineWidth = 5;
        vctx.stroke();
      }

      if (L.destacar !== null) {
        // Momento crítico: se resaltan las detecciones de esa pasada. El anillo pulsa; no representa avance del fuego.
        const fase = L.reducedMotion ? 0.5 : (now / 1600) % 1;
        for (const hh of L.data.firms) {
          if (parseT(hh.t) !== L.destacar) continue;
          const [x, y] = P(hh.lon, hh.lat);
          vctx.beginPath();
          vctx.arc(x, y, 5 + fase * 3, 0, Math.PI * 2);
          vctx.strokeStyle = `rgba(255,214,170,${0.5 - fase * 0.4})`;
          vctx.lineWidth = 1;
          vctx.stroke();
        }
      }

      if (L.layers.estacion) {
        const st = L.data.estacion;
        const [x, y] = P(st.lon, st.lat);
        const xy = `${Math.round(x)},${Math.round(y)}`;
        if (wrap.current && wrap.current.dataset.estacionXy !== xy) wrap.current.dataset.estacionXy = xy;
        const sp = L.estacionViento.kmh;
        const dr = L.estacionViento.desdeDeg;
        vctx.fillStyle = "#FFFFFF";
        vctx.strokeStyle = "#0B0C0E";
        vctx.lineWidth = 2;
        vctx.beginPath();
        vctx.moveTo(x, y - 8);
        vctx.lineTo(x + 8, y);
        vctx.lineTo(x, y + 8);
        vctx.lineTo(x - 8, y);
        vctx.closePath();
        vctx.fill();
        vctx.stroke();
        if (sp !== null && sp !== undefined && dr !== null && dr !== undefined) {
          arrow(vctx, x + 2, y - 2, (dr + 180) % 360, 22 + Math.min(34, sp * 1.6), 3.2, "#FFFFFF");
        }
        vctx.font = "700 11px system-ui, Segoe UI, sans-serif";
        vctx.textAlign = "left";
        vctx.strokeStyle = "rgba(0,0,0,0.9)";
        vctx.lineWidth = 3;
        const label = sp === null || sp === undefined || dr === null || dr === undefined ? "DMC 330007 · sin dato de viento" : `DMC 330007 · ${sp.toFixed(0)} km/h desde ${compass(dr)}`;
        vctx.strokeText(label, x + 12, y + 20);
        vctx.fillStyle = "#FFFFFF";
        vctx.fillText(label, x + 12, y + 20);
        // El semáforo de estación se rotula bajo la estación: arriba chocaba con el topónimo «Valparaíso».
        if (L.semComun && L.layers.semaforo) {
          const t = `Semáforo de estación: ${L.semComun.estado === "gris" ? "sin datos" : `${L.semComun.n}/3`}`;
          vctx.strokeText(t, x + 12, y + 34);
          vctx.fillText(t, x + 12, y + 34);
        }
      }

      if ((L.layers.perimetro || L.layers.afectacion) && L.layers) {
        // El perímetro es un resultado final: se rotula siempre para que no se lea como disponible a la hora mostrada.
        vctx.font = "700 11px system-ui, Segoe UI, sans-serif";
        vctx.textAlign = "left";
        vctx.strokeStyle = "rgba(0,0,0,0.92)";
        vctx.lineWidth = 3.5;
        const que = L.layers.perimetro && L.layers.afectacion ? "PERÍMETRO FINAL Y DAÑOS · medidos" : L.layers.perimetro ? "PERÍMETRO FINAL · medido" : "DAÑOS EVALUADOS · medidos";
        const lab = L.cierreOp19 ? "PERÍMETRO OFICIAL COPERNICUS EMSR715 · adquisición del 5 feb" : posterior ? `${que} después del incendio (imagen del 5 feb)` : "Perímetro y daños no se dibujan: no existían a la hora del reloj (disponibles desde el 5 feb 11:50 Chile)";
        vctx.strokeText(lab, 12, h - 68);
        vctx.fillStyle = "#FF9A92";
        vctx.fillText(lab, 12, h - 68);
      }

      if (hoverRef.current) {
        const c = cells.find((q) => q.cell_id === hoverRef.current);
        if (c && L.layers.matriz) {
          const [x0, y1] = P(c.bbox[0], c.bbox[1]);
          const [x1, y0] = P(c.bbox[2], c.bbox[3]);
          vctx.strokeStyle = "rgba(255,255,255,0.7)";
          vctx.lineWidth = 1.5;
          vctx.setLineDash([5, 4]);
          vctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
          vctx.setLineDash([]);
        }
      }
      if (!readyRef.current) {
        readyRef.current = true;
        wrap.current?.setAttribute("data-ready", "1");
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cells, tb]);

  useEffect(() => {
    hoverRef.current = hover;
  }, [hover]);

  // Interacción: arrastrar, zoom, clic de celda.
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const toLL = (clientX: number, clientY: number): [number, number] | null => {
    const el = wrap.current;
    if (!el || !view) return null;
    const r = el.getBoundingClientRect();
    return unproject(view, size.w, size.h, clientX - r.left, clientY - r.top);
  };
  /** Celda de la matriz académica (VP) o, si no, celda EXT con detecciones que contiene el punto. */
  const pickId = (lat: number, lon: number): string | null => {
    if (p.layers.experimental) {
      const x = EXPERIMENTAL.celdas.find((c) => lon >= c.bbox[0] && lon < c.bbox[2] && lat >= c.bbox[1] && lat < c.bbox[3]);
      if (x) return x.id;
    }
    const vp = assign(cells, lat, lon);
    if (vp) return vp;
    if (!p.layers.extension) return null;
    const e = p.ext.cells.find((c) => lon >= c.bbox[0] && lon < c.bbox[2] && lat >= c.bbox[1] && lat < c.bbox[3]);
    return e ? e.id : null;
  };
  const local = (e: React.PointerEvent): [number, number] => {
    const r = wrap.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const onDown = (e: React.PointerEvent) => {
    const [mx, my] = local(e);
    const a = rects.current.find((r) => mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
    if (a) {
      enAnot.current = { id: a.id, x: e.clientX, y: e.clientY, moved: false };
      (e.target as Element).setPointerCapture?.(e.pointerId);
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const an = enAnot.current;
    if (an) {
      const dx = e.clientX - an.x, dy = e.clientY - an.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) an.moved = true;
      if (an.moved) {
        const o = desplaz.current.get(an.id) ?? { dx: 0, dy: 0 };
        desplaz.current.set(an.id, { dx: o.dx + dx, dy: o.dy + dy });
        an.x = e.clientX;
        an.y = e.clientY;
        setHover(null);
      }
      return;
    }
    const d = drag.current;
    if (d && view) {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      if (d.moved) {
        setHover(null);
        moved.current = true;
        p.onManualExplore?.();
        const [lon0, lat0] = unproject(view, size.w, size.h, size.w / 2 - dx, size.h / 2 - dy);
        setView(acotar({ ...view, lon: lon0, lat: lat0 }));
        d.x = e.clientX;
        d.y = e.clientY;
      }
      return;
    }
    const ll = toLL(e.clientX, e.clientY);
    setHover(ll ? pickId(ll[1], ll[0]) : null);
    const r = wrap.current?.getBoundingClientRect();
    if (r) setRaton({ x: e.clientX - r.left, y: e.clientY - r.top });
  };
  const onUp = (e: React.PointerEvent) => {
    const an = enAnot.current;
    if (an) {
      // Una marca térmica explícita tiene prioridad sobre el rectángulo del rótulo que pueda cubrirla.
      if (!an.moved && view) {
        const [mx, my] = local(e);
        let mejor: { i: number; d: number } | null = null;
        for (const hh of hitsUpTo(data.firms, tMs)) {
          if (hh.ageH <= p.activeH ? !p.layers.focos : !p.layers.historicas) continue;
          const [hx, hy] = project(view, size.w, size.h, hh.lon, hh.lat);
          const dist = Math.hypot(mx - hx, my - hy);
          if (dist <= 7 && (!mejor || dist < mejor.d)) mejor = { i: hh.i, d: dist };
        }
        if (mejor) {
          enAnot.current = null;
          drag.current = null;
          p.onDeteccion(mejor.i);
          return;
        }
        if (p.layers.goes) {
          for (const [, lon, lat] of [...goesEn(tMs)].reverse()) {
            const [gx, gy] = project(view, size.w, size.h, lon, lat);
            if (Math.abs(mx - gx) <= 7 && Math.abs(my - gy) <= 7) {
              enAnot.current = null;
              drag.current = null;
              p.onGoes(lon, lat);
              return;
            }
          }
        }
      }
      enAnot.current = null;
      if (!an.moved) p.onEvento(an.id);
      return;
    }
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) {
      if (p.layers.estacion && view) {
        const [mx, my] = local(e);
        const [sx, sy] = project(view, size.w, size.h, data.estacion.lon, data.estacion.lat);
        if (Math.hypot(mx - sx, my - sy) <= 14) {
          p.onEstacion();
          return;
        }
      }
      if (view && (p.layers.focos || p.layers.historicas)) {
        const [mx, my] = local(e);
        let mejor: { i: number; d: number } | null = null;
        for (const hh of hitsUpTo(data.firms, tMs)) {
          if (hh.ageH <= p.activeH ? !p.layers.focos : !p.layers.historicas) continue;
          const [hx, hy] = project(view, size.w, size.h, hh.lon, hh.lat);
          const dist = Math.hypot(mx - hx, my - hy);
          if (dist <= 7 && (!mejor || dist < mejor.d)) mejor = { i: hh.i, d: dist };
        }
        if (mejor) {
          p.onDeteccion(mejor.i);
          return;
        }
      }
      if (view && p.layers.goes) {
        const [mx, my] = local(e);
        for (const [, lon, lat] of [...goesEn(tMs)].reverse()) {
          const [gx, gy] = project(view, size.w, size.h, lon, lat);
          if (Math.abs(mx - gx) <= 7 && Math.abs(my - gy) <= 7) {
            p.onGoes(lon, lat);
            return;
          }
        }
      }
      const ll = toLL(e.clientX, e.clientY);
      const id = ll ? pickId(ll[1], ll[0]) : null;
      p.onSelect(id === p.selected ? null : id);
    }
  };
  const zoomBy = (f: number, cx = size.w / 2, cy = size.h / 2) => {
    if (!view) return;
    p.onManualExplore?.();
    moved.current = true;
    const [lon, lat] = unproject(view, size.w, size.h, cx, cy);
    const ppd = acotar({ ...view, ppd: view.ppd * f }).ppd;
    const nv: View = { ...view, ppd };
    const [lon2, lat2] = unproject(nv, size.w, size.h, cx, cy);
    // Mantiene fijo el punto bajo el cursor.
    setView(acotar({ lon: view.lon + (lon - lon2), lat: view.lat + (lat - lat2), ppd }));
  };
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      // Ctrl+rueda queda para el zoom del navegador (accesibilidad); la rueda sola acerca el mapa.
      if (e.ctrlKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomBy(Math.max(0.85, Math.min(1.18, Math.exp(-e.deltaY * 0.0015))), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const reset = () => {
    p.onManualExplore?.();
    moved.current = false;
    setView(fitView(wideBox, size.w, size.h, 30, TOP_INSET, BOTTOM_INSET));
  };
  const focusGrid = () => {
    p.onManualExplore?.();
    moved.current = true;
    setView(fitView(gridBox, size.w, size.h, 40, TOP_INSET, BOTTOM_INSET));
  };

  const tip = hover ? p.describir(hover) : null;
  const southBox = useMemo(() => southSectorBox(data), [data]);

  // Cámara del recorrido guiado: transición de 1,4 s al cambiar de paso. Tocar el mapa la interrumpe.
  const vuelo = useRef(0);
  const camaraId = p.camara?.id ?? null;
  const camaraVista = p.camara?.vista ?? null;
  const camaraPunto = p.camara?.punto ? p.camara.punto.join(",") : "";
  const camaraCaja = p.camara?.caja ? p.camara.caja.join(",") : "";
  const sinMovimiento = p.reducedMotion;
  const op20 = p.op20;
  const op21 = p.op21;
  useEffect(() => {
    if (!camaraId) return;
    const el = wrap.current;
    if (!el) return;
    const punto = camaraPunto ? (camaraPunto.split(",").map(Number) as [number, number]) : null;
    const caja = camaraCaja ? (camaraCaja.split(",").map(Number) as [number, number, number, number]) : null;
    // Un punto acreditado se encuadra con unos 6 km a cada lado: el sector, no una precisión que la fuente no tiene.
    const sector = camaraVista === "origen" ? southBox : camaraVista === "punto" && punto ? ([punto[0] - 0.12, punto[1] - 0.085, punto[0] + 0.12, punto[1] + 0.085] as const) : null;
    const general = !sector && camaraVista !== "caja";
    const destino = () => {
      const r = el.getBoundingClientRect();
      const w = Math.max(200, r.width);
      const h = Math.max(200, r.height);
      const ancho = (sel: string) => el.parentElement?.querySelector<HTMLElement>(sel)?.getBoundingClientRect().width ?? 0;
      if (camaraVista === "cierre" || camaraVista === "caja") {
        // El panel de impacto ocupa la derecha: el territorio se encuadra en el espacio que queda libre.
        const panel = ancho("[data-testid=cierre]") + 24;
        const v = fitView(caja ?? wideBox, Math.max(200, w - panel), h, caja ? 40 : 24, 0, BOTTOM_INSET);
        return { ...v, lon: v.lon + panel / 2 / v.ppd };
      }
      if (op20 || sector || w < 1200) {
        // El encuadre queda entre la explicación (izquierda) y la rosa (derecha).
        const izq = ancho(".mon-guia") + 60;
        const der = (op20 ? ancho(".op20-flotante") : ancho("[data-testid=rosa]")) + 28;
        const v = fitView(sector ?? wideBox, Math.max(200, w - izq - der), h, 8, 0, BOTTOM_INSET);
        return { ...v, lon: v.lon - (izq - der) / 2 / v.ppd };
      }
      return fitView(wideBox, w, h, 30, TOP_INSET, BOTTOM_INSET);
    };
    let meta = destino();
    const de = live.current.view ?? meta;
    const t0 = performance.now();
    moved.current = !general || camaraVista === "cierre" || el.getBoundingClientRect().width < 1200;
    const paso = (now: number) => {
      meta = destino(); // los paneles pueden estar plegándose: el destino se recalcula con el tamaño vigente
      const k = sinMovimiento || (op20 && !op21) ? 1 : Math.min(1, (now - t0) / (op21 ? 850 : 1400));
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      setView({ lon: de.lon + (meta.lon - de.lon) * e, lat: de.lat + (meta.lat - de.lat) * e, ppd: de.ppd * (meta.ppd / de.ppd) ** e });
      if (k < 1) vuelo.current = requestAnimationFrame(paso);
    };
    vuelo.current = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(vuelo.current);
  }, [camaraId, camaraVista, camaraPunto, camaraCaja, sinMovimiento, southBox, wideBox, op20, op21]);
  const focusTo = (box: readonly [number, number, number, number], pad = 40) => {
    p.onManualExplore?.();
    moved.current = true;
    setView(fitView(box, size.w, size.h, pad, TOP_INSET, BOTTOM_INSET));
  };
  const eventMarker = view && p.eventFocus?.point ? project(view, size.w, size.h, p.eventFocus.point[0], p.eventFocus.point[1]) : null;

  return (
    <div className="mon-map" ref={wrap} data-testid="monitor-map" data-selected={p.selected ?? ""} data-t={tMs} data-vista={view ? `${view.lon.toFixed(4)},${view.lat.toFixed(4)},${Math.round(view.ppd)}` : ""} data-caja={gridBox.join(",")} data-estacion-desde={p.estacionViento.desdeDeg ?? ""} data-posterior={tMs >= PERIMETRO_DESDE ? "1" : "0"} data-goes={goesEn(tMs).length} data-h6-visible={p.op24 ? (p.h6 ? "1" : "0") : undefined} data-anotaciones={p.op24 ? (p.selectedAnnotationId ?? "") : p.annotations.map((annotation) => annotation.ev.id).join(";")} onPointerDown={(e) => { cancelAnimationFrame(vuelo.current); onDown(e); }} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => setHover(null)}>
      <canvas ref={baseRef} aria-hidden="true" />
      <canvas ref={trailRef} aria-hidden="true" className="mon-map__trail" />
      <canvas ref={vecRef} role="img" data-testid="monitor-vectores" aria-label={p.cierreOp19 ? "Perímetro oficial Copernicus EMSR715 en rojo sobre cartografía oscura" : "Mapa de Valparaíso con la matriz de 50 celdas, focos FIRMS observados y viento"} />
      {eventMarker && eventMarker[0] >= 0 && eventMarker[0] <= size.w && eventMarker[1] >= 0 && eventMarker[1] <= size.h && <div className="op23-event-marker" data-testid="evento-ubicacion" data-event-id={p.eventFocus?.id} style={{ left: eventMarker[0], top: eventMarker[1] }} aria-label={`Ubicación del acontecimiento ${p.eventFocus?.id}`}><i /></div>}
      <div className="mon-map__ctl" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => zoomBy(1.4)} aria-label="Acercar">+</button>
        <button type="button" onClick={() => zoomBy(1 / 1.4)} aria-label="Alejar">−</button>
      </div>
      <div className="mon-map__focus" onPointerDown={(e) => e.stopPropagation()} role="group" aria-label="Enfocar el mapa">
        <button type="button" onClick={focusGrid} data-testid="focus-matriz">Matriz académica (50 celdas)</button>
        <button type="button" onClick={() => southBox && focusTo(southBox, 30)} data-testid="focus-sur">Sector sur (Peñuelas)</button>
        <button type="button" onClick={reset} data-testid="focus-todo">⌂ Restablecer vista</button>
      </div>
      {p.compassOverlay}
      {tip && !p.fichaAbierta && (
        <div className="mon-tip-celda" role="tooltip" data-testid="tooltip-celda" style={{ left: Math.min(raton.x + 16, Math.max(0, size.w - 260)), top: raton.y > size.h - 110 ? Math.max(4, raton.y - 92) : raton.y + 16 }}>
          <b>{tip.id}</b>
          <span className="mon-tip-celda__e"><i style={{ background: ESTADO_COLOR[tip.estado] }} aria-hidden="true" /> {tip.estadoTxt} · {p.fuenteCorta}{p.semComun ? " (estación: común a todas)" : ""}</span>
          <span>{tip.criterios.map((x, k) => `${["T", "HR", "V"][k]} ${x.ok === null ? "–" : x.ok ? "●" : "○"}`).join("  ")} · clic para el detalle</span>
        </div>
      )}
      {baseState === "error" && <div className="mon-map__warn">Cartografía base no disponible: se muestran solo la matriz y los datos.</div>}
      <div className="mon-map__scale" aria-hidden="true">{scaleLabel(view)}</div>
    </div>
  );
}

function scaleLabel(v: View | null): string {
  if (!v) return "";
  const kmPerPx = 1 / (v.ppd / 93.3);
  const target = 5;
  const px = Math.round(target / kmPerPx);
  return `${target} km ≈ ${px} px`;
}

export const _internal = { parseT, HOUR };
