import { modelDMetadata, riskCells } from "@shared/data";
import type { Snapshot } from "@shared/schemas/types";
import type { ExperimentContract, ExperimentFold, FoldMetrics, LabSources, LstmViabilityContract, MegaeventoContract, ModelResult, XgboostMetricsContract } from "../contracts";
import { GridMap } from "../GridMap";
import { SNAPSHOT_REQUESTS } from "../pending";
import { fmt, sanitizeXgboost } from "../ranking";
import { labSources } from "../sources";
import { PendingBody, PendingTag, SnapTag, Visual } from "../Visual";
import {
  EVIDENCE_CLASS_LABEL,
  LAB_METRICS,
  LAB_MODELS,
  experimentModelCards,
  experimentSeries,
  type LabMetric,
} from "./metrics";

const BAR_COLORS: Record<string, string> = {
  modelo_A: "#7FD1E0",
  modelo_B: "#F2B544",
  modelo_C: "#6FD598",
  modelo_D: "#FF7A29",
  baseline_azar: "#8FA3B8",
  baseline_historial_crudo_sin_entrenar: "#5B7A8C",
};

/** Gráfico de barras agrupadas por fold. Sin valor ⇒ sin barra (nunca un cero). */
export function MetricChart({ snap, metric }: { snap: Snapshot<ExperimentContract>; metric: LabMetric }) {
  const series = experimentSeries(snap.valor, metric);
  const label = LAB_METRICS.find((m) => m.key === metric)?.label ?? metric;
  const max = Math.max(0, ...series.map((p) => p.value ?? 0));
  const folds = [...new Set(series.map((p) => p.fold))];
  const W = 720;
  const H = 190;
  const padL = 44;
  const padB = 34;
  const plotH = H - padB - 18;
  const groupW = (W - padL - 12) / Math.max(1, folds.length);
  const barW = Math.min(16, groupW / (LAB_MODELS.length + 1));
  return (
    <figure className="lab-chart" data-testid={`chart-${metric}`}>
      <figcaption>
        <strong>{label}</strong> por fold · modelos A–D y baseline azar (eje hasta {max > 0 ? fmt(max, 4) : "—"})
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Gráfico de ${label} por fold según el experimento ABCD`} className="lab-chart__svg">
        <line x1={padL} y1={18 + plotH} x2={W - 8} y2={18 + plotH} stroke="#3A4A5C" />
        {folds.map((fold, fi) => (
          <g key={fold}>
            {LAB_MODELS.map(([key], mi) => {
              const p = series.find((s) => s.fold === fold && s.modelKey === key);
              if (!p || p.value === null || max <= 0) return null;
              const h = (p.value / max) * plotH;
              const x = padL + fi * groupW + 6 + mi * (barW + 2);
              const y = 18 + plotH - h;
              return (
                <rect key={key} x={x} y={y} width={barW} height={h} fill={BAR_COLORS[key] ?? "#7FD1E0"}>
                  <title>{`${p.modelLabel} · fold ${fold} (${p.testBloque}): ${fmt(p.value, 4)}`}</title>
                </rect>
              );
            })}
            <text x={padL + fi * groupW + groupW / 2} y={H - 12} textAnchor="middle" className="lab-chart__axis">
              F{fold}
            </text>
          </g>
        ))}
      </svg>
      <p className="small lab-chart__legend">
        {LAB_MODELS.map(([key, name]) => (
          <span key={key} className="lab-chart__swatch">
            <span className="lab-chart__chip" style={{ background: BAR_COLORS[key] }} aria-hidden="true" /> {name}
          </span>
        ))}
        · Sin barra = sin métrica en ese fold (no entrenable).
      </p>
    </figure>
  );
}

/** Fichas individuales de modelo con su clase de evidencia (técnica/exploratoria/sin corrida). */
export function ModelCards({ snap }: { snap: Snapshot<ExperimentContract> }) {
  const cards = experimentModelCards(snap.valor);
  return (
    <div className="model-cards" data-testid="model-cards">
      {cards.map((c) => (
        <article key={c.id} className="model-card" data-model-card={c.id}>
          <h3>{c.nombre}</h3>
          <p>
            <span className="badge badge--pend">{EVIDENCE_CLASS_LABEL[c.claseEvidencia]}</span>
          </p>
          <p className="small">{c.estado}</p>
          <p className="small">{c.detalle}</p>
          <p className="small mono">
            folds con métrica: {c.foldsConMetrica} / {c.foldsTotales}
          </p>
        </article>
      ))}
    </div>
  );
}

const MODELS: ReadonlyArray<readonly [string, string]> = [
  ["modelo_A", "Modelo A"],
  ["modelo_B", "Modelo B"],
  ["modelo_C", "Modelo C"],
  ["modelo_D", "Modelo D"],
  ["baseline_azar", "Baseline azar"],
  ["baseline_historial_crudo_sin_entrenar", "Baseline historial FIRMS crudo"],
];

const isMetrics = (r: ModelResult | undefined): r is FoldMetrics => !!r && !("error" in r);

/** Un fold es "no entrenable" si ningún modelo A–D pudo entrenarse. */
export function foldNoEntrenable(f: ExperimentFold): boolean {
  return ["modelo_A", "modelo_B", "modelo_C", "modelo_D"].every((k) => {
    const r = f.resultados.fila[k];
    return !!r && "error" in r;
  });
}

function MetricCell({ r }: { r: ModelResult | undefined }) {
  if (!r) return <td>—</td>;
  if ("error" in r) return <td title={r.error}>no entrenable</td>;
  return (
    <td className="mono">
      {fmt(r.pr_auc, 4)} / {fmt(r.roc_auc, 3)} / {fmt(r["recall@5"], 3)}
    </td>
  );
}

export function ExperimentTable({ snap }: { snap: Snapshot<ExperimentContract> }) {
  const folds = snap.valor.folds;
  return (
    <>
      <p className="aviso" data-testid="experiment-aviso">
        <strong>AVISO:</strong> {snap.valor.AVISO}
      </p>
      <p className="small">
        Celdas: PR-AUC / ROC-AUC / recall@5. Línea base de PR-AUC = <em>baseline_prevalencia</em> del mismo fold (con desbalance extremo un ROC-AUC alto
        no basta).
      </p>
      <div className="table-scroll">
        <table className="lab-table" data-testid="experiment-table">
          <thead>
            <tr>
              <th scope="col">Modelo</th>
              {folds.map((f) => (
                <th scope="col" key={f.fold} data-fold={f.test_bloque}>
                  Fold {f.fold} · test {f.test_bloque}
                  <br />
                  <span className="small">
                    positivos train {f.n_positivos_train_filas} · test {f.n_positivos_test_filas}
                  </span>
                  {foldNoEntrenable(f) ? (
                    <>
                      <br />
                      <strong className="badge badge--pend" data-testid={`fold-no-entrenable-${f.test_bloque}`}>
                        no entrenable
                      </strong>
                    </>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="lab-table__baseline">
              <th scope="row">Línea base PR-AUC (prevalencia)</th>
              {folds.map((f) => {
                const b = f.resultados.fila.baseline_prevalencia;
                return (
                  <td className="mono" key={f.fold}>
                    {isMetrics(b) ? fmt(b.pr_auc, 4) : "—"}
                  </td>
                );
              })}
            </tr>
            {MODELS.map(([k, name]) => (
              <tr key={k} data-model={k}>
                <th scope="row">{name}</th>
                {folds.map((f) => (
                  <MetricCell key={f.fold} r={f.resultados.fila[k]} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function LstmRow({ snap }: { snap: Snapshot<LstmViabilityContract> }) {
  const e = snap.valor.estadisticas;
  return (
    <>
      <p data-testid="lstm-veredicto">
        <strong>No entrenada</strong> — {snap.valor.conclusion.veredicto}
      </p>
      <p className="small">
        Solo infraestructura: {e.secuencias_validas_totales} secuencias ({e.shape_3d_secuencias.join(" × ")}), {e.n_folds_walk_forward} folds walk-forward,{" "}
        {e.folds_con_cero_positivos_test} sin positivos en test; {e.positivos_en_secuencias_validas} de {e.n_positivos} positivos en secuencias continuas (
        {e.ratio_desbalance}). {snap.valor.conclusion.aviso}
      </p>
    </>
  );
}

export function XgboostRow({ snap }: { snap: Snapshot<XgboostMetricsContract> }) {
  const v = sanitizeXgboost(snap.valor);
  const sinCorrida = v.xgboost.recall === null && v.xgboost.auc_roc === null;
  return (
    <p data-testid="xgboost-estado">
      {sinCorrida ? (
        <>
          <strong>Sin corrida real</strong> (<code>metrics.json</code>: recall = null, auc_roc = null).
        </>
      ) : (
        <>
          recall {v.xgboost.recall ?? "null"} · auc_roc {v.xgboost.auc_roc ?? "null"}
        </>
      )}
    </p>
  );
}

export function MegaEvento({ snap }: { snap: Snapshot<MegaeventoContract> }) {
  const v = snap.valor;
  const pct = (x: number) => `${fmt(x * 100, 1)} %`;
  return (
    <>
      <p className="small">Observación legada FIRMS · agregado del día {v.fecha} UTC.</p>
      <dl className="mega" data-testid="megaevento">
        <dt>Inicio del evento</dt>
        <dd>No acreditado en este snapshot (no se afirma una fecha de inicio)</dd>
        <dt>Snapshot satelital (FIRMS)</dt>
        <dd className="mono">{v.fecha} · ventana {v.primera_deteccion} → {v.ultima_deteccion}</dd>
        <dt>Detecciones FIRMS</dt>
        <dd className="mono">{v.n_detecciones_firms}</dd>
        <dt>Progresión horaria</dt>
        <dd>
          <button type="button" disabled data-testid="mega-progresion-disabled">
            Recorrido temporal hora a hora
          </button>{" "}
          <span className="small">Sin datos horarios en el snapshot: control deshabilitado.</span>
        </dd>
        <dt>Celdas afectadas</dt>
        <dd className="mono">{v.n_celdas_afectadas}</dd>
        <dt>Episodios crudos</dt>
        <dd className="mono">{v.n_raw_episodes}</dd>
        <dt>Filas positivas ese día</dt>
        <dd className="mono">
          {v.n_positive_rows_ese_dia} de {v.n_positive_rows_mes_completo} del mes ({pct(v.fraccion_del_mes)}) · de {v.n_positive_rows_dataset_completo} del dataset (
          {pct(v.fraccion_del_dataset_completo)})
        </dd>
      </dl>
      <GridMap cells={riskCells.valor.cells} selected={null} highlight={new Set(v.celdas_afectadas)} width={640} label="Celdas afectadas el día del megaevento" testId="mega-map" />
      <p className="small">{v.conclusion}</p>
    </>
  );
}

/** Laboratorio científico (DEF-02 §3), fase 1. Solo lectura de snapshots. */
export function LabView({ sources = labSources }: { sources?: LabSources }) {
  const R = SNAPSHOT_REQUESTS;
  const m = modelDMetadata;
  return (
    <div className="lab">
      <Visual id="modelo-d" title="Modelo D" tags={<SnapTag snap={m} />}>
        <p className="label-strong" data-testid="model-d-label">
          {m.rotulo}
        </p>
        <p className="small">
          <span className="badge badge--retro">◆ RETROSPECTIVO</span> {EVIDENCE_CLASS_LABEL.exploratorio} · ranking relativo,
          no probabilidad calibrada ni salida operacional.
        </p>
        <dl>
          <dt>Versión</dt>
          <dd className="mono">{m.valor.model_version}</dd>
          <dt>Tipo</dt>
          <dd className="mono">{m.valor.model_type}</dd>
          <dt>Estado en metadatos</dt>
          <dd className="mono">{m.valor.status}</dd>
        </dl>
      </Visual>

      <Visual
        id="metricas-fold"
        title="Métricas por fold · experimento ABCD (h = 6 h)"
        tags={sources.experiment ? <SnapTag snap={sources.experiment} /> : <PendingTag req={R.experiment} />}
      >
        {sources.experiment ? (
          <>
            <div className="lab-charts">
              {LAB_METRICS.map((m) => (
                <MetricChart key={m.key} snap={sources.experiment!} metric={m.key} />
              ))}
            </div>
            <ModelCards snap={sources.experiment} />
            <ExperimentTable snap={sources.experiment} />
          </>
        ) : (
          <PendingBody req={R.experiment} />
        )}
      </Visual>

      <Visual id="lstm" title="LSTM" tags={sources.lstm ? <SnapTag snap={sources.lstm} /> : <PendingTag req={R.lstm} />}>
        <table className="lab-table" data-testid="lstm-row">
          <tbody>
            <tr data-model="lstm">
              <th scope="row">LSTM</th>
              <td>— sin métricas: no entrenada —</td>
            </tr>
          </tbody>
        </table>
        {sources.lstm ? <LstmRow snap={sources.lstm} /> : <PendingBody req={R.lstm} />}
      </Visual>

      <Visual id="xgboost" title="XGBoost (recall / AUC)" tags={sources.xgboost ? <SnapTag snap={sources.xgboost} /> : <PendingTag req={R.xgboost} />}>
        {sources.xgboost ? <XgboostRow snap={sources.xgboost} /> : <PendingBody req={R.xgboost} />}
      </Visual>

      <Visual
        id="megaevento"
        title="Caso megaevento 2024-02-03"
        tags={
          sources.megaevento ? (
            <>
              <SnapTag snap={sources.megaevento} />
              <SnapTag snap={riskCells} />
            </>
          ) : (
            <PendingTag req={R.megaevento} />
          )
        }
      >
        {sources.megaevento ? <MegaEvento snap={sources.megaevento} /> : <PendingBody req={R.megaevento} />}
      </Visual>
    </div>
  );
}
