/**
 * Series y fichas del Laboratorio derivadas SOLO del snapshot ABCD-H6.
 * Sin métricas inventadas: un fold sin entrenamiento es `null` + error,
 * nunca un cero dibujable.
 */
import type { ExperimentContract, ModelResult } from "../contracts.ts";

export const LAB_MODELS = [
  ["modelo_A", "Modelo A"],
  ["modelo_B", "Modelo B"],
  ["modelo_C", "Modelo C"],
  ["modelo_D", "Modelo D"],
  ["baseline_azar", "Baseline azar"],
  ["baseline_historial_crudo_sin_entrenar", "Baseline historial FIRMS crudo"],
] as const;

export type LabModelKey = (typeof LAB_MODELS)[number][0];
export type LabMetric = "pr_auc" | "roc_auc" | "recall@5";
export const LAB_METRICS: ReadonlyArray<{ key: LabMetric; label: string }> = [
  { key: "pr_auc", label: "AP (PR-AUC)" },
  { key: "roc_auc", label: "ROC-AUC" },
  { key: "recall@5", label: "Recall@5" },
];

export interface MetricPoint {
  fold: number;
  testBloque: string;
  modelKey: string;
  modelLabel: string;
  value: number | null;
  error: string | null;
}

function isMetrics(r: ModelResult | undefined): boolean {
  return !!r && !("error" in r);
}

/** Serie por métrica: un punto por fold y modelo (valor o error textual). */
export function experimentSeries(snap: ExperimentContract, metric: LabMetric): MetricPoint[] {
  const out: MetricPoint[] = [];
  for (const fold of snap.folds) {
    for (const [modelKey, modelLabel] of LAB_MODELS) {
      const r = fold.resultados.fila[modelKey] as ModelResult | undefined;
      out.push({
        fold: fold.fold,
        testBloque: fold.test_bloque,
        modelKey,
        modelLabel,
        value: isMetrics(r) ? (r as Extract<ModelResult, { pr_auc: number }>)[metric] : null,
        error: r && "error" in r ? r.error : null,
      });
    }
  }
  return out;
}

export type EvidenceClass = "cientifico" | "tecnico" | "exploratorio" | "sin_corrida";

export const EVIDENCE_CLASS_LABEL: Record<EvidenceClass, string> = {
  cientifico: "Resultado científico",
  tecnico: "Resultado técnico preliminar",
  exploratorio: "Exploratorio · sin validación científica",
  sin_corrida: "Sin corrida real",
};

export interface ModelCardData {
  id: string;
  nombre: string;
  claseEvidencia: EvidenceClass;
  estado: string;
  detalle: string;
  /** Folds con métrica numérica según el snapshot (0 si no entrenable). */
  foldsConMetrica: number;
  foldsTotales: number;
}

/** Ficha por modelo del experimento ABCD: conteos derivados, sin cifras nuevas. */
export function experimentModelCards(snap: ExperimentContract): ModelCardData[] {
  return LAB_MODELS.map(([key, nombre]) => {
    const conMetrica = snap.folds.filter((f) => {
      const r = f.resultados.fila[key] as ModelResult | undefined;
      return isMetrics(r);
    }).length;
    const base = key.startsWith("baseline");
    return {
      id: key,
      nombre,
      claseEvidencia: "tecnico" as EvidenceClass,
      estado:
        conMetrica === 0
          ? "Sin métrica en ningún fold (no entrenable donde corresponde)"
          : `Con métrica en ${conMetrica} de ${snap.folds.length} folds`,
      detalle: base
        ? "Línea base de comparación del mismo experimento; no es un modelo predictivo validado."
        : "Comparación walk-forward preliminar (h = 6 h); no presentar como resultado científico.",
      foldsConMetrica: conMetrica,
      foldsTotales: snap.folds.length,
    };
  });
}
