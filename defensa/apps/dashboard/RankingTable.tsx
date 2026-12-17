"use client";

import { useMemo, useState } from "react";
import type { Snapshot } from "@shared/schemas/types";
import type { Provenance } from "@shared/platform/providers";
import type { RankingContract } from "./contracts";
import { filterRankedRows, formatScore, type RankedCell, type RankingFilter } from "./ranking";

export const RANKING_ROTULO = "No representa riesgo actual; score relativo, no probabilidad calibrada.";

const MODE_LABEL: Record<Provenance["mode"], string> = {
  historico: "Histórico (snapshot)",
  experimental: "Experimental",
  conectado: "Conectado (backend)",
};

/** Estado científico según procedencia: jamás se asume validación no informada. */
export function scientificStatusLabel(p: Provenance): string {
  if (p.scientificModelValidation === false) return "Sin validación científica (false en el contrato)";
  if (p.scientificModelValidation === true) return "Validación científica declarada por el servicio";
  return "No informado en la fuente (no se asume validación)";
}

/**
 * RankingTable (DEF-02 §6): ranking retrospectivo del instante T. El rango
 * es el del servicio; no se recalcula. Score con 4 decimales.
 */
export function RankingTable({
  snap,
  ranked,
  selected,
  onSelect,
  provenance,
}: {
  snap: Snapshot<RankingContract>;
  ranked: readonly RankedCell[];
  selected: string | null;
  onSelect: (id: string) => void;
  /** Procedencia del proveedor (FULLSTACK-02). Si falta, se rotula el snapshot. */
  provenance?: Provenance;
}) {
  const p = provenance;
  const horizon = p?.horizonHours ?? (snap.valor.horizon_hours > 0 ? snap.valor.horizon_hours : null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RankingFilter>("todas");
  const visible = useMemo(() => filterRankedRows(ranked, query, filter), [ranked, query, filter]);
  return (
    <div className="ranking">
      <p className="ranking__head">
        <strong className="badge badge--retro">
          {p?.mode === "conectado" ? (p.freshness ?? "CONECTADO") : "◆ RETROSPECTIVO"}
        </strong>{" "}
        Instante T = <span className="mono">{snap.valor.forecast_time}</span> · horizonte{" "}
        {horizon !== null ? `${horizon} h` : "—"} · <span className="mono">{snap.valor.model_version}</span>
      </p>
      {p ? (
        <dl className="ranking__provenance" data-testid="ranking-provenance">
          <dt>Modo de datos</dt>
          <dd>{MODE_LABEL[p.mode]}</dd>
          <dt>Modelo</dt>
          <dd className="mono">{p.modelVersion ?? "—"}</dd>
          <dt>Procedencia</dt>
          <dd className="mono">{p.source}</dd>
          <dt>Timestamp meteorológico declarado en el ranking</dt>
          <dd className="mono">{p.observedAt ?? "—"}</dd>
          <dt>Horizonte</dt>
          <dd>{p.horizonHours !== null ? `${p.horizonHours} h` : "—"}</dd>
          <dt>Estado científico</dt>
          <dd>{scientificStatusLabel(p)}</dd>
          {p.freshness ? (
            <>
              <dt>Frescura</dt>
              <dd>{p.freshness}</dd>
            </>
          ) : null}
          {p.inputsFingerprint ? (
            <>
              <dt>Huella de insumos</dt>
              <dd className="mono" title={p.inputsFingerprint}>{p.inputsFingerprint.slice(0, 12)}…</dd>
            </>
          ) : null}
        </dl>
      ) : null}
      <p className="label-strong" data-testid="ranking-rotulo">
        {RANKING_ROTULO}
      </p>
      <div className="ranking__tools">
        <label>
          Buscar celda
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="VP-…"
            data-testid="ranking-search"
          />
        </label>
        <label>
          Filtro de empates
          <select value={filter} onChange={(e) => setFilter(e.target.value as RankingFilter)} data-testid="ranking-filter">
            <option value="todas">Todas</option>
            <option value="empatadas">Solo empatadas</option>
            <option value="sin_empate">Sin empate</option>
          </select>
        </label>
        <output aria-live="polite" data-testid="ranking-visible-count">
          {visible.length} de {ranked.length} celdas
        </output>
      </div>
      <div className="table-scroll">
        <table className="ranking__table" data-testid="ranking-table">
          <thead>
            <tr>
              <th scope="col">Posición ordinal</th>
              <th scope="col">Rango compartido</th>
              <th scope="col">Celda</th>
              <th scope="col">Score relativo</th>
              <th scope="col">Grupo de empate</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.cell_id} className={r.cell_id === selected ? "is-selected" : undefined} data-rank-row={r.cell_id} aria-selected={r.cell_id === selected}>
                <td className="mono">{r.rank}</td>
                <td className="mono">{r.display_rank}</td>
                <td>
                  <button type="button" className="linklike" onClick={() => onSelect(r.cell_id)}>
                    {r.cell_id}
                  </button>
                </td>
                <td className="mono">{formatScore(r.score)}</td>
                <td>{r.tieSize > 1 ? `G${r.tieGroup} · ${r.tieSize} celdas empatadas` : "—"}</td>
              </tr>
            ))}
            {visible.length === 0 ? (
              <tr>
                <td colSpan={5}>Sin coincidencias para la búsqueda/filtro aplicados. No se muestran filas inventadas.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
