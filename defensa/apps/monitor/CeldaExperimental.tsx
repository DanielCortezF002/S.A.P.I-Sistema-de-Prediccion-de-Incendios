"use client";

import { EXPERIMENTAL, comoCeldas } from "./experimental.ts";
import { fmtChile, parseT } from "./model.ts";
import type { MonitorData } from "./model.ts";
import type { NarrData } from "./narrative.ts";
import { SemaforoCelda } from "./SemaforoCelda.tsx";
import type { Fuente } from "./semaforo.ts";

const nf = (x: number, k = 1) => x.toLocaleString("es-CL", { maximumFractionDigits: k });

/** Ficha de una celda de la matriz experimental V3-01: terreno, cobertura, semáforo y detecciones de la reproducción. */
export function CeldaExperimental({ narr, data, id, fuente, tMs, onSeek, origen }: { narr: NarrData; data: MonitorData; id: string; fuente: Fuente; tMs: number; onSeek: (ms: number) => void; origen: [number, number] | null }) {
  const c = EXPERIMENTAL.celdas.find((x) => x.id === id);
  if (!c) return null;
  const celdas = comoCeldas(narr);
  const cell = celdas.find((x) => x.id === id)!;
  const nodo = fuente === "dmc" ? null : cell.nodos[fuente]?.nodo ?? null;
  const cubierta = fuente === "dmc" || (fuente === "era5" ? c.cobertura.era5 : c.cobertura.era5land);
  const comparten = !cubierta ? 0 : fuente === "dmc" ? celdas.length : celdas.filter((x, i) => x.nodos[fuente]?.nodo === nodo && (fuente === "era5" ? EXPERIMENTAL.celdas[i]!.cobertura.era5 : EXPERIMENTAL.celdas[i]!.cobertura.era5land)).length;
  const det = data.firms.filter((h) => parseT(h.t) <= tMs && h.lon >= c.bbox[0] && h.lon < c.bbox[2] && h.lat >= c.bbox[1] && h.lat < c.bbox[3]);
  const esOrigen = !!origen && origen[0] >= c.bbox[0] && origen[0] < c.bbox[2] && origen[1] >= c.bbox[1] && origen[1] < c.bbox[3];

  return (
    <div className="mon-cp" data-testid="cell-exp">
      <p className="mon-note"><span className="mon-badge mon-badge--viz">MATRIZ EXPERIMENTAL V3-01</span> No pertenece ni reemplaza a la matriz académica de 50 celdas.{c.vp ? ` Su centro cae en ${c.vp}.` : " Su centro está fuera de la matriz académica."}</p>
      <dl className="mon-kv">
        <div><dt>Hora histórica</dt><dd>{fmtChile(tMs)}</dd></div>
        <div><dt>Centro</dt><dd>{c.lat.toFixed(3)}, {c.lon.toFixed(3)} <small>celda de 0,02° (≈ 2 km)</small></dd></div>
        <div><dt>Terreno (DEM)</dt><dd>{nf(c.elevM, 0)} m · pendiente {nf(c.pendienteDeg)}°{c.orientacionDeg >= 0 ? ` · orientación ${nf(c.orientacionDeg, 0)}°` : ""}</dd></div>
      </dl>
      <h3>Semáforo meteorológico</h3>
      <p className="mon-note" data-testid="exp-serie">
        {cubierta
          ? <>Esta celda <b>no tiene observación propia</b>: usa {fuente === "dmc" ? "la única estación (supuesto regional)" : `la serie del nodo ${nodo}`}, compartida por {comparten} celdas experimentales.</>
          : <>Sin cobertura de esta fuente: no se le asigna ningún valor.</>}
      </p>
      <SemaforoCelda narr={narr} cell={cell} fuente={fuente} tMs={tMs} onSeek={onSeek} esOrigen={esOrigen} />
      <h3>Detecciones FIRMS de la reproducción</h3>
      <dl className="mon-kv" data-testid="exp-det">
        <div><dt>Dentro de la celda hasta ahora</dt><dd>{det.length}</dd></div>
        <div><dt>Primera</dt><dd>{det[0] ? fmtChile(parseT(det[0].t)) : "ninguna aún"}</dd></div>
        <div><dt>Registro 2021-2026 (otros eventos incluidos)</dt><dd>{c.firms2021a2026}</dd></div>
      </dl>
      <p className="mon-note">Una detección es un píxel térmico: no es área quemada ni identifica el origen.</p>
    </div>
  );
}
