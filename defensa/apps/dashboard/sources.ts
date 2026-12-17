/**
 * Fuentes de datos del dashboard y del laboratorio.
 *
 * Solo se conectan snapshots que existen en data/snapshots/ y pasaron
 * check:data (vía @shared/data). Los que aún no existen quedan en `null` y la
 * UI los muestra "pendiente de snapshot" (ver pending.ts). NUNCA se rellenan
 * a mano.
 *
 * Para conectar uno cuando Release lo entregue: exponerlo en @shared/data y
 * reemplazar el `null` correspondiente.
 */
import { experimentAbcdH6, lstmViability, megaevento20240203, rankingT, station330007T, xgboostMetrics } from "@shared/data";
import type { DashboardSources, LabSources } from "./contracts";

export const dashboardSources: DashboardSources = {
  ranking: rankingT,
  station: station330007T,
};

export const labSources: LabSources = {
  experiment: experimentAbcdH6,
  lstm: lstmViability,
  xgboost: xgboostMetrics,
  megaevento: megaevento20240203,
};
