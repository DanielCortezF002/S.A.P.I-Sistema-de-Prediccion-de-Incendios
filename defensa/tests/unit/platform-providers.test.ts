/**
 * FULLSTACK-02: capa tipada de proveedores.
 *
 * - Histórico: el snapshot real de ranking-t se entrega con procedencia.
 * - Experimental: ausencia honesta, sin fetch y sin datos sintéticos.
 * - Conectado: adaptadores backend/ML con fetch inyectado (sin red real);
 *   payloads fuera de contrato ⇒ error, nunca celdas inventadas.
 */
import { describe, expect, it, vi } from "vitest";
import { rankingT } from "../../shared/data/index.ts";
import type { RankingResult } from "../../shared/platform/contracts.ts";
import {
  BackendRankingProvider,
  createMlHealthClient,
  createRankingProvider,
  normalizeApiBaseUrl,
  platformProviders,
  resolveDataMode,
  type Fetcher,
} from "../../shared/platform/providers.ts";
import {
  parseApiError,
  parseBackendHealth,
  parseMlHealth,
  parseRankingResult,
} from "../../shared/platform/validate.ts";

const FP = "a".repeat(64);

function validRanking(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const cells = Array.from({ length: 50 }, (_, k) => {
    const i = k + 1;
    return {
      cell_id: `VP-${String(i).padStart(3, "0")}`,
      score: Number((1 - i * 0.01).toFixed(4)),
      rank: i,
      display_rank: i,
      tie_group_size: 1,
    };
  });
  return {
    schema_version: "sapi-ranking-v0",
    model_version: "prototype_model_d_v1",
    forecast_time: "2026-10-01T18:00:00-03:00",
    inputs_fingerprint: FP,
    score_semantics: "relative_rank",
    scientific_model_validation: false,
    horizon_hours: 6,
    weather_timestamp: "2026-10-01T17:00:00-03:00",
    station_id: "330007",
    station_name: "Rodelillo",
    cells,
    ...overrides,
  };
}

function fetcherReturning(status: number, body: unknown, calls?: string[]): Fetcher {
  return async (input) => {
    calls?.push(input);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
}

describe("resolveDataMode: separación explícita de modos", () => {
  it("sin configuración ⇒ histórico (offline seguro)", () => {
    const r = resolveDataMode({});
    expect(r.mode).toBe("historico");
    expect(r.configured).toBe(true);
  });

  it("alias snapshot/histórico ⇒ histórico y jamás activa red", () => {
    for (const v of ["snapshot", "historico", "histórico", "HISTORICAL"]) {
      expect(resolveDataMode({ NEXT_PUBLIC_SAPI_DATA_MODE: v }).mode).toBe("historico");
    }
  });

  it("experimental se resuelve explícitamente", () => {
    const r = resolveDataMode({ NEXT_PUBLIC_SAPI_DATA_MODE: "experimental" });
    expect(r.mode).toBe("experimental");
    expect(r.detalle).toContain("sin ranking real");
  });

  it("conectado sin URL válida ⇒ no configurado (no se activa nada)", () => {
    for (const env of [
      { NEXT_PUBLIC_SAPI_DATA_MODE: "api" },
      { NEXT_PUBLIC_SAPI_DATA_MODE: "conectado", NEXT_PUBLIC_SAPI_API_BASE_URL: "no-es-url" },
      { NEXT_PUBLIC_SAPI_DATA_MODE: "conectado", NEXT_PUBLIC_SAPI_API_BASE_URL: "https://user:pass@api.example.org" },
      { NEXT_PUBLIC_SAPI_DATA_MODE: "conectado", NEXT_PUBLIC_SAPI_API_BASE_URL: "ftp://api.example.org" },
    ]) {
      const r = resolveDataMode(env);
      expect(r.mode).toBe("conectado");
      expect(r.configured).toBe(false);
      expect(r.apiBaseUrl).toBeNull();
    }
  });

  it("conectado con URL válida ⇒ configurado sin verificar, barra final recortada", () => {
    const r = resolveDataMode({
      NEXT_PUBLIC_SAPI_DATA_MODE: "api",
      NEXT_PUBLIC_SAPI_API_BASE_URL: "https://api.example.org/base/",
    });
    expect(r).toMatchObject({ mode: "conectado", configured: true, apiBaseUrl: "https://api.example.org/base" });
  });

  it("valor desconocido ⇒ histórico, sin inventar", () => {
    const r = resolveDataMode({ NEXT_PUBLIC_SAPI_DATA_MODE: "magico" });
    expect(r.mode).toBe("historico");
    expect(r.detalle).toContain("no reconocido");
  });

  it("normalizeApiBaseUrl rechaza credenciales, query y protocolos no http(s)", () => {
    expect(normalizeApiBaseUrl("http://localhost:8080/")).toBe("http://localhost:8080");
    expect(normalizeApiBaseUrl(undefined)).toBeNull();
    expect(normalizeApiBaseUrl("https://api.example.org?x=1")).toBeNull();
    expect(normalizeApiBaseUrl("//api.example.org")).toBeNull();
  });
});

describe("parseRankingResult: contrato sapi-ranking-v0", () => {
  it("acepta un payload válido y conserva identidad, horizonte y observación", () => {
    const r = parseRankingResult(validRanking());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.model_version).toBe("prototype_model_d_v1");
      expect(r.value.horizon_hours).toBe(6);
      expect(r.value.weather_timestamp).toBe("2026-10-01T17:00:00-03:00");
      expect(r.value.scientific_model_validation).toBe(false);
      expect(r.value.cells).toHaveLength(50);
    }
  });

  it("ignora campos desconocidos sin copiarlos a la salida", () => {
    const r = parseRankingResult(validRanking({ campo_nuevo: 123 }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).not.toHaveProperty("campo_nuevo");
  });

  it("rechaza 49 celdas, fingerprints inválidos y validación científica distinta de false", () => {
    expect(parseRankingResult(validRanking({ cells: (validRanking().cells as unknown[]).slice(0, 49) })).ok).toBe(false);
    expect(parseRankingResult(validRanking({ inputs_fingerprint: "xyz" })).ok).toBe(false);
    expect(parseRankingResult(validRanking({ scientific_model_validation: true })).ok).toBe(false);
    expect(parseRankingResult(validRanking({ schema_version: "sapi-ranking-v9" })).ok).toBe(false);
    expect(parseRankingResult(validRanking({ score_semantics: "probability" })).ok).toBe(false);
  });

  it("rechaza ranks duplicados, scores crecientes y display/tie incorrectos", () => {
    const cells = validRanking().cells as Record<string, unknown>[];
    const dupRank = cells.map((c, i) => (i === 1 ? { ...c, rank: 1 } : c));
    expect(parseRankingResult(validRanking({ cells: dupRank })).ok).toBe(false);

    const growing = cells.map((c, i) => (i === 10 ? { ...c, score: 0.999 } : c));
    expect(parseRankingResult(validRanking({ cells: growing })).ok).toBe(false);

    const badDisplay = cells.map((c, i) => (i === 0 ? { ...c, display_rank: 7 } : c));
    expect(parseRankingResult(validRanking({ cells: badDisplay })).ok).toBe(false);
  });

  it("acepta empates reales con display_rank (min) y tie_group_size coherentes", () => {
    const base = validRanking().cells as Record<string, unknown>[];
    const tied = base.map((c, i) => {
      if (i === 2 || i === 3) return { ...c, score: 0.5, display_rank: 3, tie_group_size: 2 };
      if (i < 2) return { ...c, score: i === 0 ? 0.9 : 0.8 };
      // El resto queda por debajo de 0.5 y descendente: se recalcula display por desplazamiento.
      const rank = i + 1;
      return { ...c, score: Number((0.49 - (i - 4) * 0.001).toFixed(4)), display_rank: rank >= 5 ? rank : rank };
    });
    const r = parseRankingResult(validRanking({ cells: tied }));
    // ranks 5..50 (índices 4..49) tienen display_rank = rank porque solo 4 scores son mayores.
    expect(r.ok).toBe(true);
  });

  it("rechaza opcionales fuera de contrato (freshness, firms, horizon)", () => {
    expect(parseRankingResult(validRanking({ freshness: "AYer" })).ok).toBe(false);
    expect(parseRankingResult(validRanking({ horizon_hours: 0 })).ok).toBe(false);
    expect(parseRankingResult(validRanking({ firms_coverage_end: "2026-02-30" })).ok).toBe(false);
    expect(parseRankingResult(validRanking({ forecast_time: "2026-10-01 18:00" })).ok).toBe(false);
  });
});

describe("health y errores tipados", () => {
  it("ML: ok con versión, degraded con null, inválidos rechazados", () => {
    expect(parseMlHealth({ status: "ok", model_version: "prototype_model_d_v1" })).toMatchObject({ ok: true });
    expect(parseMlHealth({ status: "degraded", model_version: null })).toMatchObject({ ok: true });
    expect(parseMlHealth({ status: "ok", model_version: null }).ok).toBe(false);
    expect(parseMlHealth({ status: "UP" }).ok).toBe(false);
    expect(parseMlHealth(null).ok).toBe(false);
  });

  it("backend: solo UP/DOWN", () => {
    expect(parseBackendHealth({ status: "UP" })).toMatchObject({ ok: true });
    expect(parseBackendHealth({ status: "DOWN" })).toMatchObject({ ok: true });
    expect(parseBackendHealth({ status: "ok" }).ok).toBe(false);
  });

  it("error tipado: exige status/error_type/message", () => {
    expect(parseApiError({ status: "error", error_type: "upstream_timeout", message: "tarde" })).toMatchObject({ ok: true });
    expect(parseApiError({ error_type: "x" }).ok).toBe(false);
    expect(parseApiError("boom").ok).toBe(false);
  });
});

describe("proveedor histórico (snapshot real, sin red)", () => {
  it("entrega el ranking-t con procedencia completa y sin asumir validación científica", async () => {
    const provider = createRankingProvider({}, { snapshot: rankingT });
    expect(provider.mode).toBe("historico");
    const res = await provider.ranking();
    expect(res.kind).toBe("ok");
    if (res.kind === "ok") {
      expect(res.data.cells).toHaveLength(50);
      expect(res.data.inputs_fingerprint).toBe(rankingT.valor.inputs_fingerprint);
      expect(res.provenance.modelVersion).toBe("prototype_model_d_v1");
      expect(res.provenance.observedAt).toBe(rankingT.valor.weather_timestamp);
      expect(res.provenance.horizonHours).toBe(6);
      expect(res.provenance.scientificModelValidation).toBeNull();
      expect(res.provenance.source).toContain("ranking-response-01.json");
      expect(res.provenance.mode).toBe("historico");
    }
  });

  it("otro forecast_time ⇒ datos_ausentes (no se disfraza de evaluación pedida)", async () => {
    const provider = createRankingProvider({}, { snapshot: rankingT });
    const res = await provider.ranking("2030-01-01T00:00:00Z");
    expect(res.kind).toBe("datos_ausentes");
    expect(res).not.toHaveProperty("data");
  });

  it("sin snapshot ⇒ datos_ausentes, y el fetcher jamás se llama en modo histórico", async () => {
    const fetcher = vi.fn<Fetcher>(async () => { throw new Error("no debe llamar"); });
    const provider = createRankingProvider({ NEXT_PUBLIC_SAPI_DATA_MODE: "snapshot" }, { fetcher });
    const res = await provider.ranking();
    expect(res.kind).toBe("datos_ausentes");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("modo experimental: ausencia honesta", () => {
  it("sin snapshot sintético ⇒ datos_ausentes y ningún fetch", async () => {
    const fetcher = vi.fn<Fetcher>(async () => { throw new Error("no debe llamar"); });
    const provider = createRankingProvider(
      { NEXT_PUBLIC_SAPI_DATA_MODE: "experimental", NEXT_PUBLIC_SAPI_API_BASE_URL: "https://api.example.org" },
      { snapshot: rankingT, fetcher },
    );
    expect(provider.mode).toBe("experimental");
    const res = await provider.ranking();
    expect(res.kind).toBe("datos_ausentes");
    expect(res.provenance.mode).toBe("experimental");
    expect(res.provenance.clase).toBe("simulado");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("adaptador backend conectado (fetch inyectado, sin red)", () => {
  const base = "https://api.example.org";

  it("sin URL ⇒ no_configurado y cero llamadas", async () => {
    const fetcher = vi.fn<Fetcher>(async () => { throw new Error("no debe llamar"); });
    const provider = new BackendRankingProvider({ baseUrl: null, fetcher });
    expect((await provider.ranking()).kind).toBe("no_configurado");
    expect((await provider.health()).kind).toBe("no_configurado");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("200 válido ⇒ ok con procedencia conectada; URL y forecast_time correctos", async () => {
    const calls: string[] = [];
    const provider = new BackendRankingProvider({ baseUrl: `${base}/`, fetcher: fetcherReturning(200, validRanking(), calls) });
    const res = await provider.ranking("2026-10-01T18:00:00-03:00");
    expect(calls).toEqual([`${base}/api/v1/ranking?forecast_time=2026-10-01T18%3A00%3A00-03%3A00`]);
    expect(res.kind).toBe("ok");
    if (res.kind === "ok") {
      expect(res.data.scientific_model_validation).toBe(false);
      expect(res.provenance).toMatchObject({
        mode: "conectado",
        providerId: "backend",
        modelVersion: "prototype_model_d_v1",
        observedAt: "2026-10-01T17:00:00-03:00",
        horizonHours: 6,
        scientificModelValidation: false,
        stationId: "330007",
      });
    }
  });

  it("freshness histórica del servicio ⇒ datos_desactualizados con los datos, rotulados", async () => {
    const provider = new BackendRankingProvider({
      baseUrl: base,
      fetcher: fetcherReturning(200, validRanking({ freshness: "DATOS HISTÓRICOS / DESACTUALIZADOS", age_hours: 72 })),
    });
    const res = await provider.ranking();
    expect(res.kind).toBe("datos_desactualizados");
    if (res.kind === "datos_desactualizados") {
      expect(res.data.cells).toHaveLength(50);
      expect(res.provenance.freshness).toContain("DESACTUALIZADOS");
      expect(res.provenance.ageHours).toBe(72);
    }
  });

  it("503 prototype_unavailable ⇒ datos_ausentes; 503 upstream_unavailable y 504 ⇒ servicio_no_disponible", async () => {
    const mk = (error_type: string, status = 503) =>
      new BackendRankingProvider({
        baseUrl: base,
        fetcher: fetcherReturning(status, { status: "error", error_type, message: "detalle del servicio" }),
      });
    const absent = await mk("prototype_unavailable").ranking();
    expect(absent.kind).toBe("datos_ausentes");
    if (absent.kind === "datos_ausentes") expect(absent.errorType).toBe("prototype_unavailable");

    const down = await mk("upstream_unavailable").ranking();
    expect(down.kind).toBe("servicio_no_disponible");
    if (down.kind === "servicio_no_disponible") expect(down.httpStatus).toBe(503);

    const timeout = await mk("upstream_timeout", 504).ranking();
    expect(timeout.kind).toBe("servicio_no_disponible");
    if (timeout.kind === "servicio_no_disponible") expect(timeout.errorType).toBe("upstream_timeout");
  });

  it("422 invalid_request y 500 ⇒ error tipado; sin cuerpo tipado se rotula el HTTP", async () => {
    const p422 = new BackendRankingProvider({
      baseUrl: base,
      fetcher: fetcherReturning(422, { status: "error", error_type: "invalid_request", message: "forecast_time inválido" }),
    });
    const r422 = await p422.ranking("ayer");
    expect(r422.kind).toBe("error");
    if (r422.kind === "error") expect(r422.errorType).toBe("invalid_request");

    const p418 = new BackendRankingProvider({ baseUrl: base, fetcher: fetcherReturning(418, "texto plano") });
    const r418 = await p418.ranking();
    expect(r418.kind).toBe("error");
    if (r418.kind === "error") expect(r418.httpStatus).toBe(418);
  });

  it("200 fuera de contrato ⇒ error upstream_invalid_response y ningún dato", async () => {
    const provider = new BackendRankingProvider({
      baseUrl: base,
      fetcher: fetcherReturning(200, validRanking({ inputs_fingerprint: "corto" })),
    });
    const res = await provider.ranking();
    expect(res.kind).toBe("error");
    expect(res).not.toHaveProperty("data");
    if (res.kind === "error") expect(res.errorType).toBe("upstream_invalid_response");
  });

  it("falla de red ⇒ servicio_no_disponible; abort ⇒ upstream_timeout", async () => {
    const net = new BackendRankingProvider({
      baseUrl: base,
      fetcher: async () => { throw new TypeError("fetch failed"); },
    });
    const rNet = await net.ranking();
    expect(rNet.kind).toBe("servicio_no_disponible");

    const abort = new BackendRankingProvider({
      baseUrl: base,
      fetcher: async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; },
    });
    const rAbort = await abort.ranking();
    expect(rAbort.kind).toBe("servicio_no_disponible");
    if (rAbort.kind === "servicio_no_disponible") expect(rAbort.errorType).toBe("upstream_timeout");
  });

  it("health: UP ⇒ ok; DOWN ⇒ servicio_no_disponible con dato; payload raro ⇒ error", async () => {
    const up = new BackendRankingProvider({ baseUrl: base, fetcher: fetcherReturning(200, { status: "UP" }) });
    const rUp = await up.health();
    expect(rUp.kind).toBe("ok");
    if (rUp.kind === "ok") expect(rUp.data).toEqual({ status: "UP" });

    const down = new BackendRankingProvider({ baseUrl: base, fetcher: fetcherReturning(200, { status: "DOWN" }) });
    const rDown = await down.health();
    expect(rDown.kind).toBe("servicio_no_disponible");
    if (rDown.kind === "servicio_no_disponible") expect(rDown.data).toEqual({ status: "DOWN" });

    const weird = new BackendRankingProvider({ baseUrl: base, fetcher: fetcherReturning(200, { status: "ok" }) });
    expect((await weird.health()).kind).toBe("error");
  });
});

describe("health del servicio ML (solo servidor/BFF)", () => {
  it("200 ok ⇒ ok con model_version en procedencia", async () => {
    const client = createMlHealthClient({
      baseUrl: "http://localhost:8000",
      fetcher: fetcherReturning(200, { status: "ok", model_version: "prototype_model_d_v1" }),
    });
    const res = await client.health();
    expect(res.kind).toBe("ok");
    if (res.kind === "ok") expect(res.provenance.modelVersion).toBe("prototype_model_d_v1");
  });

  it("503 degraded con model_version null ⇒ servicio_no_disponible con dato, sin inventar versión", async () => {
    const client = createMlHealthClient({
      baseUrl: "http://localhost:8000",
      fetcher: fetcherReturning(503, { status: "degraded", model_version: null }),
    });
    const res = await client.health();
    expect(res.kind).toBe("servicio_no_disponible");
    if (res.kind === "servicio_no_disponible") {
      expect(res.data).toEqual({ status: "degraded", model_version: null });
      expect(res.provenance.modelVersion).toBeNull();
    }
  });

  it("sin URL ⇒ no_configurado y sin llamada", async () => {
    const fetcher = vi.fn<Fetcher>(async () => { throw new Error("no debe llamar"); });
    const client = createMlHealthClient({ baseUrl: null, fetcher });
    expect((await client.health()).kind).toBe("no_configurado");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("fábrica e inventario", () => {
  it("createRankingProvider conecta solo en modo conectado con URL", async () => {
    const calls: string[] = [];
    const provider = createRankingProvider(
      { NEXT_PUBLIC_SAPI_DATA_MODE: "api", NEXT_PUBLIC_SAPI_API_BASE_URL: "https://api.example.org/" },
      { snapshot: rankingT, fetcher: fetcherReturning(200, validRanking(), calls) },
    );
    expect(provider.mode).toBe("conectado");
    expect(provider.id).toBe("backend");
    expect((await provider.ranking()).kind).toBe("ok");
    expect(calls).toHaveLength(1);
  });

  it("platformProviders: snapshot activo; backend/ML/dbs no configurados por defecto", () => {
    const list = platformProviders({});
    const byId = new Map(list.map((p) => [p.id, p]));
    expect(byId.get("snapshot")?.estado).toBe("activo");
    expect(byId.get("backend")?.estado).toBe("no_configurado");
    expect(byId.get("fastapi")?.estado).toBe("no_configurado");
    expect(byId.get("supabase")?.estado).toBe("no_configurado");
    expect(byId.get("mongodb")?.estado).toBe("no_configurado");
  });

  it("platformProviders conectado: backend configurado_sin_verificar; ML sigue interno/no configurado", () => {
    const list = platformProviders({
      NEXT_PUBLIC_SAPI_DATA_MODE: "conectado",
      NEXT_PUBLIC_SAPI_API_BASE_URL: "https://api.example.org",
    });
    const byId = new Map(list.map((p) => [p.id, p]));
    expect(byId.get("backend")?.estado).toBe("configurado_sin_verificar");
    expect(byId.get("backend")?.consultaDesde).toBe("navegador_via_backend");
    expect(byId.get("fastapi")?.estado).toBe("no_configurado");
  });
});

// Tipo importado solo para documentar el contrato en el test de 200 válido.
export type { RankingResult };
