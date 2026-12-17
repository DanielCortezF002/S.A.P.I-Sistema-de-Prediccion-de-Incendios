/**
 * Acceso tipado a los datos congelados (se empaquetan en el build; nada se
 * pide por red). Solo datos que pasaron `npm run check:data`.
 *
 * Los accessors del dashboard/laboratorio tienen la misma forma que
 * apps/dashboard/contracts.ts (Snapshot<RankingContract>, …): el dashboard
 * solo reemplaza el `null` correspondiente en apps/dashboard/sources.ts.
 */
import manifestJson from "../../data/MANIFEST.json";
import ledgerJson from "../../data/ledger.json";
import riskJson from "../../data/snapshots/risk/sapi-risk-cells.json";
import modelDJson from "../../data/snapshots/modelo-d/metadata.json";
import rankingJson from "../../data/snapshots/modelo-d/ranking-t.json";
import stationJson from "../../data/snapshots/meteo/estacion-330007-t.json";
import experimentJson from "../../data/snapshots/laboratorio/experiment-abcd-h6.json";
import lstmJson from "../../data/snapshots/laboratorio/lstm-viabilidad.json";
import xgboostJson from "../../data/snapshots/laboratorio/metrics-xgboost.json";
import megaeventoJson from "../../data/snapshots/laboratorio/megaevento-2024-02-03.json";
import type {
  ExperimentContract,
  ImportedSnapshot,
  Ledger,
  LstmViabilityContract,
  Manifest,
  MegaeventoContract,
  RankingContract,
  RiskCellsContract,
  Snapshot,
  StationContract,
  XgboostMetricsContract,
} from "../schemas/types.ts";

export const manifest = manifestJson as unknown as Manifest;
export const ledger = ledgerJson as unknown as Ledger;
export const riskCells = riskJson as unknown as Snapshot<RiskCellsContract>;
export const modelDMetadata = modelDJson as unknown as Snapshot<{
  model_version: string;
  status: string;
  model_type: string;
  aviso: string;
}>;

/** Pedido 1 · ranking retrospectivo del instante T (decision_t pendiente de Dirección). */
export const rankingT = rankingJson as unknown as ImportedSnapshot<RankingContract>;
/** Pedido 2 · estación 330007 en T (registro ≤ T, momento en UTC; decision_t pendiente de Dirección). */
export const station330007T = stationJson as unknown as ImportedSnapshot<StationContract> & {
  decision_t?: { instante_t: string; estado: "PENDIENTE_CONFIRMACION_DIRECCION" | "CONFIRMADO_DIRECCION" };
};
/** Pedido 3 · experimento ABCD h6 (AVISO literal PRELIMINAR). */
export const experimentAbcdH6 = experimentJson as unknown as ImportedSnapshot<ExperimentContract>;
/** Pedido 4 · viabilidad de datos para LSTM (SAPI-63), pendiente_validacion. */
export const lstmViability = lstmJson as unknown as ImportedSnapshot<LstmViabilityContract>;
/** Pedido 5 · métricas XGBoost: null en el origen, se mantienen null. */
export const xgboostMetrics = xgboostJson as unknown as ImportedSnapshot<XgboostMetricsContract>;
/** Pedido 6 · megaevento del 2024-02-03. */
export const megaevento20240203 = megaeventoJson as unknown as ImportedSnapshot<MegaeventoContract>;

/** Claims VERIFICADO del ledger para un uso dado (la presentación solo muestra estos). */
export function verifiedClaims(uso: "presentacion" | "dashboard" | "laboratorio" | "evidencias") {
  return ledger.claims.filter((c) => c.estado === "VERIFICADO" && (c.uso ?? []).includes(uso));
}
