"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  experimentAbcdH6, lstmViability, megaevento20240203, modelDMetadata, rankingT, riskCells, station330007T, xgboostMetrics,
} from "@shared/data";
import { bboxUnion, cellSize } from "@shared/geo/geo-core";
import {
  BackendRankingProvider, platformProviders, provenanceFromRanking, readPublicEnv, resolveDataMode,
} from "@shared/platform/providers";
import { DataTag } from "@shared/ui/DataTag";
import { filterRankedRows, fmt, formatScore, withTieGroups, type RankingFilter } from "@dashboard/ranking";
import {
  cellsFeatureCollection, hhmmUtc, layerCatalog, megaeventoClaves, modelCatalog, reconstructionTimeline, sourceCatalog,
  type LayerId, type ModelEntry,
} from "./model";
import { CutSelector, LEGACY_DAY, LEGACY_DAY_START, RANKING_TIME } from "@dashboard/CutSelector";
import { STATION_NOTE, StationPanel } from "@dashboard/StationPanel";
import { historicalRanking } from "@shared/platform/retrospective";
import { OpsMap } from "./OpsMap";

type View = "mapa" | "reconstruccion" | "modelos" | "datos" | "plataforma";
const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: "mapa", label: "Mapa operacional", icon: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15" },
  { id: "reconstruccion", label: "Reconstrucción 2024", icon: "M12 7v5l3 3 M3 12a9 9 0 1 0 3-6.7 M3 4v4h4" },
  { id: "modelos", label: "Modelos", icon: "M4 19V9 M10 19V5 M16 19v-7 M22 19H2" },
  { id: "datos", label: "Centro de datos", icon: "M4 4h16v4H4z M4 10h16v4H4z M4 16h16v4H4z M8 6h.01 M8 12h.01 M8 18h.01" },
  { id: "plataforma", label: "Plataforma", icon: "M4 6h16v4H4z M4 14h16v4H4z M8 8h.01 M8 16h.01" },
];

const HASH = /^#(mapa|reconstruccion|modelos|datos|plataforma)(?:\/(VP-\d{3}))?$/;

function Icon({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const ESTADO_CLASS: Record<ModelEntry["estado"], string> = {
  prototipo_retrospectivo: "ok",
  preliminar: "warn",
  sin_corrida: "off",
  no_entrenado: "off",
  pendiente: "off",
};

export function OpsCenter() {
  const cells = riskCells.valor.cells;
  const frame = useMemo(() => bboxUnion(cells), [cells]);
  const models = useMemo(
    () => modelCatalog({ modelD: modelDMetadata, ranking: rankingT, experiment: experimentAbcdH6, xgboost: xgboostMetrics, lstm: lstmViability }),
    [],
  );
  const providers = useMemo(() => platformProviders(readPublicEnv()), []);
  const dataMode = useMemo(() => resolveDataMode(readPublicEnv()), []);
  const rankingProvenance = useMemo(
    () => ({
      ...provenanceFromRanking(
        {
          mode: "historico" as const,
          providerId: "snapshot",
          source: `snapshot ${rankingT.id} · ${rankingT.fuente.ruta} @ ${rankingT.fuente.sha_origen}`,
          clase: rankingT.clase,
        },
        rankingT.valor,
      ),
      scientificModelValidation: null,
    }),
    [],
  );

  const cellArea = cellSize(riskCells.valor.source.constants).label;

  const [view, setView] = useState<View>("mapa");
  const [mapCut, setMapCut] = useState(RANKING_TIME);
  const [reconstructionCut, setReconstructionCut] = useState(LEGACY_DAY_START);
  const instant = view === "reconstruccion" ? reconstructionCut : mapCut;
  const mega = instant.slice(0, 10) === LEGACY_DAY ? megaevento20240203 : null;
  const rankingAtCut = historicalRanking(rankingT, { forecast_time: instant, horizon_hours: 6 });
  const historical = view === "reconstruccion" ? null : rankingAtCut;
  const station = station330007T.decision_t?.instante_t === instant ? station330007T : null;
  const [selected, setSelected] = useState<string | null>(null);
  const [modelId, setModelId] = useState<ModelEntry["id"]>("modelo-d");
  const [opsQuery, setOpsQuery] = useState("");
  const [opsFilter, setOpsFilter] = useState<RankingFilter>("todas");
  const [probe, setProbe] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const probeBackend = useCallback(async () => {
    if (!dataMode.apiBaseUrl) {
      setProbe("no_configurado: el modo conectado no tiene URL válida; no se llamó a ningún servicio.");
      return;
    }
    setProbing(true);
    const provider = new BackendRankingProvider({ baseUrl: dataMode.apiBaseUrl });
    const health = await provider.health();
    const ranking = await provider.ranking();
    setProbing(false);
    const healthTxt =
      health.kind === "ok"
        ? `health ok (${(health.data as { status: string }).status})`
        : `health ${health.kind}${health.kind === "servicio_no_disponible" || health.kind === "error" ? ` · ${health.message}` : ""}`;
    const rankingTxt =
      ranking.kind === "ok" || ranking.kind === "datos_desactualizados"
        ? `ranking ${ranking.kind} · modelo ${ranking.provenance.modelVersion ?? "—"} · ${ranking.data.cells.length} celdas · observado ${ranking.provenance.observedAt ?? "—"}`
        : `ranking ${ranking.kind}${"message" in ranking ? ` · ${ranking.message}` : ""}`;
    setProbe(`${healthTxt} · ${rankingTxt}`);
  }, [dataMode.apiBaseUrl]);
  const [timelineSel, setTimelineSel] = useState<string>("ventana-inicio");
  const model = models.find((m) => m.id === modelId) ?? models[0]!;
  const layers = useMemo(() => layerCatalog({ ranking: !!historical, megaevento: !!mega, modeloMapa: model.salidaMapa }), [historical, model.salidaMapa, mega]);
  const [visible, setVisible] = useState<Set<LayerId>>(() => new Set(layerCatalog({ ranking: true, megaevento: true, modeloMapa: true }).filter((l) => l.porDefecto).map((l) => l.id)));

  // Hash ↔ estado (enlace profundo: /operaciones/#reconstruccion, #mapa/VP-038).
  useEffect(() => {
    const sync = () => {
      const m = HASH.exec(window.location.hash);
      if (!m) return;
      setView(m[1] as View);
      if (m[2] && cells.some((c) => c.cell_id === m[2])) setSelected(m[2]);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [cells]);

  const go = useCallback(
    (v: View, cell: string | null = selected) => {
      setView(v);
      window.history.replaceState(null, "", `#${v}${cell && v === "mapa" ? `/${cell}` : ""}`);
    },
    [selected],
  );

  const select = useCallback(
    (id: string) => {
      setSelected(id);
      window.history.replaceState(null, "", `#${view}${view === "mapa" ? `/${id}` : ""}`);
    },
    [view],
  );

  // En reconstrucción se fuerzan las celdas afectadas; el ranking solo si el modelo tiene salida espacial.
  const effectiveVisible = useMemo(() => {
    const s = new Set<LayerId>();
    for (const l of layers) if (l.disponible && visible.has(l.id)) s.add(l.id);
    if (view === "reconstruccion" && mega) {
      s.add("megaevento");
      s.delete("ranking");
    }
    return s;
  }, [layers, visible, view, mega]);

  const features = useMemo(
    () => cellsFeatureCollection(cells, model.salidaMapa ? historical?.valor ?? null : null, mega ? mega.valor.celdas_afectadas : []),
    [cells, model.salidaMapa, mega, historical],
  );

  const ranked = useMemo(() => historical ? withTieGroups(historical.valor.cells) : [], [historical]);
  const rankedVisible = useMemo(() => filterRankedRows(ranked, opsQuery, opsFilter), [ranked, opsQuery, opsFilter]);
  const sources = useMemo(() => sourceCatalog({ station: station330007T, megaevento: megaevento20240203 }), []);
  const rsel = selected ? ranked.find((r) => r.cell_id === selected) : undefined;
  const csel = selected ? cells.find((c) => c.cell_id === selected) : undefined;
  const afectadaSel = !!selected && !!mega?.valor.celdas_afectadas.includes(selected);

  const toggle = (id: LayerId) =>
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="ops" data-view={view}>
      <nav className="ops-nav" aria-label="Centro de operaciones">
        <div className="ops-nav__brand">
          <span className="ops-nav__mark" aria-hidden="true" />
          <span>
            <strong>SAPI</strong>
            <small>Inteligencia territorial</small>
          </span>
        </div>
        <ul>
          {VIEWS.map((v) => (
            <li key={v.id}>
              <button type="button" className="ops-nav__item" aria-current={view === v.id ? "page" : undefined} onClick={() => go(v.id)} data-testid={`nav-${v.id}`}>
                <Icon d={v.icon} />
                <span>{v.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="ops-nav__aux">
          <Link href="/evidencias/" className="ops-nav__item">
            <Icon d="M6 3h9l4 4v14H6z M14 3v5h5 M9 13h7 M9 17h7" />
            <span>Evidencias y manifiestos</span>
          </Link>
          <Link href="/presentacion/" className="ops-nav__item">
            <Icon d="M3 4h18v12H3z M8 20h8 M12 16v4" />
            <span>Presentación académica</span>
          </Link>
        </div>
      </nav>

      <header className="ops-bar">
        <div>
          <p className="ops-bar__eyebrow">Centro de operaciones · Región de Valparaíso</p>
          <h1 className="ops-bar__title">{VIEWS.find((v) => v.id === view)?.label}</h1>
        </div>
        <dl className="ops-bar__status">
          <div>
            <dt>Modo de datos</dt>
            <dd data-testid="data-mode">
              <span className="dot dot--ok" aria-hidden="true" />{" "}
              {dataMode.mode === "historico"
                ? "Snapshot versionado · sin red"
                : dataMode.mode === "experimental"
                  ? "Experimental · sin ranking real acreditado"
                  : dataMode.configured
                    ? "Conectado · backend configurado sin verificar"
                    : "Conectado sin URL · sin servicio activado"}
            </dd>
          </div>
          <div>
            <dt>Ranking histórico H6</dt>
            <dd className="mono">{rankingAtCut ? rankingAtCut.valor.forecast_time.replace("T", " ").replace("Z", " UTC") : "Pendiente para el corte"}</dd>
          </div>
          <div>
            <dt>Servicios en vivo</dt>
            <dd>
              <span className="dot dot--off" aria-hidden="true" />{" "}
              {dataMode.mode === "conectado" && dataMode.configured ? "Configurado sin verificar" : "No conectados"}
            </dd>
          </div>
        </dl>
      </header>

      <section className="ops-stage" aria-label="Mapa">
        <OpsMap cells={cells} features={features} frame={frame} visible={effectiveVisible} selected={selected} onSelect={select} />
        <div className="ops-legend" aria-label="Leyenda">
          {effectiveVisible.has("ranking") ? (
            <>
              <div className="ops-legend__row ops-legend__title">Rango compartido Modelo D (1 = mejor relativo)</div>
              {[1, 2, 3, 4, 5].map((b) => (
                <div className="ops-legend__row" key={b}>
                  <span
                    className="sw sw--band"
                    style={{ background: `rgba(242, 181, 68, ${b === 1 ? 0.65 : b === 2 ? 0.45 : b === 3 ? 0.3 : b === 4 ? 0.18 : 0.08})` }}
                    aria-hidden="true"
                  />{" "}
                  Quintil {b} · rangos compartidos {(b - 1) * 10 + 1}–{Math.min(50, b * 10)}
                </div>
              ))}
              <div className="ops-legend__row small">Las empatadas comparten rango mostrado; la posición ordinal sigue siendo única (1–50).</div>
            </>
          ) : null}
          {effectiveVisible.has("megaevento") ? (
            <div className="ops-legend__row">
              <span className="sw sw--fire" aria-hidden="true" /> Celda con detecciones FIRMS el 03-02-2024
            </div>
          ) : null}
          <div className="ops-legend__row">
            <span className="sw sw--cell" aria-hidden="true" /> Celda SAPI Risk ({cellArea})
          </div>
        </div>
      </section>

      <aside className="ops-panel" aria-label="Panel de control">
        {view === "mapa" || view === "reconstruccion" ? (
          <section className="ops-card">
            <CutSelector instant={instant} onSelect={view === "mapa" ? setMapCut : setReconstructionCut} />
          </section>
        ) : null}
        {view === "mapa" ? (
          <>
            <section className="ops-card">
              <h2>Modelo</h2>
              <label className="ops-field">
                <span>Modelo activo en el mapa</span>
                <select value={modelId} onChange={(e) => setModelId(e.target.value as ModelEntry["id"])} data-testid="model-select">
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre} — {m.estadoLabel}
                    </option>
                  ))}
                </select>
              </label>
              <p className={`ops-state ops-state--${ESTADO_CLASS[model.estado]}`} data-testid="model-state">
                {model.estadoLabel}
              </p>
              <p className="ops-note">{model.detalle}</p>
              {model.id === "modelo-d" && historical ? (
                <dl className="ops-kv" data-testid="ranking-provenance">
                  <dt>Modelo</dt>
                  <dd className="mono">{rankingProvenance.modelVersion ?? "—"}</dd>
                  <dt>Procedencia</dt>
                  <dd className="mono">{rankingProvenance.source}</dd>
                  <dt>Timestamp meteorológico declarado en el ranking</dt>
                  <dd className="mono">{rankingProvenance.observedAt ?? "—"}</dd>
                  <dt>Horizonte</dt>
                  <dd>{rankingProvenance.horizonHours !== null ? `${rankingProvenance.horizonHours} h` : "—"}</dd>
                  <dt>Estado científico</dt>
                  <dd>No informado en el snapshot (no se asume validación)</dd>
                </dl>
              ) : null}
            </section>

            <section className="ops-card">
              <h2>Capas</h2>
              <ul className="ops-layers" data-testid="layer-list">
                {layers.map((l) => (
                  <li key={l.id} className={l.disponible ? "" : "is-disabled"}>
                    <label>
                      <input type="checkbox" checked={l.disponible && visible.has(l.id)} disabled={!l.disponible} onChange={() => toggle(l.id)} data-layer={l.id} />
                      <span>
                        <strong>{l.nombre}</strong>
                        <small>{l.nota}</small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>

            <section className="ops-card" data-testid="cell-panel">
              <h2>Celda</h2>
              <label className="ops-field">
                <span>Ir a celda</span>
                <select value={selected ?? ""} onChange={(e) => e.target.value && select(e.target.value)} data-testid="cell-select">
                  <option value="">— seleccionar —</option>
                  {cells.map((c) => (
                    <option key={c.cell_id} value={c.cell_id}>
                      {c.cell_id} · fila {c.row}, col {c.col}
                    </option>
                  ))}
                </select>
              </label>
              {csel ? (
                <dl className="ops-kv" data-testid="cell-detail">
                  <dt>Celda</dt>
                  <dd className="mono">{csel.cell_id}</dd>
                  <dt>Centroide</dt>
                  <dd className="mono">
                    {fmt(csel.centroid[1], 4)}, {fmt(csel.centroid[0], 4)}
                  </dd>
                  {rsel && model.salidaMapa ? (
                    <>
                      <dt>Posición ordinal (única)</dt>
                      <dd className="mono">{rsel.rank} de 50</dd>
                      <dt>Rango compartido</dt>
                      <dd className="mono">
                        {rsel.display_rank}
                        {rsel.tieSize > 1 ? ` · empate ×${rsel.tieSize} (G${rsel.tieGroup})` : " · sin empate"}
                      </dd>
                      <dt>Score relativo</dt>
                      <dd className="mono">{formatScore(rsel.score)}</dd>
                    </>
                  ) : null}
                  {mega ? <>
                    <dt>Observación legada FIRMS · {LEGACY_DAY} UTC</dt>
                    <dd>{afectadaSel ? "Con detecciones asignadas en el agregado" : "Sin detecciones asignadas en el agregado"}</dd>
                  </> : null}
                </dl>
              ) : (
                <p className="ops-note">Selecciona una celda en el mapa o en la lista.</p>
              )}
            </section>

            <section className="ops-card" data-testid="ops-ranking">
              <h2>Ranking histórico Modelo D · H6</h2>
              {historical ? <>
              <label className="ops-field">
                <span>Buscar celda</span>
                <input
                  type="search"
                  value={opsQuery}
                  onChange={(e) => setOpsQuery(e.target.value)}
                  placeholder="VP-…"
                  data-testid="ops-ranking-search"
                />
              </label>
              <label className="ops-field">
                <span>Empates</span>
                <select value={opsFilter} onChange={(e) => setOpsFilter(e.target.value as RankingFilter)} data-testid="ops-ranking-filter">
                  <option value="todas">Todas</option>
                  <option value="empatadas">Solo empatadas</option>
                  <option value="sin_empate">Sin empate</option>
                </select>
              </label>
              <p className="ops-note" aria-live="polite">
                {rankedVisible.length} de {ranked.length} celdas · ordinal único / rango compartido
              </p>
              <ul className="ops-rank-list">
                {rankedVisible.map((r) => (
                  <li key={r.cell_id}>
                    <button
                      type="button"
                      className={r.cell_id === selected ? "is-selected" : undefined}
                      onClick={() => select(r.cell_id)}
                      data-rank-row={r.cell_id}
                    >
                      <span className="mono">{r.rank}</span>
                      <span className="mono">{r.cell_id}</span>
                      <span>compartido {r.display_rank}</span>
                      <span className="mono">{formatScore(r.score)}</span>
                      <span>{r.tieSize > 1 ? `G${r.tieGroup}×${r.tieSize}` : "—"}</span>
                    </button>
                  </li>
                ))}
                {rankedVisible.length === 0 ? <li className="ops-note">Sin coincidencias (no se inventan filas).</li> : null}
              </ul>
              </> : <p data-testid="ops-ranking-pending">Ranking H6 pendiente para el corte seleccionado.</p>}
            </section>
            {historical ? <DataTag clase={historical.clase} fuente={historical.fuente} sha256={historical.sha256} refId={historical.id} rotulo={historical.rotulo} /> : null}
            <section className="ops-card">
              <h2>Meteorología regional · DMC 330007</h2>
              {station ? <>
                <p className="ops-note">{STATION_NOTE}</p>
                <StationPanel snap={station} />
                <DataTag clase={station.clase} fuente={station.fuente} sha256={station.sha256} refId={station.id} rotulo={station.rotulo} />
              </> : <p className="ops-note">Lectura regional pendiente para el corte seleccionado.</p>}
            </section>
            {dataMode.mode === "conectado" ? (
              <p className="ops-note">Este mapa muestra el snapshot histórico; la evaluación conectada se consulta en el Dashboard y con la sonda de Plataforma.</p>
            ) : null}
          </>
        ) : null}

        {view === "reconstruccion" ? (
          <section className="ops-card" data-testid="reconstruccion">
            <h2>Observación legada FIRMS</h2>
            {!mega ? <p data-testid="ops-observation-pending">Observación pendiente para la fecha seleccionada.</p> : <>
            <p>Agregado del día {mega.valor.fecha} UTC. Las cifras corresponden al día completo.</p>
            <dl className="ops-kv" data-testid="mega-claves">
              <dt>Inicio del evento</dt>
              <dd>No acreditado en este snapshot</dd>
              <dt>Snapshot</dt>
              <dd className="mono">{megaeventoClaves(mega.valor).snapshotFecha} (FIRMS)</dd>
            </dl>
            <div className="ops-kpis">
              <div>
                <strong data-testid="kpi-detecciones">{mega.valor.n_detecciones_firms}</strong>
                <span>detecciones FIRMS</span>
              </div>
              <div>
                <strong data-testid="kpi-celdas">{mega.valor.n_celdas_afectadas}</strong>
                <span>celdas de 50</span>
              </div>
              <div>
                <strong>{mega.valor.n_raw_episodes}</strong>
                <span>episodios crudos</span>
              </div>
            </div>
            <div className="ops-timeline-controls" role="group" aria-label="Instantes acreditados del snapshot">
              {reconstructionTimeline(mega.valor).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-timeline={t.id}
                  aria-pressed={timelineSel === t.id}
                  onClick={() => setTimelineSel(t.id)}
                >
                  <span className="mono">{hhmmUtc(t.momento)}</span> {t.titulo}
                </button>
              ))}
              <button type="button" disabled data-testid="mega-progresion-disabled-ops">
                Progresión hora a hora
              </button>
            </div>
            <p className="ops-note" data-testid="timeline-detail" aria-live="polite">
              {(() => {
                const t = reconstructionTimeline(mega.valor).find((x) => x.id === timelineSel) ?? reconstructionTimeline(mega.valor)[0]!;
                return `${hhmmUtc(t.momento)} — ${t.detalle}`;
              })()}
            </p>
            <p className="ops-note">Sin registros horarios intermedios en el snapshot: los controles sin datos quedan deshabilitados.</p>
            <p className="ops-note">
              {mega.valor.n_positive_rows_ese_dia} de {mega.valor.n_positive_rows_mes_completo} filas positivas del mes caen ese día (
              {fmt(mega.valor.fraccion_del_mes * 100, 1)} %). Progresión hora a hora pendiente del snapshot FIRMS 02–05/02/2024.
            </p>
            <DataTag clase={mega.clase} fuente={mega.fuente} sha256={mega.sha256} refId={mega.id} rotulo={mega.rotulo} />
            </>}
            {rankingAtCut ? (
              <p><Link href="/dashboard/#ranking">Ver ranking histórico H6 del corte en Dashboard</Link></p>
            ) : <p className="ops-note" data-testid="ops-reconstruction-ranking-pending">Ranking H6 pendiente para el corte seleccionado.</p>}
          </section>
        ) : null}

        {view === "modelos" ? (
          <section className="ops-card" data-testid="modelos">
            <h2>Estado de los modelos</h2>
            <ul className="ops-models">
              {models.map((m) => (
                <li key={m.id} data-model={m.id}>
                  <div>
                    <strong>{m.nombre}</strong>
                    <small>{m.familia}</small>
                  </div>
                  <span className={`ops-state ops-state--${ESTADO_CLASS[m.estado]}`}>{m.estadoLabel}</span>
                  <small className="ops-note">{m.detalle}</small>
                  {m.refId ? (
                    <a className="small" href={`/evidencias/#${m.refId}`}>
                      Fuente
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
            <Link href="/laboratorio/">Abrir laboratorio de métricas</Link>
          </section>
        ) : null}

        {view === "datos" ? (
          <section className="ops-card" data-testid="centro-datos">
            <h2>Fuentes y cobertura</h2>
            <ul className="ops-models">
              {sources.map((s) => (
                <li key={s.id} data-source={s.id}>
                  <div>
                    <strong>{s.nombre}</strong>
                  </div>
                  <span className={`ops-state ops-state--${s.estado === "disponible" ? "ok" : s.estado === "pendiente" ? "warn" : "off"}`}>
                    {s.estadoLabel}
                  </span>
                  <dl className="ops-kv">
                    <dt>Cobertura</dt>
                    <dd>{s.cobertura}</dd>
                    <dt>Timestamp</dt>
                    <dd className="mono">{s.timestamp}</dd>
                  </dl>
                  <small className="ops-note">{s.detalle}</small>
                  {s.refId ? (
                    <a className="small" href={`/evidencias/#${s.refId}`}>
                      Fuente en evidencias
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="ops-note">
              Servicios y versiones en la vista Plataforma. <Link href="/evidencias/">Abrir centro de datos y manifiestos</Link>{" "}
              (sha256 por snapshot).
            </p>
          </section>
        ) : null}

        {view === "plataforma" ? (
          <section className="ops-card" data-testid="plataforma">
            <h2>Conexiones de la plataforma</h2>
            <ul className="ops-models">
              {providers.map((p) => (
                <li key={p.id} data-provider={p.id}>
                  <div>
                    <strong>{p.nombre}</strong>
                    <small>{p.rol}</small>
                  </div>
                  <span className={`ops-state ops-state--${p.estado === "activo" ? "ok" : p.estado === "configurado_sin_verificar" ? "warn" : "off"}`}>
                    {p.estado === "activo" ? "Activo" : p.estado === "configurado_sin_verificar" ? "Configurado sin verificar" : "No configurado"}
                  </span>
                  <small className="ops-note">{p.detalle}</small>
                </li>
              ))}
            </ul>
            <p className="ops-note" data-testid="data-mode-detail">
              Modo {dataMode.mode}: {dataMode.detalle}
            </p>
            <p className="ops-note">
              <button
                type="button"
                className="ops-probe-btn"
                onClick={() => void probeBackend()}
                disabled={dataMode.mode !== "conectado" || probing}
                data-testid="ops-probe-btn"
              >
                {probing ? "Comprobando…" : "Comprobar backend (health + ranking)"}
              </button>
            </p>
            {probe ? (
              <p className="ops-note mono" data-testid="ops-probe-result" aria-live="polite">
                {probe}
              </p>
            ) : (
              <p className="ops-note">En modo histórico esta sonda no llama a ningún servicio.</p>
            )}
            <p className="ops-note">
              Versiones de contrato acreditadas: <span className="mono">sapi-ranking-v0</span> · backend v0.1.0 · servicio ML
              v0.1.0 (docs/CONTRATOS-SERVICIOS-REALES.md).
            </p>
            <p className="ops-note">El navegador nunca se conecta a una base de datos ni al servicio ML interno: las lecturas en vivo pasarán por la API del backend.</p>
          </section>
        ) : null}
      </aside>
    </div>
  );
}
