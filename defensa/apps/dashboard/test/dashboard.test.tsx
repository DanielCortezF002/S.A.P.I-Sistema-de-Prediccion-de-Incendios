import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { manifest, riskCells } from "@shared/data";
import { assign } from "@shared/geo/geo-core";
import { DashboardShell } from "../DashboardShell";
import { LabView } from "../lab/LabView";
import { parseCoord } from "../LocatePoint";
import { PedidosList } from "../PedidosList";
import { pedidoAnchor, SNAPSHOT_REQUESTS } from "../pending";
import { formatScore, rankBand, withTieGroups } from "../ranking";
import { dashboardSources, labSources } from "../sources";
import { experimentFixture, lstmFixture, megaFixture, rankingFixture, stationFixture, xgboostFixture } from "./fixtures";

const cells = riskCells.valor.cells;
const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  if (!m) throw new Error(`sin ${name} en ${tag}`);
  return m[1] as string;
};

/** Secciones [data-visual] del HTML (no anidadas). */
function visuals(html: string): { id: string; html: string }[] {
  const parts = html.split(/(?=<section class="visual[^"]*" data-visual=")/).slice(1);
  return parts.map((p) => ({ id: /data-visual="([^"]+)"/.exec(p)?.[1] ?? "?", html: p.slice(0, p.indexOf("</section>")) }));
}

const pendingDash = renderToStaticMarkup(<DashboardShell sources={{ ranking: null, station: null }} />);
const fullDash = renderToStaticMarkup(<DashboardShell sources={{ ranking: rankingFixture, station: stationFixture }} />);
const pendingLab = renderToStaticMarkup(<LabView sources={{ experiment: null, lstm: null, xgboost: null, megaevento: null }} />);
const fullLab = renderToStaticMarkup(<LabView sources={{ experiment: experimentFixture, lstm: lstmFixture, xgboost: xgboostFixture, megaevento: megaFixture }} />);

describe("coherencia geoespacial en la UI del dashboard", () => {
  it("C1: cada marcador del mapa renderizado cae dentro de su rectángulo (50/50)", () => {
    const rects = [...pendingDash.matchAll(/<rect [^>]*data-cell="[^"]+"[^>]*>/g)].map((m) => m[0]);
    const circles = [...pendingDash.matchAll(/<circle [^>]*data-marker="[^"]+"[^>]*>/g)].map((m) => m[0]);
    expect(rects).toHaveLength(50);
    expect(circles).toHaveLength(50);
    const bad: string[] = [];
    for (const r of rects) {
      const id = attr(r, "data-cell");
      const c = circles.find((x) => attr(x, "data-marker") === id);
      if (!c) {
        bad.push(id);
        continue;
      }
      const [x, y, w, h] = ["x", "y", "width", "height"].map((k) => Number(attr(r, k))) as [number, number, number, number];
      const [cx, cy] = [Number(attr(c, "cx")), Number(attr(c, "cy"))];
      if (!(x < cx && cx < x + w && y < cy && cy < y + h)) bad.push(id);
    }
    expect(bad).toEqual([]);
  });

  it("C2: assign(centroide(VP-i)) == VP-i para las 50 celdas que dibuja la UI", () => {
    const wrong = cells.filter((c) => assign(cells, c.centroid[1], c.centroid[0]) !== c.cell_id);
    expect(wrong).toEqual([]);
  });

  it("C5: 'Ubicar coordenada' en el borde compartido (−33,105; −71,49677) → VP-003", () => {
    const lat = parseCoord("-33,105");
    const lon = parseCoord("-71.49677");
    expect(lat).toBe(-33.105);
    expect(lon).toBe(-71.49677);
    expect(assign(cells, lat as number, lon as number)).toBe("VP-003");
    expect(parseCoord("abc")).toBeNull();
    expect(pendingDash).toContain('data-testid="locate-form"');
  });

  it("C6: encuadre del mapa = unión de polígonos", () => {
    expect(pendingDash).toContain('data-frame="-71.58,-33.14,-71.169,-32.965"');
  });

  it("C8: rótulo de área de celda", () => {
    expect(pendingDash).toContain("≈ 3,8 × 3,9 km (≈ 14,9 km²)");
  });

  it("matriz 10 × 5 con norte arriba: primera fila VP-041..VP-050, última VP-001..VP-010", () => {
    const ids = [...pendingDash.matchAll(/data-matrix-cell="(VP-\d{3})"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(50);
    expect(ids.slice(0, 10)).toEqual(Array.from({ length: 10 }, (_, k) => `VP-0${41 + k}`));
    expect(ids.slice(40)).toEqual(Array.from({ length: 10 }, (_, k) => `VP-${String(1 + k).padStart(3, "0")}`));
  });
});

describe("DataTag en cada elemento visual", () => {
  for (const [name, html] of [
    ["dashboard sin snapshots", pendingDash],
    ["dashboard con fixtures", fullDash],
    ["laboratorio sin snapshots", pendingLab],
    ["laboratorio con fixtures", fullLab],
  ] as const) {
    it(`${name}: todo [data-visual] tiene al menos un DataTag con enlace a la fuente`, () => {
      const vs = visuals(html);
      expect(vs.length).toBeGreaterThanOrEqual(5);
      const sinTag = vs.filter((v) => !/class="data-tag data-tag--/.test(v.html) || !/href="\/evidencias\/#[^"]+"/.test(v.html)).map((v) => v.id);
      expect(sinTag).toEqual([]);
    });
  }
});

describe("pendiente de snapshot (sin datos inventados)", () => {
  it("conecta los seis snapshots trazables", () => {
    const sources = { ...dashboardSources, ...labSources };
    for (const key of Object.keys(SNAPSHOT_REQUESTS) as (keyof typeof SNAPSHOT_REQUESTS)[]) {
      const request = SNAPSHOT_REQUESTS[key];
      const entry = manifest.snapshots.find((snap) => snap.id === request.id);
      const { repo, ruta, sha_origen } = request.fuente;
      expect(sources[key]).toMatchObject({ id: request.id, sha256: request.sha256, fuente: { repo, ruta, sha_origen } });
      expect(entry).toMatchObject({ archivo: request.archivo, sha256: request.sha256, fuente: { repo, ruta, sha_origen } });
    }
  });

  it("dashboard: ranking, matriz y estación pendientes con DataTag pendiente_validacion", () => {
    for (const id of ["ranking", "estacion", "matriz"]) {
      const v = visuals(pendingDash).find((x) => x.id === id);
      expect(v?.html).toContain("Pendiente de snapshot");
      expect(v?.html).toContain('data-clase="pendiente_validacion"');
    }
    expect(pendingDash).toContain("No representa riesgo actual; score relativo, no probabilidad calibrada.");
    expect(pendingDash).toContain("RETROSPECTIVO");
    expect(pendingDash).not.toMatch(/data-rank-row=/);
  });

  it("laboratorio: métricas, LSTM, XGBoost y megaevento pendientes", () => {
    for (const id of ["metricas-fold", "lstm", "xgboost", "megaevento"]) {
      const v = visuals(pendingLab).find((x) => x.id === id);
      expect(v?.html, id).toContain("Pendiente de snapshot");
      expect(v?.html, id).toContain('data-clase="pendiente_validacion"');
    }
    // la fila LSTM existe y está vacía
    expect(pendingLab).toContain('data-model="lstm"');
    expect(pendingLab).toContain("no entrenada");
    expect(pendingLab).not.toMatch(/LSTM[^.]{0,60}\b(entrenada|validada)\b(?<!no entrenada)/);
  });

  it("el pedido pendiente de la estación conserva su ancla y motivo", () => {
    const pedidos = renderToStaticMarkup(<PedidosList />);
    const station = pedidoAnchor(SNAPSHOT_REQUESTS.station);
    expect(pendingDash).toContain(`href="/evidencias/#${station}"`);
    expect(pedidos).toContain(`id="${station}"`);
    expect(pedidos).toContain("selección de Release para septiembre es provisional");
    expect(pedidos.match(/id="pedido-/g)).toHaveLength(2);
  });

  it("el pedido de metrics.json excluye los valores fabricados", () => {
    expect(SNAPSHOT_REQUESTS.xgboost.excluir.join(" ")).toContain("_valores_historicos_fabricados_no_usar");
    expect(SNAPSHOT_REQUESTS.xgboost.campos.join(" ")).not.toContain("_valores");
  });
});

describe("snapshots del relevo", () => {
  it("preserva el orden y los empates del ranking ratificado para las 50 celdas", () => {
    const raw = dashboardSources.ranking!.valor;
    const ranked = withTieGroups(raw.cells);
    expect(raw.forecast_time).toBe("2026-09-01T00:00:00Z");
    expect(raw.weather_timestamp).toBe(raw.forecast_time);
    expect(raw.inputs_fingerprint).toBe("09482d6b3a8b4ab210c32cdddaec352c8eca8be25bbf76592799c1702096c5a3");
    expect(raw.disclaimer).toContain("metodológico");
    expect(raw.disclaimer).not.toContain("Ã");
    expect(ranked.map((r) => r.cell_id).sort()).toEqual(cells.map((c) => c.cell_id).sort());
    expect(ranked.every((r, i) => r.rank === i + 1 && r.tieSize === r.tie_group_size)).toBe(true);
    for (const field of ["age_hours", "freshness", "firms_status", "firms_lag_days"]) {
      expect(raw).not.toHaveProperty(field);
    }
  });

  it("conserva los alcances de los informes y excluye las cifras fabricadas", () => {
    expect(labSources.experiment!.valor.folds).toHaveLength(5);
    expect(labSources.lstm!.valor.conclusion.veredicto).toMatch(/^INVIABLE/);
    expect(JSON.stringify(labSources.lstm!.valor)).not.toMatch(/pr_auc|recall@|roc_auc/i);
    expect(labSources.xgboost!.valor).toMatchObject({ baseline: { recall: null }, xgboost: { recall: null, auc_roc: null } });
    // Release conserva la _nota literal: cita 0.71/0.78/0.83 solo como descargo histórico
    // (mock nunca real). Lo prohibido es el campo fabricado, no su mención en la nota.
    expect(Object.keys(labSources.xgboost!.valor).sort()).toEqual(["_nota", "baseline", "xgboost"]);
    expect(labSources.xgboost!.valor._nota).toMatch(/nunca hubo una corrida real/i);
    expect(labSources.megaevento!.valor).toMatchObject({
      fecha: "2024-02-03", n_detecciones_firms: 355, n_celdas_afectadas: 14, n_raw_episodes: 26,
    });
  });
});

describe("ranking retrospectivo (con fixture sintético)", () => {
  const ranked = withTieGroups(rankingFixture.valor.cells);

  it("grupos de empate por score idéntico, coherentes con tie_group_size", () => {
    for (const r of ranked) expect(r.tieSize).toBe(r.tie_group_size);
    expect(ranked.filter((r) => r.tieGroup === 1).map((r) => r.cell_id)).toEqual(["VP-001", "VP-002", "VP-003"]);
  });

  it("el orden es el rank del servicio aunque la entrada venga desordenada", () => {
    const shuffled = [...rankingFixture.valor.cells].reverse();
    expect(withTieGroups(shuffled).map((r) => r.rank)).toEqual(ranked.map((r) => r.rank));
  });

  it("score con 4 decimales, rango, grupo y rótulos", () => {
    expect(formatScore(0.13129336874795144)).toBe("0,1313");
    expect(fullDash).toContain("0,5000");
    expect(fullDash).toContain("G1 · 3 celdas empatadas");
    expect(fullDash).toContain("RETROSPECTIVO");
    expect(fullDash).toContain("No representa riesgo actual; score relativo, no probabilidad calibrada.");
    expect([...fullDash.matchAll(/data-rank-row=/g)]).toHaveLength(50);
    expect(fullDash).toContain('data-tie-group="1"');
  });

  it("bandas de rango 1..5", () => {
    expect(rankBand(1)).toBe(1);
    expect(rankBand(50)).toBe(5);
    expect(rankBand(25)).toBe(3);
  });

  it("estación: panel regional, nunca por celda", () => {
    expect(fullDash).toContain("Observación regional de una sola estación DMC");
    const celda = visuals(fullDash).find((v) => v.id === "celda");
    expect(celda?.html).not.toMatch(/°C|Humedad/);
  });
});

describe("procedencia del ranking (FULLSTACK-02)", () => {
  it("muestra modo, modelo, procedencia, observación, horizonte y estado científico", () => {
    expect(fullDash).toContain('data-testid="ranking-provenance"');
    expect(fullDash).toContain("Histórico (snapshot)");
    expect(fullDash).toContain("fixture_model");
    expect(fullDash).toContain("fixture/ranking.json");
    expect(fullDash).toContain("2000-01-01T00:00:00Z");
    expect(fullDash).toContain("6 h");
    // El snapshot no informa validación científica: no se asume ninguna.
    expect(fullDash).toContain("No informado en la fuente (no se asume validación)");
  });

  it("sin ranking no hay procedencia inventada", () => {
    expect(pendingDash).not.toContain('data-testid="ranking-provenance"');
  });
});

describe("producto FULLSTACK-03: gráficos, fichas y ranking interactivo", () => {
  it("laboratorio: tres gráficos comparativos y fichas de modelos", () => {
    expect(fullLab).toContain('data-testid="chart-pr_auc"');
    expect(fullLab).toContain('data-testid="chart-roc_auc"');
    expect(fullLab).toContain('data-testid="chart-recall@5"');
    expect(fullLab).toContain('data-testid="model-cards"');
    expect(fullLab).toContain("Resultado técnico preliminar");
    expect(fullLab).toContain("Exploratorio · sin validación científica");
  });

  it("megaevento: distingue inicio no acreditado de snapshot y deshabilita la progresión", () => {
    expect(fullLab).toContain("Inicio del evento");
    expect(fullLab).toContain("No acreditado en este snapshot");
    expect(fullLab).toContain("Snapshot satelital (FIRMS)");
    expect(fullLab).toContain('data-testid="mega-progresion-disabled"');
    expect(fullLab).toContain("disabled");
  });

  it("dashboard: ranking con búsqueda, filtro y posición ordinal ≠ rango compartido", () => {
    expect(fullDash).toContain('data-testid="ranking-search"');
    expect(fullDash).toContain('data-testid="ranking-filter"');
    expect(fullDash).toContain("Posición ordinal");
    expect(fullDash).toContain("Rango compartido");
    expect(fullDash).toContain("50 de 50 celdas");
  });
});

describe("laboratorio (con fixtures sintéticos)", () => {
  it("AVISO literal, línea base de PR-AUC y fold 2022 'no entrenable'", () => {
    expect(fullLab).toContain("<strong>AVISO:</strong> PRELIMINAR — texto de fixture.");
    expect(fullLab).toContain("Línea base PR-AUC (prevalencia)");
    expect(fullLab).toContain('data-testid="fold-no-entrenable-2022"');
    expect(fullLab).not.toContain('data-testid="fold-no-entrenable-2023"');
    expect(fullLab).toContain("0,0066");
  });

  it("LSTM vacía con veredicto; XGBoost 'sin corrida real'; nunca valores fabricados", () => {
    expect(fullLab).toContain("No entrenada</strong> — INVIABLE con datos actuales");
    expect(fullLab).toContain("Sin corrida real");
    for (const v of ["987654", "876543", "765432", "_valores"]) expect(fullLab).not.toContain(v);
  });

  it("megaevento: cifras del snapshot y celdas afectadas resaltadas", () => {
    expect(fullLab).toContain('data-testid="megaevento"');
    expect([...fullLab.matchAll(/class="grid-map__cell[^"]*is-highlight/g)]).toHaveLength(2);
    expect(fullLab).toContain("50,0 %");
  });
});
