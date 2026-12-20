"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { compass, fmtChile, fmtUTC, nearestPlace, parseT } from "./model.ts";
import type { ExtensionIndex, MonitorData, ShownHit } from "./model.ts";
import { CeldaExperimental } from "./CeldaExperimental.tsx";
import { EXPERIMENTAL } from "./experimental.ts";
import { dmcAt, narrStart, nodeAt, usoExcedeQuemado } from "./narrative.ts";
import type { NarrCell, NarrData } from "./narrative.ts";
import { SemaforoCelda } from "./SemaforoCelda.tsx";
import { dentroERA5, dentroERA5Land } from "./semaforo.ts";
import type { Fuente } from "./semaforo.ts";

const nf = (x: number, k = 1) => x.toLocaleString("es-CL", { minimumFractionDigits: 0, maximumFractionDigits: k });
const v1 = (x: number | null, unit: string, k = 1) => (x === null ? "sin dato" : `${nf(x, k)} ${unit}`);

/** Explicación breve de un apartado, a demanda: un botón «?» abre una nota en línea. */
function Tip({ id, children }: { id: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="mon-tip__btn" aria-expanded={open} aria-controls={`tip-${id}`} aria-label={`Qué significa este apartado (${id})`} onClick={() => setOpen((o) => !o)} data-testid={`tip-${id}`}>?</button>
      {open && <p className="mon-tip" id={`tip-${id}`} role="note">{children}</p>}
    </>
  );
}

export interface CellPanelProps {
  narr: NarrData;
  data: MonitorData;
  ext: ExtensionIndex;
  places: readonly { name: string; lon: number; lat: number }[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  tMs: number;
  shown: ShownHit[];
  cellIds: string[];
  fuente: Fuente;
  onSeek: (ms: number) => void;
  origen: string | null;
}

/** Ficha de transparencia de una celda: qué se sabe, de dónde viene y qué no se sabe. */
export function CellPanel({ narr, data, ext, places, selected, onSelect, tMs, shown, cellIds, fuente, onSeek, origen }: CellPanelProps) {
  const c: NarrCell | null = selected ? narr.celdas.find((x) => x.id === selected) ?? null : null;
  const isExt = !!selected && selected.startsWith("EXT");
  const isExp = !!selected && selected.startsWith("V3-");
  const conafPunto = narr.eventos.find((e) => e.id === "a-conaf")?.ancla ?? null;
  const mine = selected ? (isExt ? shown.filter((h) => ext.hitExt[h.i] === selected) : shown.filter((h) => h.cell === selected)) : [];
  const stats = {
    total: mine.length,
    h6: mine.filter((h) => h.ageH <= 6).length,
    h24: mine.filter((h) => h.ageH <= 24).length,
    first: mine[0]?.t ?? null,
    frpSum: mine.reduce((a, h) => a + (h.frp ?? 0), 0),
    frpMax: mine.reduce((a, h) => Math.max(a, h.frp ?? 0), 0),
    low: mine.filter((h) => h.conf === "l").length,
  };
  const start = narrStart(narr);
  const dmc = c ? dmcAt(narr, tMs) : null;
  const eraFuera = c ? !dentroERA5(narr, c.lat, c.lon) : false;
  const era = c?.nodos.era5 && !eraFuera ? nodeAt(narr.meteo.era5, c.nodos.era5.nodo, tMs, start) : null;
  const landFuera = c ? !dentroERA5Land(narr, c.lat, c.lon) : false;
  const land = c?.nodos.era5land && !landFuera ? nodeAt(narr.meteo.era5land, c.nodos.era5land.nodo, tMs, start) : null;
  const np = c ? nearestPlace(places, c.lon, c.lat) : null;
  const isStationCell = c?.id === narr.meta.estacionCelda;
  const wc = c ? Object.entries(c.worldcover) : [];
  const wcTot = wc.reduce((a, [, v]) => a + v, 0);
  const nat = c ? Object.entries(c.usoNatural).sort((a, b) => b[1] - a[1]) : [];
  const delHa = c?.ha.emsr715Del ?? null;
  const exceso = c ? usoExcedeQuemado(c) : 0;
  const hasDmg = c ? c.dano.posible + c.dano.danado + c.dano.destruido > 0 : false;

  return (
    <section data-testid="cell">
      <h2>{isExt ? "Celda de la extensión" : isExp ? "Celda experimental" : "Celda"} {selected ?? "—"}</h2>
      <label className="mon-sel mon-sel--block">
        Seleccionar celda
        <select value={selected ?? ""} onChange={(e) => onSelect(e.target.value || null)} data-testid="cellselect">
          <option value="">Ninguna</option>
          <optgroup label="Matriz académica">
            {cellIds.map((id) => (<option key={id} value={id}>{id}</option>))}
          </optgroup>
          <optgroup label="Extensión descriptiva (con detecciones)">
            {ext.cells.map((x) => (<option key={x.id} value={x.id}>{x.id}</option>))}
          </optgroup>
          <optgroup label="Matriz experimental V3-01">
            {EXPERIMENTAL.celdas.map((x) => (<option key={x.id} value={x.id}>{x.id}</option>))}
          </optgroup>
        </select>
      </label>
      {isExp && selected ? (
        <CeldaExperimental narr={narr} data={data} id={selected} fuente={fuente} tMs={tMs} onSeek={onSeek} origen={conafPunto} />
      ) : !selected || !c ? (
        <p className="mon-note">Haz clic en una celda del mapa o elígela arriba: verás su procedencia, las detecciones disponibles, la superficie afectada verificable, el uso del suelo y los límites de lo que se sabe.</p>
      ) : (
        <div className="mon-cp" data-testid="cell-detail">
          {isExt && <p className="mon-note"><span className="mon-badge mon-badge--viz">EXTENSIÓN DESCRIPTIVA</span> No pertenece a la matriz académica de 50 celdas. Sus detecciones no se atribuyen a un mismo incendio.</p>}

          <h3>Identificación <Tip id="ident">Cada celda es un rectángulo de la malla de 0,0411° × 0,035° (≈4 km × 4 km). Las casillas EXT usan la misma malla fuera de la matriz. El lugar OSM es solo una referencia para orientarse.</Tip></h3>
          <dl className="mon-kv">
            <div><dt>Identificador</dt><dd data-testid="cell-id">{c.id}{c.tipo === "extension" ? ` (extensión; contrato: ${c.idContrato})` : ""}</dd></div>
            <div><dt>Hora histórica</dt><dd data-testid="cell-time">{fmtChile(tMs)}<small>{fmtUTC(tMs)}</small></dd></div>
            {isStationCell && <div><dt>Nota</dt><dd><b>Contiene la estación meteorológica DMC Rodelillo (no es un foco).</b> No es una celda afectada por el fuego por este motivo.</dd></div>}
            <div><dt>Centro</dt><dd>{c.lat.toFixed(4)}, {c.lon.toFixed(4)}{np ? <small>ref. OSM: {np.name}, a {np.km.toFixed(1)} km</small> : null}</dd></div>
          </dl>

          <h3>Variables meteorológicas en este instante <Tip id="meteo">La celda no tiene sensor propio. Se muestran las mediciones del nodo más cercano de cada fuente, con su distancia; no se inventa variación entre celdas. Cada serie conserva su paso: 15 min el DMC, 1 h ERA5.</Tip></h3>
          <ul className="mon-src" data-testid="cell-meteo">
            <li>
              <span className="mon-badge mon-badge--obs">OBSERVADO</span> <b>DMC 330007</b> a {c.nodos.dmc ? `${nf(c.nodos.dmc.km)} km` : "—"}
              <small>{dmc ? `T ${v1(dmc.tempC, "°C")} · HR ${v1(dmc.rh, "%", 0)} · viento 10 min ${v1(dmc.wind10Kmh, "km/h")}${dmc.windDirFrom !== null ? ` desde ${Math.round(dmc.windDirFrom)}° ${compass(dmc.windDirFrom)}` : ""} · muestra de las ${fmtUTC(dmc.sampleMs).slice(-9)}` : "sin dato en este instante"}</small>
            </li>
            <li>
              <span className="mon-badge mon-badge--rep">REPROCESADO</span> <b>ERA5</b> nodo {c.nodos.era5?.nodo ?? "—"} a {c.nodos.era5 ? `${nf(c.nodos.era5.km)} km` : "—"}
              <small>{era ? `T ${v1(era.tempC, "°C")} · HR ${v1(era.rh, "%", 0)} · viento ${v1(era.windKmh, "km/h")}${era.windDirFrom !== null ? ` desde ${Math.round(era.windDirFrom)}°` : ""}${era.gustKmh !== null ? ` · ráfaga ${nf(era.gustKmh, 0)} km/h` : ""} · hora ${fmtUTC(era.sampleMs).slice(-9)}` : eraFuera ? "sin cobertura: nodo más cercano fuera de cobertura; no se muestran sus valores" : "sin dato en este instante"}</small>
            </li>
            <li>
              <span className="mon-badge mon-badge--rep">REPROCESADO</span> <b>ERA5-Land</b> nodo {c.nodos.era5land?.nodo ?? "—"} a {c.nodos.era5land ? `${nf(c.nodos.era5land.km)} km` : "—"}
              <small>{land ? `T ${v1(land.tempC, "°C")} · HR ${v1(land.rh, "%", 0)} · sin viento en el archivo del contrato` : landFuera ? "sin cobertura: nodo más cercano fuera de cobertura; no se muestran sus valores" : "sin dato en este instante"}</small>
            </li>
          </ul>
          <h3>Semáforo meteorológico <Tip id="sem">T ≥ 30 °C, HR ≤ 30 % y viento ≥ 30 km/h, los tres de una misma fuente e instante. Verde 0 de 3 · amarillo 1 · naranja 2 · rojo 3 · gris si falta una variable. Describe la meteorología: no es probabilidad de incendio y verde no significa «seguro».</Tip></h3>
          <SemaforoCelda narr={narr} cell={c} fuente={fuente} tMs={tMs} onSeek={onSeek} esOrigen={c.id === origen} />

          <h3>Procedencia <Tip id="prov">OBSERVADO = medición o detección directa. REPROCESADO = reanálisis o producto procesado. BASE = cartografía de fondo. En esta ficha no hay valores simulados.</Tip></h3>
          <ul className="mon-src">
            <li><span className="mon-badge mon-badge--obs">OBSERVADO</span> DMC 330007 (datos/meteo_dmc_15min.csv) · NASA FIRMS VIIRS (detecciones)</li>
            <li><span className="mon-badge mon-badge--rep">REPROCESADO</span> ERA5 y ERA5-Land (reanálisis) · Copernicus EMSR715 y EMSN188 (posteriores al evento) · ESA WorldCover 2021</li>
            <li><small>SHA-256 del contrato: {narr.meta.manifiestos.superficie.sha256.slice(0, 12)}… (superficie), {narr.meta.manifiestos.c303030.sha256.slice(0, 12)}… (30-30-30)</small></li>
          </ul>

          <h3>Detecciones disponibles <Tip id="det">Cuenta de detecciones FIRMS VIIRS (píxel ≈ 375 m) hasta la hora seleccionada. Una detección es un pixel térmico: no es una ignición ni mide la superficie quemada. Los totales pueden subir y bajar en las ventanas de 6 y 24 h.</Tip></h3>
          <dl className="mon-kv" data-testid="cell-det">
            <div><dt>Detecciones hasta ahora</dt><dd>{stats.total}</dd></div>
            <div><dt>Últimas 6 h / 24 h</dt><dd>{stats.h6} / {stats.h24}</dd></div>
            <div><dt>Primera detección</dt><dd>{stats.first ? fmtUTC(parseT(stats.first)) : "ninguna aún"}</dd></div>
            <div><dt>FRP acumulado / máximo</dt><dd>{nf(stats.frpSum)} / {nf(stats.frpMax)} MW</dd></div>
            <div><dt>Confianza baja</dt><dd>{stats.low}</dd></div>
          </dl>

          <h3>Superficie afectada verificable <Tip id="sup">Hectáreas del perímetro final de Copernicus EMSR715 dentro de la celda, medidas con imágenes posteriores al evento. Es un resultado final: no dice cuándo se quemó cada parte ni muestra el avance hora a hora.</Tip></h3>
          <dl className="mon-kv" data-testid="cell-sup">
            <div><dt>EMSR715 DEL v2</dt><dd>{delHa === null ? "sin dato" : `${nf(delHa, 2)} ha`}{delHa === 0 ? <small>sin superficie afectada dentro de la celda</small> : null}</dd></div>
            <div><dt>EMSR715 GRA v3</dt><dd>{c.ha.emsr715Gra === null ? "sin dato" : `${nf(c.ha.emsr715Gra, 2)} ha`}</dd></div>
            <div><dt>Edificado EMSR715 GRA (ha, otro producto)</dt><dd>{nf(c.edificado.danado, 2)} ha dañado · {nf(c.edificado.destruido, 2)} destruido · {nf(c.edificado.posiblementeDanado, 2)} posiblemente dañado</dd></div>
            <div><dt>Edificaciones EMSN188</dt><dd data-testid="cell-dano">{hasDmg ? `destruidas: ${nf(c.dano.destruido, 0)} · dañadas: ${nf(c.dano.danado, 0)} · posible daño: ${nf(c.dano.posible, 0)}` : "ninguna evaluada con daño"}</dd></div>
            <div><dt>Asentamientos</dt><dd>{c.asentamientos.n} polígonos · {nf(c.asentamientos.areaHa, 2)} ha</dd></div>
          </dl>

          <h3>Uso del suelo <Tip id="uso">Arriba: cobertura natural de Copernicus EMSR715 dentro del perímetro quemado de la celda (en ha; adenda V2.3, recortada al perímetro). Abajo: ESA WorldCover 2021 sobre toda la celda (previo al evento). Son clasificaciones distintas y no son comparables entre sí.</Tip></h3>
          <div data-testid="cell-uso">
            {exceso > 0 ? (
              <p className="mon-note" data-testid="uso-no-es-quemado">La tabla por celda mide más que lo quemado: aquí excede en {nf(exceso, 1)} ha a lo quemado dentro del perímetro ({nf(delHa ?? 0, 1)} ha). No se muestra como superficie afectada.</p>
            ) : nat.length === 0 ? <p className="mon-note">Sin cobertura natural dentro del perímetro quemado en esta celda.</p> : (
              <ul className="mon-bars">{nat.map(([k, v]) => (<li key={k}><span>{k}</span><i style={{ width: `${Math.min(100, (v / Math.max(...nat.map((n) => n[1]))) * 100)}%` }} /><b>{nf(v, 1)} ha</b></li>))}</ul>
            )}
            {c.usoCapaCompletaHa - Object.values(c.usoNatural).reduce((a, b) => a + b, 0) > 0.5 && (
              <p className="mon-note" data-testid="uso-capa-completa">La capa de cobertura completa mide {nf(c.usoCapaCompletaHa, 2)} ha en esta celda; la parte no quemada no se cuenta como afectada.</p>
            )}
            <p className="mon-note" data-testid="uso-total">Todo el perímetro (V2.5): {nf(narr.meta.usoDentroDelPerimetro.sumaHa, 2)} ha de cobertura, de ellas {nf(narr.meta.usoDentroDelPerimetro.bosqueHa, 2)} ha de bosque.</p>
            <p className="mon-sub">WorldCover 2021 (celda completa, {nf(wcTot, 0)} ha):</p>
            <ul className="mon-bars mon-bars--wc">{wc.sort((a, b) => b[1] - a[1]).map(([k, v]) => (<li key={k}><span>{k}</span><i style={{ width: `${(v / (wcTot || 1)) * 100}%` }} /><b>{nf(v, 0)} ha</b></li>))}</ul>
          </div>

          <h3>Calidad y límites <Tip id="cal">Lo que esta ficha no permite concluir. Léelo antes de citar una cifra.</Tip></h3>
          <ul className="mon-lim" data-testid="cell-lim">
            <li>El nodo meteorológico más cercano está a {c.nodos.dmc ? `${nf(c.nodos.dmc.km)} km (DMC)` : "—"} y {c.nodos.era5 ? `${nf(c.nodos.era5.km)} km (ERA5, rejilla de 0,25°)` : "—"}: no representa laderas ni quebradas.</li>
            <li>El perímetro y los daños son posteriores al evento: no son evidencia horaria ni muestran el avance.</li>
            <li>ERA5-Land no trae viento en el archivo; las ráfagas solo existen en ERA5.</li>
            <li>FIRMS no detecta bajo nubes ni entre pasadas; las detecciones de confianza baja se marcan.</li>
            <li>Daño EMSN188 por fotointerpretación de imagen posterior (damage_gra 1 = posible daño, 2 = dañado, 3 = destruido; Informe Técnico, Tabla 4-1).</li>
            {isExt && <li>Casilla de la extensión descriptiva: no pertenece a la matriz académica.</li>}
            {c.nodos.era5?.nodoContrato === "calculado por el monitor" && <li>El contrato no trae la cobertura de nodos de las casillas EXT: el nodo más cercano lo calcula el monitor (distancia plana al centro de la casilla).</li>}
          </ul>
        </div>
      )}
    </section>
  );
}
