import type { RegionalStationSnapshot } from "./contracts";
import { fmt } from "./ranking";

export const STATION_NOTE =
  "Observación regional de una sola estación DMC. El uso de esta lectura por el servicio y su vínculo con el ranking quedan sin acreditar.";

const val = (x: number | null, d: number, unit: string) => (x === null ? "sin dato" : `${fmt(x, d)} ${unit}`);

/** StationPanel (DEF-02 §2.4): panel regional de la estación DMC Rodelillo 330007. */
export function StationPanel({ snap }: { snap: RegionalStationSnapshot }) {
  const v = snap.valor;
  return (
    <div className="station">
      <p className="mono small">
        {v.station_name} ({v.station_id}) · {fmt(v.lat, 5)}, {fmt(v.lon, 5)} · {v.altura_m} m · lectura {v.momento_utc.replace("T", " ").replace("Z", " UTC")}
      </p>
      {snap.decision_t?.estado === "PENDIENTE_CONFIRMACION_DIRECCION" ? (
        <p>Selección provisional para T · pendiente de confirmación de Dirección.</p>
      ) : null}
      <dl className="station__vals">
        <dt>Temperatura</dt>
        <dd className="mono">{val(v.temperatura_c, 1, "°C")}</dd>
        <dt>Humedad relativa</dt>
        <dd className="mono">{val(v.humedad_relativa_pct, 0, "%")}</dd>
        <dt>Viento</dt>
        <dd className="mono">
          {val(v.viento_valor, 1, v.viento_unidad)}
          {v.direccion_viento_deg === null ? "" : ` · ${v.direccion_viento_deg}°`}
        </dd>
      </dl>
    </div>
  );
}
