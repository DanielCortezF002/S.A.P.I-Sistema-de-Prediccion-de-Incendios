"use client";

import { HOUR, fmtChile } from "./model.ts";
import type { NarrCell, NarrData } from "./narrative.ts";
import { ESTADO_COLOR, ESTADO_TXT, FUENTES, UMBRAL, indiceEn, persistencia, resumen, serieCelda } from "./semaforo.ts";
import type { Estado, Fuente, Serie } from "./semaforo.ts";

const nf = (x: number, k = 1) => x.toLocaleString("es-CL", { maximumFractionDigits: k });
const val = (x: number | null, unit: string) => (x === null ? "sin dato" : `${nf(x)} ${unit}`);

export function Luz({ estado }: { estado: Estado }) {
  return <span className="mon-luz" data-estado={estado}><i aria-hidden="true" style={{ background: ESTADO_COLOR[estado] }} /> {estado.toUpperCase()} · {ESTADO_TXT[estado]}</span>;
}

/** Historial completo de la celda: un tramo por muestra, con la hora actual marcada. */
function Historial({ s, tMs, onSeek }: { s: Serie; tMs: number; onSeek: (ms: number) => void }) {
  const t0 = s.muestras[0]!.ms;
  const span = s.muestras.length * s.pasoMs;
  const x = (ms: number) => ((ms - t0) / span) * 1000;
  return (
    <svg
      className="mon-hist"
      viewBox="0 0 1000 30"
      preserveAspectRatio="none"
      role="img"
      aria-label="Historial de estados de la celda en toda la ventana"
      data-testid="sem-historial"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onSeek(t0 + ((e.clientX - r.left) / r.width) * span);
      }}
    >
      {s.muestras.map((m) => (
        <rect key={m.ms} x={x(m.ms)} width={x(m.ms + s.pasoMs) - x(m.ms) + 0.3} y={m.estado === "gris" ? 18 : 24 - m.n * 7} height={m.estado === "gris" ? 12 : 6 + m.n * 7} fill={ESTADO_COLOR[m.estado]} />
      ))}
      <line x1={x(tMs)} x2={x(tMs)} y1="0" y2="30" stroke="#fff" strokeWidth="3" />
    </svg>
  );
}

export function SemaforoCelda({ narr, cell, fuente, tMs, onSeek, esOrigen }: { narr: NarrData; cell: NarrCell; fuente: Fuente; tMs: number; onSeek: (ms: number) => void; esOrigen: boolean }) {
  const def = FUENTES.find((f) => f.id === fuente)!;
  const s = serieCelda(narr, cell, fuente);
  const i = s ? indiceEn(s, tMs) : -1;
  const m = s && i >= 0 ? s.muestras[i]! : null;
  const p = s && i >= 0 ? persistencia(s, i) : null;
  const r = s ? resumen(s) : null;
  const crit = (ok: boolean | null, label: string, value: string) => (
    <li className={ok === null ? "c c--na" : ok ? "c c--on" : "c c--off"}><span aria-hidden="true">{ok === null ? "–" : ok ? "●" : "○"}</span> {label}: <b>{ok === null ? "sin dato" : ok ? "cumple" : "no cumple"}</b> <small>{value}</small></li>
  );
  const inc = fuente === "era5" && cell.nodos.era5 ? narr.meta.era5Incertidumbre[cell.nodos.era5.nodo] ?? null : null;

  return (
    <div data-testid="cell-sem">
      {esOrigen && <p className="mon-note" data-testid="sem-origen"><b>Celda del origen documentado</b> (contiene el punto del registro CONAF, publicado sin hora).</p>}
      <p className="mon-sem__now" data-testid="sem-actual"><Luz estado={m?.estado ?? "gris"} /></p>
      {s?.sinCobertura && <p className="mon-note" data-testid="sem-sin-cobertura"><b>Sin cobertura:</b> la celda queda fuera del casco de los nodos de esta fuente. El nodo más cercano está fuera de cobertura{s.km !== null ? `, a ${nf(s.km)} km` : ""}; no se muestran sus valores.</p>}
      <ul className="mon-crit" data-testid="cell-crit">
        {crit(m?.t ?? null, `T ≥ ${UMBRAL.tempC} °C`, val(m?.tempC ?? null, "°C"))}
        {crit(m?.rh ?? null, `HR ≤ ${UMBRAL.rh} %`, val(m?.rhPct ?? null, "%"))}
        {crit(m?.v ?? null, `Viento ≥ ${UMBRAL.windKmh} km/h`, val(m?.windKmh ?? null, "km/h"))}
      </ul>
      <dl className="mon-kv">
        <div><dt>Fuente (las tres variables)</dt><dd>{def.label}{s?.km !== null && s?.km !== undefined ? <small>a {nf(s.km)} km del centro de la celda</small> : null}</dd></div>
        <div><dt>Viento usado</dt><dd>{def.viento}</dd></div>
        <div><dt>Muestra vigente</dt><dd>{m ? fmtChile(m.ms) : "sin dato en este instante"}</dd></div>
        <div data-testid="sem-persist"><dt>Persistencia del estado</dt><dd>{p ? `${nf(p.mismoEstadoH, 2)} h` : "—"}</dd></div>
        <div><dt>Horas consecutivas</dt><dd data-testid="sem-consec">{p ? `3 de 3: ${nf(p.h3, 2)} h · 2 o más: ${nf(p.h2, 2)} h · 1 o más: ${nf(p.h1, 2)} h` : "—"}</dd></div>
        <div><dt>Cobertura</dt><dd data-testid="sem-cobertura">{r ? `${r.evaluables} de ${r.total} muestras con las tres variables` : "sin nodo de esta fuente"}</dd></div>
        <div><dt>Máximo en la ventana</dt><dd data-testid="sem-max">{r && r.maxN !== null ? `${r.maxN} de 3${r.maxN < 3 ? " · nunca 3 de 3" : ""}` : "no evaluable"}{r && r.maxRachaH.h2 > 0 ? <small>racha más larga con 2 o más: {nf(r.maxRachaH.h2, 2)} h</small> : null}</dd></div>
      </dl>
      {s && <Historial s={s} tMs={tMs} onSeek={onSeek} />}
      {r && (
        <p className="mon-note">
          Horas por estado: {(["verde", "amarillo", "naranja", "rojo", "gris"] as const).map((e) => `${e} ${nf(r.horas[e], 2)}`).join(" · ")}. Clic en el historial para ir a esa hora.
        </p>
      )}
      {r?.sensibilidadRafagaH !== null && r !== null && (
        <p className="mon-note" data-testid="sem-rafaga">Sensibilidad (no cambia el semáforo): si la ráfaga sustituyera al viento sostenido, {nf(r.sensibilidadRafagaH ?? 0, 2)} h cumplirían los tres criterios.</p>
      )}
      {inc && !s?.sinCobertura && <p className="mon-note">La temperatura ERA5 depende de la elevación pedida: entre series del mismo nodo difiere hasta {nf(inc.rangoMaxC)} °C y en {inc.horasCambianT30} h cambia el criterio de temperatura ({Object.values(narr.meta.era5Incertidumbre).reduce((a, x) => a + x.horasCambianT30, 0)} en los cuatro nodos). Se usa la serie del punto más cercano al centro de la celda; el criterio de temperatura no es robusto a esa elección.</p>}
      <p className="mon-sub">Las tres fuentes en este instante (no se combinan):</p>
      <ul className="mon-src" data-testid="sem-fuentes">
        {FUENTES.map((f) => {
          const o = serieCelda(narr, cell, f.id);
          const j = o ? indiceEn(o, tMs) : -1;
          const rr = o ? resumen(o) : null;
          return (
            <li key={f.id} data-testid={`sem-${f.id}`}>
              <Luz estado={o && j >= 0 ? o.muestras[j]!.estado : "gris"} />
              <small>{f.label}{o?.km !== null && o?.km !== undefined ? `, a ${nf(o.km)} km` : ""} · máximo en la ventana: {rr && rr.maxN !== null ? `${rr.maxN} de 3` : "no evaluable"}{rr && o ? ` · gris ${nf((rr.total - rr.evaluables) * (o.pasoMs / HOUR), 2)} h` : ""}</small>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
