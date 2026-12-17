"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { project } from "./model.ts";

type Position = { x: number; y: number; minimo: boolean; width?: number; height?: number };
const limit = (n: number) => Math.max(0, Math.min(100, n));

export function PanelMovil({ id, titulo, resumen, resumenCompacto, onExpandCompacto, tono, eventId, anchor, children, onClose, namespace = "op20", avoidCompass = false }: {
  id: "h6" | "viento" | "evento";
  titulo: string;
  resumen: ReactNode;
  resumenCompacto?: (onExpand: () => void) => ReactNode;
  onExpandCompacto?: () => void;
  tono?: "inicio" | "previo" | "evidencia" | "maximo" | "posterior";
  eventId?: string;
  anchor?: [number, number] | null;
  children: ReactNode;
  onClose?: () => void;
  namespace?: "op20" | "op21" | "op22" | "op23";
  avoidCompass?: boolean;
}) {
  const defaultPosition: Position = useMemo(() => namespace === "op23"
    ? id === "evento" ? { x: 2, y: 3, minimo: false, width: 340 } : { x: 100, y: 3, minimo: false, width: 280 }
    : namespace === "op22"
    ? id === "evento" ? { x: 2, y: 3, minimo: false, width: 340 } : { x: 100, y: 3, minimo: id === "h6", width: 280 }
    : id === "evento" ? { x: 1, y: 2, minimo: false } : { x: 100, y: id === "h6" ? 0 : 100, minimo: false }, [id, namespace]);
  const key = `sapi-${namespace}-panel-${id}`;
  const resetEvent = `sapi:restablecer-paneles-${namespace}`;
  const [position, setPosition] = useState(defaultPosition);
  const card = useRef<HTMLElement>(null);
  const drag = useRef<{ mode: "move" | "resize"; x: number; y: number; startX: number; startY: number; w: number; h: number; width: number; height: number } | null>(null);
  const content = useId();

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(key) ?? "null") as Position | null;
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
          setPosition({ x: limit(saved.x), y: limit(saved.y), minimo: saved.minimo === true, ...((namespace === "op22" || namespace === "op23") && saved.width ? { width: saved.width } : {}), ...((namespace === "op22" || namespace === "op23") && saved.height ? { height: saved.height } : {}) });
        }
      } catch { /* almacenamiento opcional */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);

  useEffect(() => {
    if ((namespace !== "op22" && namespace !== "op23") || !card.current) return;
    const observer = new ResizeObserver(() => {
      const box = card.current?.getBoundingClientRect();
      if (!box) return;
      setPosition((current) => {
        if (current.minimo) return current;
        if (Math.abs((current.width ?? 0) - box.width) < 1 && Math.abs((current.height ?? 0) - box.height) < 1) return current;
        const next = { ...current, width: Math.round(box.width), height: Math.round(box.height) };
        try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* almacenamiento opcional */ }
        return next;
      });
    });
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [namespace, key]);

  const save = (next: Position) => {
    setPosition(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch { /* almacenamiento opcional */ }
  };
  const fits = (x: number, y: number, protect?: [number, number]) => {
    const el = card.current;
    const lane = el?.parentElement;
    if (!el || !lane || (namespace !== "op22" && namespace !== "op23")) return true;
    const old = { left: el.style.left, top: el.style.top, translate: el.style.translate };
    el.style.left = `${x}%`; el.style.top = `${y}%`; el.style.translate = `-${x}% -${y}%`;
    const r = el.getBoundingClientRect(); const l = lane.getBoundingClientRect();
    const contained = r.left >= l.left - 1 && r.top >= l.top - 1 && r.right <= l.right + 1 && r.bottom <= l.bottom + 1;
    const overlaps = namespace === "op23" && !avoidCompass ? false : [...document.querySelectorAll<HTMLElement>('[data-testid^="panel-movil-"]')].some((other) => {
      if (other === el || other.offsetParent === null) return false;
      const o = other.getBoundingClientRect();
      return r.left < o.right + 8 && r.right > o.left - 8 && r.top < o.bottom + 8 && r.bottom > o.top - 8;
    });
    const compass = avoidCompass ? document.querySelector<HTMLElement>("[data-testid=brujula-op22]") : null;
    const windBox = compass?.getBoundingClientRect();
    const overlapsCompass = !!windBox && compass!.offsetParent !== null && r.left < windBox.right + 8 && r.right > windBox.left - 8 && r.top < windBox.bottom + 8 && r.bottom > windBox.top - 8;
    const blocksAnchor = protect !== undefined && r.left < protect[0] + 76 && r.right > protect[0] - 76 && r.top < protect[1] + 76 && r.bottom > protect[1] - 76;
    el.style.left = old.left; el.style.top = old.top; el.style.translate = old.translate;
    return contained && !overlaps && !overlapsCompass && !blocksAnchor;
  };
  const place = (x: number, y: number, protect?: [number, number]) => {
    const candidates: [number, number][] = [[limit(x), limit(y)], [0, 0], [100, 0], [0, 100], [100, 100], [0, 50], [100, 50], [50, 0], [50, 100]];
    const [px, py] = candidates.find(([cx, cy]) => fits(cx, cy, protect)) ?? candidates[0]!;
    if (Math.abs(position.x - px) < 0.01 && Math.abs(position.y - py) < 0.01) return;
    save({ ...position, x: px, y: py });
  };
  useEffect(() => {
    if ((namespace !== "op22" && namespace !== "op23") || position.minimo) return;
    const lane = card.current?.parentElement;
    if (!lane) return;
    let frame = 0;
    const reflow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => place(position.x, position.y));
    };
    const observer = new ResizeObserver(reflow);
    observer.observe(lane);
    window.addEventListener("resize", reflow);
    window.visualViewport?.addEventListener("resize", reflow);
    document.addEventListener("fullscreenchange", reflow);
    reflow();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", reflow);
      window.visualViewport?.removeEventListener("resize", reflow);
      document.removeEventListener("fullscreenchange", reflow);
    };
  }, [namespace, position.x, position.y, position.minimo, position.width, position.height]);
  const expandCompacto = () => {
    save({ ...position, minimo: false });
    onExpandCompacto?.();
  };
  const startPointer = (mode: "move" | "resize", e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const box = card.current!;
    const lane = box.parentElement!;
    drag.current = { mode, x: position.x, y: position.y, startX: e.clientX, startY: e.clientY, w: Math.max(1, lane.clientWidth - box.offsetWidth), h: Math.max(1, lane.clientHeight - box.offsetHeight), width: box.offsetWidth, height: box.offsetHeight };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const movePointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (d.mode === "move") {
      place(d.x + (100 * (e.clientX - d.startX)) / d.w, d.y + (100 * (e.clientY - d.startY)) / d.h);
      return;
    }
    const lane = card.current?.parentElement;
    if (!lane) return;
    const width = Math.max(265, Math.min(Math.min(420, lane.clientWidth - 12), d.width + e.clientX - d.startX));
    const height = Math.max(112, Math.min(lane.clientHeight - 12, d.height + e.clientY - d.startY));
    save({ ...position, width: Math.round(width), height: Math.round(height) });
  };

  useEffect(() => {
    const restore = () => {
      setPosition(defaultPosition);
      try { localStorage.setItem(key, JSON.stringify(defaultPosition)); } catch { /* almacenamiento opcional */ }
    };
    window.addEventListener(resetEvent, restore);
    return () => window.removeEventListener(resetEvent, restore);
  }, [resetEvent, key, defaultPosition]);

  useEffect(() => {
    if (namespace === "op23" || namespace !== "op22" || !anchor || position.minimo) return;
    const map = document.querySelector<HTMLElement>("[data-testid=monitor-map]");
    const el = card.current;
    if (!map || !el) return;
    let timer = 0;
    const check = () => {
      const [lon, lat, ppd] = (map.dataset.vista ?? "").split(",").map(Number);
      if (![lon, lat, ppd].every(Number.isFinite)) return;
      const bounds = map.getBoundingClientRect();
      const [x, y] = project({ lon: lon!, lat: lat!, ppd: ppd! }, bounds.width, bounds.height, anchor[0], anchor[1]);
      const point: [number, number] = [bounds.left + x, bounds.top + y];
      const r = el.getBoundingClientRect();
      if (r.left < point[0] + 76 && r.right > point[0] - 76 && r.top < point[1] + 76 && r.bottom > point[1] - 76) place(position.x, position.y, point);
    };
    const observer = new MutationObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(check, 220); });
    observer.observe(map, { attributes: true, attributeFilter: ["data-vista"] });
    const resize = new ResizeObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(check, 220); });
    resize.observe(map);
    const frame = requestAnimationFrame(check);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timer); observer.disconnect(); resize.disconnect(); };
  }, [namespace, anchor?.[0], anchor?.[1], position.x, position.y, position.minimo]);

  return (
    <div className={`op20-carril op20-carril--${id}`} data-panel-lane={id}>
      <section ref={card} className={`op20-flotante${tono ? ` op21-tono-${tono}` : ""}`} aria-label={titulo} data-testid={`panel-movil-${id}`} data-tono={tono}
        style={{ left: `${position.x}%`, top: `${position.y}%`, translate: `-${position.x}% -${position.y}%`, width: position.width ? `${position.width}px` : undefined, height: position.height ? `${position.height}px` : undefined }} data-event-id={eventId}>
        <header className="op20-flotante__cab">
          <button type="button" className="op20-flotante__asa" aria-label={`Mover ${titulo} con las flechas`}
            data-testid={`mover-${id}`}
            onPointerDown={(e) => { e.stopPropagation(); startPointer("move", e); }}
            onPointerMove={(e) => { e.stopPropagation(); movePointer(e); }}
            onPointerUp={(e) => e.stopPropagation()}
            onLostPointerCapture={() => { drag.current = null; }}
            onKeyDown={(e) => {
              const delta = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
              if (!delta && e.key !== "Home") return;
              e.preventDefault();
              e.stopPropagation();
              if (delta) place(position.x + delta[0]!, position.y + delta[1]!);
              else place(defaultPosition.x, defaultPosition.y);
            }}>
          <span aria-hidden="true" data-drag-grip>⠿</span>
          </button>
        <span className="op20-flotante__titulo" data-testid={`titulo-${id}`}>{titulo}</span>
          <button type="button" className="mon-btn" aria-expanded={!position.minimo} aria-controls={content}
            aria-label={`${position.minimo ? "Restaurar" : "Minimizar"} ${titulo}`} data-testid={`minimizar-${id}`}
            onClick={() => save({ ...position, minimo: !position.minimo })}>{position.minimo ? "+" : "−"}</button>
          {onClose && <button type="button" className="mon-btn" aria-label={`Cerrar ${titulo}`} data-testid={`cerrar-${id}`} onClick={onClose}>×</button>}
        </header>
        {position.minimo && <div className="op20-flotante__resumen" data-testid={`resumen-${id}`}>{resumenCompacto ? resumenCompacto(expandCompacto) : resumen}</div>}
        <div className="op20-flotante__contenido" id={content} hidden={position.minimo}>{children}</div>
        {(namespace === "op22" || namespace === "op23") && !position.minimo && <button type="button" className="op22-redimensionar" data-testid={`redimensionar-${id}`} aria-label={`Redimensionar ${titulo}`} onPointerDown={(e) => { e.stopPropagation(); startPointer("resize", e); }} onPointerMove={(e) => { e.stopPropagation(); movePointer(e); }} onPointerUp={(e) => e.stopPropagation()} onLostPointerCapture={() => { drag.current = null; }} />}
      </section>
    </div>
  );
}
