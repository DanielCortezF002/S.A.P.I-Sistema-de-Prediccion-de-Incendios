"use client";

import { useState } from "react";
import type { CutH6, RankingOP19, ScoreH6 } from "./op19.ts";
import { rankColor } from "./op19.ts";

export const H6_LIMITES = [
  "Ejercicio dentro de muestra. El Modelo D entrenó con este período.",
  "Datos reprocesados. FIRMS estándar (SP).",
  "Disponibilidad operacional original sin acreditar. DMC sin hora de publicación.",
  "Solo 50 celdas académicas.",
  "Origen reportado fuera de cobertura.",
  "Score relativo, no probabilidad calibrada.",
];

const utc = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
const PAGE_SIZE = 10;

function Grupos({ rows, selected, onSelect }: { rows: readonly ScoreH6[]; selected: string | null; onSelect?: (id: string) => void }) {
  const [openRanks, setOpenRanks] = useState<Set<number>>(() => new Set([1]));
  const [pages, setPages] = useState<Record<number, number>>({});
  const groups = [...new Set(rows.map((row) => row.display_rank))];
  return <div className="op23-h6-groups" aria-label="Posiciones y empates" data-testid="h6-grupos">
    {groups.map((rank) => {
      const members = rows.filter((row) => row.display_rank === rank);
      const page = Math.min(pages[rank] ?? 0, Math.max(0, Math.ceil(members.length / PAGE_SIZE) - 1));
      const rowsOnPage = members.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
      const open = openRanks.has(rank);
      return <section className="op23-h6-group" key={rank} data-testid={`h6-grupo-r${rank}`}>
        <button type="button" className="op23-h6-group__toggle" aria-expanded={open} onClick={() => setOpenRanks((old) => { const next = new Set(old); if (next.has(rank)) next.delete(rank); else next.add(rank); return next; })}>
          <span><i style={{ color: rankColor(rank, groups) }} aria-hidden="true">◆</i> <b>R{rank}</b> · {members.length === 1 ? "1 celda" : `${members.length} celdas empatadas`}</span>
          <small>{members[0]?.score.toPrecision(7)} {open ? "−" : "+"}</small>
        </button>
        {open && <div className="op23-h6-group__body">
          <ul>
            {rowsOnPage.map((row) => <li key={row.cell_id}>
              <button type="button" className="op23-h6-cell" aria-pressed={selected === row.cell_id} onClick={() => onSelect?.(row.cell_id)} data-testid={`h6-row-${row.cell_id}`}>
                <b>{row.cell_id}</b><span>{row.score.toPrecision(7)}</span>
              </button>
            </li>)}
          </ul>
          {members.length > PAGE_SIZE && <nav className="op23-h6-pages" aria-label={`Páginas de celdas R${rank}`}>
            <button type="button" disabled={page === 0} onClick={() => setPages((old) => ({ ...old, [rank]: Math.max(0, page - 1) }))}>Anterior</button>
            <span>{page + 1}/{Math.ceil(members.length / PAGE_SIZE)}</span>
            <button type="button" disabled={(page + 1) * PAGE_SIZE >= members.length} onClick={() => setPages((old) => ({ ...old, [rank]: page + 1 }))}>Siguiente</button>
          </nav>}
        </div>}
      </section>;
    })}
  </div>;
}

export function PriorizacionH6({ ranking, cut, checked, onToggle, selected, onSelect, modoDefensa = false, op24 = false, vistaDoble = false }: {
  ranking: RankingOP19;
  cut: CutH6 | null;
  checked: boolean;
  onToggle: () => void;
  selected: string | null;
  onSelect?: (id: string) => void;
  modoDefensa?: boolean;
  op24?: boolean;
  vistaDoble?: boolean;
}) {
  const [vista, setVista] = useState<"priorizacion" | "metodologia">("priorizacion");
  const row = cut?.rows.find((item) => item.cell_id === selected);
  const first = cut?.rows.filter((item) => item.display_rank === 1) ?? [];
  return (
    <section className="op19-h6" aria-labelledby="op19-h6-title" data-testid="h6-panel">
      <h2 id="op19-h6-title">{op24 ? "Priorización territorial H6 — Modelo D" : "Priorización exploratoria H6"}</h2>
      {vistaDoble && <nav className="op24-h6-views" aria-label="Vistas de priorización H6">
        <button type="button" aria-pressed={vista === "priorizacion"} onClick={() => setVista("priorizacion")} data-testid="h6-vista-priorizacion">Priorización</button>
        <button type="button" aria-pressed={vista === "metodologia"} onClick={() => setVista("metodologia")} data-testid="h6-vista-metodologia">Metodología</button>
      </nav>}
      {!op24 && ranking.status === "passed" && <label>
        <input type="checkbox" checked={checked} onChange={onToggle} data-testid="h6-toggle" /> Mostrar rangos en el mapa
      </label>}
      {op24 && <p className="op24-h6-warning" data-testid="h6-advertencia">Ejercicio exploratorio dentro de la muestra de entrenamiento. El ranking representa prioridades relativas, no probabilidades de incendio ni una predicción validada.</p>}
      {op24 && vistaDoble && vista === "metodologia" && <section className="op24-h6-method" data-testid="h6-metodologia">
        <p><b>Algoritmo:</b> HistGradientBoostingClassifier · aprendizaje supervisado con árboles secuenciales.</p>
        <p><b>Entradas declaradas:</b> 25 variables: DMC 20, DEM 3 y FIRMS 2.</p>
        <p><b>Objetivo:</b> etiqueta binaria H6. El score ordena celdas en términos relativos; no es probabilidad calibrada.</p>
        <p><b>Fuentes:</b> DMC (meteorología), DEM (topografía) y FIRMS (detecciones térmicas).</p>
        <ul className="op19-limit" aria-label="Metodología y límites del ejercicio">
          {H6_LIMITES.map((limite) => <li key={limite}>{limite}</li>)}
          <li>El corte se calcula para el instante histórico mostrado y el horizonte cubre las seis horas siguientes.</li>
          <li>Los puntajes iguales conservan el mismo rango; no se fuerza un orden dentro de un empate.</li>
          <li>Los cortes históricos son reprocesados y no acreditan disponibilidad operacional en 2024.</li>
        </ul>
      </section>}
      {op24 && !vistaDoble && <details className="op24-h6-method" data-testid="h6-metodologia">
        <summary>Ver metodología y limitaciones</summary>
        <ul className="op19-limit" aria-label="Metodología y límites del ejercicio">{H6_LIMITES.map((limite) => <li key={limite}>{limite}</li>)}</ul>
      </details>}
      {!op24 && <ul className="op19-limit" aria-label="Límites del ejercicio">
        {H6_LIMITES.map((limite) => <li key={limite}>{limite}</li>)}
      </ul>}
      {ranking.status === "passed" && (op24 || checked) && (!vistaDoble || vista === "priorizacion") && (
        cut ? <div data-testid="h6-corte" data-t={cut.t_utc}>
          <p><b>Corte {utc(cut.t_utc)}</b>{modoDefensa ? <> · Horizonte 6 h<br />{cut.score_levels} niveles exactos · 50 celdas</> : <><br />Visible hasta {utc(cut.end_utc)} (excluido)<br />{cut.score_levels} niveles exactos · 50 celdas<br />Horizonte: 6 horas · R = posición compartida</>}</p>
          <p data-testid="h6-r1-summary"><b>R1:</b> {first.length} {first.length === 1 ? "celda" : "celdas empatadas"}{first[0] ? ` · score ${first[0].score.toPrecision(7)}` : ""}</p>
          {modoDefensa ? <Grupos rows={cut.rows} selected={selected} onSelect={onSelect} /> : <>
            <ol className="op19-groups" aria-label="Niveles de score y empates" tabIndex={0}>
              {[...new Set(cut.rows.filter((item) => item.rank === item.display_rank).map((item) => item.display_rank))].map((rank) => {
                const members = cut.rows.filter((item) => item.display_rank === rank);
                return <li key={rank}><i style={{ color: rankColor(rank, [...new Set(cut.rows.map((item) => item.display_rank))]) }} aria-hidden="true">◆</i> <b>R{rank}</b> · {members[0]?.score.toPrecision(7)} · {members.length === 1 ? "1 celda" : `${members.length} empatadas`}</li>;
              })}
            </ol>
            <details className="op22-h6-lista" data-testid="h6-lista">
              <summary>Inspeccionar las 50 celdas</summary>
              <ol>{cut.rows.map((item) => <li key={item.cell_id}>
                <button type="button" aria-pressed={selected === item.cell_id} onClick={() => onSelect?.(item.cell_id)} data-testid={`h6-row-${item.cell_id}`}>
                  <b>R{item.display_rank}</b><span>{item.cell_id}</span><small>{item.score.toPrecision(7)} · {item.tie_group_size > 1 ? `${item.tie_group_size} empatadas` : "posición única"}</small>
                </button>
              </li>)}</ol>
            </details>
          </>}
          {selected && <p data-testid="h6-celda">{row ? <><b>{row.cell_id} · R{row.display_rank}</b> · {row.score.toPrecision(7)} · grupo de {row.tie_group_size}</> : `${selected} queda fuera de la cobertura H6`}</p>}
        </div> : <p data-testid="h6-sin-corte">No existe un corte H6 disponible para este instante histórico.</p>
      )}
      {ranking.status === "failed" && ranking.reference && (
        <details data-testid="h6-referencia">
          <summary>Ranking reproducible de septiembre de 2026</summary>
          <p>{utc(ranking.reference.t_utc)} · referencia en tabla separada del mapa histórico.</p>
          <Grupos rows={ranking.reference.rows} selected={selected} />
        </details>
      )}
    </section>
  );
}
