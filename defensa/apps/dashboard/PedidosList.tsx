import { pedidoAnchor, SNAPSHOT_REQUESTS } from "./pending";
import { dashboardSources, labSources } from "./sources";

const connected: Record<string, boolean> = {
  ranking: dashboardSources.ranking !== null,
  station: dashboardSources.station !== null,
  experiment: labSources.experiment !== null,
  lstm: labSources.lstm !== null,
  xgboost: labSources.xgboost !== null,
  megaevento: labSources.megaevento !== null,
};

/** Lista de pedidos de snapshot (destino de los DataTag "pendiente de snapshot"). */
export function PedidosList() {
  const pend = Object.entries(SNAPSHOT_REQUESTS).filter(([k]) => !connected[k] || k === "ranking" || k === "station");
  return (
    <ul className="evidence-list" data-testid="pedidos-list">
      {pend.map(([k, r]) => (
        <li key={k} id={pedidoAnchor(r)}>
          <strong>{r.titulo}</strong> · <span className="badge badge--pend">
            {connected[k] ? "◌ cobertura limitada al corte versionado" : "◌ pendiente de snapshot"}
          </span>
          <br />
          {"motivoPendiente" in r ? <p className="small">{r.motivoPendiente}</p> : null}
          Origen: <code>{r.fuente.ruta}</code> @ <span className="mono">{r.fuente.sha_origen.slice(0, 7)}</span> · sha256{" "}
          <span className="mono small">{r.sha256}</span>
          <br />
          Destino propuesto: <code>{r.archivo}</code> (id <code>{r.id}</code>, clase {r.clase})
          <br />
          Campos: <span className="small">{r.campos.join("; ")}</span>
          {"excluir" in r && r.excluir ? (
            <>
              <br />
              No importar: <span className="small">{r.excluir.join("; ")}</span>
            </>
          ) : null}
          <br />
          <span className="small">Uso: {r.usadoEn}</span>
        </li>
      ))}
    </ul>
  );
}
