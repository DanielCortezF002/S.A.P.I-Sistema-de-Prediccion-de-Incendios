"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { megaevento20240203, riskCells } from "@shared/data";
import { bboxUnion, cellSize } from "@shared/geo/geo-core";
import {
  createRankingProvider, provenanceFromRanking, rankingDataToSnapshot, readPublicEnv, resolveDataMode,
  type RankingDataResult,
} from "@shared/platform/providers";
import { historicalRanking } from "@shared/platform/retrospective";
import { CutSelector, LEGACY_DAY, RANKING_TIME } from "./CutSelector";
import type { DashboardSources } from "./contracts";
import { CellMatrix } from "./CellMatrix";
import { GridMap } from "./GridMap";
import { GridSelector } from "./GridSelector";
import { LocatePoint } from "./LocatePoint";
import { SNAPSHOT_REQUESTS } from "./pending";
import { formatScore, rankBand, withTieGroups } from "./ranking";
import { RANKING_ROTULO, RankingTable } from "./RankingTable";
import { dashboardSources } from "./sources";
import { STATION_NOTE, StationPanel } from "./StationPanel";
import { PendingBody, PendingTag, SnapTag, Visual } from "./Visual";

const CELL_HASH = /^#celda\/(VP-\d{3})$/;

/**
 * Dashboard operativo (DEF-02 §2), fase 1: SAPI Risk (50 celdas).
 * Selección sincronizada mapa ↔ matriz ↔ ranking ↔ panel, sin recarga.
 * Enlace profundo: /dashboard/#celda/VP-038
 */
export function DashboardShell({ sources = dashboardSources }: { sources?: DashboardSources }) {
  const snap = riskCells;
  const cells = snap.valor.cells;
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      const m = CELL_HASH.exec(window.location.hash);
      const id = m?.[1];
      setSelected(id && cells.some((c) => c.cell_id === id) ? id : null);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [cells]);

  const select = useCallback((id: string) => {
    setSelected(id);
    window.history.replaceState(null, "", `#celda/${id}`);
  }, []);

  const env = useMemo(() => readPublicEnv(), []);
  const { mode } = useMemo(() => resolveDataMode(env), [env]);
  const conectado = mode === "conectado";
  const [request, setRequest] = useState({
    instant: conectado ? null : sources.ranking?.valor.forecast_time ?? RANKING_TIME,
  });
  const { instant } = request;
  const [resolution, setResolution] = useState<{ request: typeof request; result: RankingDataResult } | null>(null);
  const remote = resolution?.request === request ? resolution.result : null;
  useEffect(() => {
    if (mode === "historico") return;
    let cancelled = false;
    const provider = createRankingProvider(env);
    void provider.ranking(request.instant ?? undefined).then((result) => {
      if (!cancelled) setResolution({ request, result });
    });
    return () => { cancelled = true; };
  }, [env, mode, request]);

  const historical = mode === "historico" && instant
    ? historicalRanking(sources.ranking, { forecast_time: instant, horizon_hours: 6 })
    : null;
  const ranking = remote?.kind === "ok" || remote?.kind === "datos_desactualizados"
    ? rankingDataToSnapshot(remote.data, remote.provenance)
    : historical;
  const rankingProvenance = remote?.provenance ?? (historical
    ? provenanceFromRanking({
        mode: "historico",
        providerId: "snapshot",
        source: `snapshot ${historical.id} · ${historical.fuente.ruta} @ ${historical.fuente.sha_origen}`,
        clase: historical.clase,
      }, historical.valor)
    : null);
  const station = instant && sources.station && (sources.station.decision_t?.instante_t ?? sources.station.valor.momento_utc) === instant
    ? sources.station
    : null;
  const legacyDay = instant?.slice(0, 10) === LEGACY_DAY ? megaevento20240203 : null;

  const ranked = useMemo(() => (ranking ? withTieGroups(ranking.valor.cells) : null), [ranking]);
  const rankedById = useMemo(() => (ranked ? new Map(ranked.map((r) => [r.cell_id, r])) : null), [ranked]);
  const bands = useMemo(
    () => (ranked ? new Map(ranked.map((r) => [r.cell_id, rankBand(r.display_rank, ranked.length)])) : undefined),
    [ranked],
  );

  const cell = cells.find((c) => c.cell_id === selected);
  const rsel = selected ? rankedById?.get(selected) : undefined;
  const frame = bboxUnion(cells);
  const size = cellSize(snap.valor.source.constants);
  const riskTag = <SnapTag snap={snap} />;
  const R = SNAPSHOT_REQUESTS;
  const providerState = remote ?? {
    kind: "loading" as const,
    provenance: provenanceFromRanking({ mode, providerId: conectado ? "backend" : "experimental", source: "Consulta de ranking", clase: null }, {}),
  };
  const providerStateTitle: Record<RankingDataResult["kind"], string> = {
    loading: "Consultando el proveedor de ranking…",
    ok: "Ranking conectado",
    datos_desactualizados: "Datos desactualizados (los muestra el propio servicio)",
    datos_ausentes: "Datos ausentes en el servicio",
    servicio_no_disponible: "Servicio no disponible",
    error: "Error del servicio conectado",
    no_configurado: "Servicio no configurado",
  };

  return (
    <div className="dashboard">
      <GridSelector />
      <CutSelector instant={instant} onSelect={(instant) => setRequest({ instant })}
        {...(conectado ? { onLatest: () => setRequest({ instant: null }) } : {})} />
      <div className="dashboard__main">
        <Visual
          id="mapa"
          title="Mapa SAPI Risk"
          tags={
            <>
              {riskTag}
              {ranking ? <SnapTag snap={ranking} /> : <PendingTag req={R.ranking} />}
            </>
          }
        >
          <p className="dashboard__grid-label" data-testid="area-label">
            <strong>SAPI Risk</strong> (sistema académico) · 50 celdas · área de celda {size.label}
          </p>
          <GridMap cells={cells} selected={selected} onSelect={select} {...(bands ? { bands } : {})} />
          <p className="small">
            Marcador en el centroide de cada celda. Encuadre = unión de las 50 celdas:{" "}
            <span className="mono">{frame.join(", ")}</span>.{" "}
            {ranking
              ? "Relleno por banda de rango (1 = rangos más altos), no por probabilidad."
              : conectado
                ? "Sin relleno: ranking conectado no disponible (ver estado del ranking)."
                : "Sin relleno: ranking pendiente para el corte seleccionado."}
          </p>
          <LocatePoint cells={cells} onSelect={select} />
        </Visual>

        <Visual id="matriz" title="Matriz 10 × 5 · grupos de empate" tags={<>{riskTag}{ranking ? <SnapTag snap={ranking} /> : <PendingTag req={R.ranking} />}</>}>
          <CellMatrix cells={cells} selected={selected} onSelect={select} ranked={rankedById} />
          {ranking ? (
            <p className="small">Las celdas con score idéntico comparten grupo (G#) y contorno discontinuo.</p>
          ) : mode !== "historico" ? (
            <p className="small" data-testid="matrix-provider-state">
              {providerStateTitle[providerState.kind]}. La matriz conserva la grilla sin rangos.
            </p>
          ) : (
            <PendingBody req={R.ranking} />
          )}
        </Visual>
      </div>

      <aside className="dashboard__side">
        <Visual id="celda" title={cell ? `Celda ${cell.cell_id}` : "Celda"} tags={<>{riskTag}{rsel && ranking ? <SnapTag snap={ranking} /> : null}</>}>
          <div aria-live="polite" data-testid="cell-panel">
            {cell ? (
              <>
                <h3>{cell.cell_id}</h3>
                <dl>
                  <dt>Fila / columna</dt>
                  <dd>
                    {cell.row} / {cell.col}
                  </dd>
                  <dt>Centroide (lon, lat)</dt>
                  <dd className="mono">
                    {cell.centroid[0].toFixed(5)}, {cell.centroid[1].toFixed(5)}
                  </dd>
                  <dt>Rectángulo [O, S, E, N]</dt>
                  <dd className="mono">{cell.bbox.join(", ")}</dd>
                  {rsel ? (
                    <>
                      <dt>Posición ordinal (única, del servicio)</dt>
                      <dd className="mono">{rsel.rank} de 50</dd>
                      <dt>Rango compartido (display, método min)</dt>
                      <dd className="mono">
                        {rsel.display_rank} · score {formatScore(rsel.score)}
                        {rsel.tieSize > 1 ? ` · G${rsel.tieGroup} (${rsel.tieSize} empatadas): comparten rango mostrado, no posición ordinal` : ""}
                      </dd>
                    </>
                  ) : null}
                </dl>
                <p className="note">Meteorología: regional (estación 330007), no por celda.</p>
              </>
            ) : (
              <p>
                Selecciona una celda (mapa, matriz o ranking; clic o Enter) o abre <code>#celda/VP-038</code>.
              </p>
            )}
          </div>
        </Visual>

        <Visual
          id="estacion"
          title="Meteorología regional · estación Rodelillo 330007"
          tags={station ? <SnapTag snap={station} /> : <PendingTag req={R.station} />}
        >
          <p className="note" data-testid="station-note">
            {STATION_NOTE}
          </p>
          {station ? <StationPanel snap={station} /> : <PendingBody req={R.station} />}
        </Visual>
        {legacyDay ? (
          <Visual id="observacion-legada" title="Observación legada FIRMS" tags={<SnapTag snap={legacyDay} />}>
            <p data-testid="legacy-observation">
              Agregado del día {legacyDay.valor.fecha} UTC · {legacyDay.valor.n_detecciones_firms} detecciones en {legacyDay.valor.n_celdas_afectadas} celdas.
              El informe da un total diario. El corte seleccionado no tiene una observación por instante en este agregado.
            </p>
            <a href="/operaciones/#reconstruccion">Ver reconstrucción y procedencia</a>
          </Visual>
        ) : null}
      </aside>

      <Visual
        id="ranking"
        className="dashboard__ranking"
        title={conectado ? "Ranking del servicio conectado" : "Ranking retrospectivo del instante T"}
        tags={ranking ? <SnapTag snap={ranking} /> : <PendingTag req={R.ranking} />}
      >
        {ranking && ranked ? (
          <RankingTable
            snap={ranking}
            ranked={ranked}
            selected={selected}
            onSelect={select}
            {...(rankingProvenance ? { provenance: rankingProvenance } : {})}
          />
        ) : mode !== "historico" ? (
          <div className="pending" data-testid="ranking-provider-state" data-kind={providerState.kind} aria-live="polite">
            <p className="pending__title">
              <strong>{providerStateTitle[providerState.kind]}.</strong>
            </p>
            {"message" in providerState ? <p>{providerState.message}</p> : null}
            <p className="small mono">
              Fuente: {providerState.provenance.source}
              {"errorType" in providerState && providerState.errorType ? ` · error_type=${providerState.errorType}` : ""}
            </p>
          </div>
        ) : (
          <>
            <p>
              <strong className="badge badge--retro">◆ RETROSPECTIVO</strong>{" "}
              <span className="label-strong" data-testid="ranking-rotulo">
                {RANKING_ROTULO}
              </span>
            </p>
            <p data-testid="ranking-cut-pending">Ranking H6 pendiente para el corte seleccionado.</p>
            <PendingBody req={R.ranking} />
          </>
        )}
      </Visual>
    </div>
  );
}
