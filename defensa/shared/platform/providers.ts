/**
 * Capa tipada de proveedores de datos (FULLSTACK-02).
 *
 * Modos explícitos (`NEXT_PUBLIC_SAPI_DATA_MODE`), sin activación implícita:
 *  - `historico` (defecto; alias `snapshot`): snapshots congelados del build.
 *    Funciona sin red y es el respaldo de la defensa. Nunca llama a APIs.
 *  - `experimental`: solo fixture sintético (SAPI Spread, pendiente ML-05).
 *    Para ranking devuelve `datos_ausentes`: no hay ranking experimental
 *    acreditado y jamás se presenta un sintético como ranking real.
 *  - `conectado` (alias `api`): SOLO si hay `NEXT_PUBLIC_SAPI_API_BASE_URL`
 *    válida (URL de API propia declarada en build, sin secretos). Habla con
 *    el backend público acreditado (`GET /health`, `GET /api/v1/ranking`),
 *    nunca con el servicio ML ni con una base de datos desde el navegador.
 *
 * Todo resultado lleva `provenance` (modelo, procedencia, instante de
 * observación, horizonte, estado científico) y un `kind` de estado:
 * `loading | ok | datos_desactualizados | datos_ausentes |
 *  servicio_no_disponible | error | no_configurado`.
 * Dato ausente jamás se sustituye por uno inventado.
 *
 * Reglas (OC-DATABASE-01, CONTRATOS-SERVICIOS-REALES §2): PostgreSQL/PostGIS
 * es la autoridad vía backend; Supabase/MongoDB siguen no configurados y
 * fuera de esta capa. `score` es ranking relativo, no probabilidad.
 */
import type { RankingContract } from "../../apps/dashboard/contracts.ts";
import type { Clase, Snapshot } from "../schemas/types.ts";
import type { BackendHealth, MlHealth, RankingResult } from "./contracts.ts";
import { parseApiError, parseBackendHealth, parseMlHealth, parseRankingResult, rankingIsStale, validateCells } from "./validate.ts";

export type { ApiErrorBody, BackendHealth, CellRanking, MlHealth, RankingResult } from "./contracts.ts";
export { parseApiError, parseBackendHealth, parseMlHealth, parseRankingResult, rankingIsStale, validateCells } from "./validate.ts";

// ------------------------------------------------------------ Modo de datos

export type DataMode = "historico" | "experimental" | "conectado";

export interface PublicPlatformEnv {
  NEXT_PUBLIC_SAPI_DATA_MODE?: string | undefined;
  NEXT_PUBLIC_SAPI_API_BASE_URL?: string | undefined;
}

export function readPublicEnv(): PublicPlatformEnv {
  return {
    NEXT_PUBLIC_SAPI_DATA_MODE: process.env.NEXT_PUBLIC_SAPI_DATA_MODE,
    NEXT_PUBLIC_SAPI_API_BASE_URL: process.env.NEXT_PUBLIC_SAPI_API_BASE_URL,
  };
}

export interface ResolvedDataMode {
  mode: DataMode;
  /** Valor crudo pedido (recortado), o null si no se pidió ninguno. */
  requested: string | null;
  /** Base URL normalizada (sin barra final) o null si ausente/inválida. */
  apiBaseUrl: string | null;
  /** true solo cuando el modo puede operar: histórico siempre; conectado solo con URL válida. */
  configured: boolean;
  detalle: string;
}

/** Normaliza una URL pública de API propia. Null si falta, no es http(s) o trae credenciales. */
export function normalizeApiBaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.search || url.hash) return null;
  return url.toString().replace(/\/+$/, "");
}

const MODE_ALIASES: Record<string, DataMode> = {
  historico: "historico",
  histórico: "historico",
  historical: "historico",
  snapshot: "historico",
  experimental: "experimental",
  conectado: "conectado",
  connected: "conectado",
  api: "conectado",
  backend: "conectado",
};

/**
 * Resuelve el modo desde el entorno público. Pura y sin efectos de red.
 * Desconocido o ausente ⇒ `historico` (offline seguro); `conectado` sin
 * URL válida queda `configured: false` y los adaptadores no llaman a nadie.
 */
export function resolveDataMode(env: PublicPlatformEnv = {}): ResolvedDataMode {
  const requested = env.NEXT_PUBLIC_SAPI_DATA_MODE?.trim() ? env.NEXT_PUBLIC_SAPI_DATA_MODE.trim() : null;
  const apiBaseUrl = normalizeApiBaseUrl(env.NEXT_PUBLIC_SAPI_API_BASE_URL);
  const mode: DataMode = requested ? (MODE_ALIASES[requested.toLowerCase()] ?? "historico") : "historico";

  if (requested && !(requested.toLowerCase() in MODE_ALIASES)) {
    return {
      mode,
      requested,
      apiBaseUrl,
      configured: true,
      detalle: `Modo "${requested}" no reconocido: se usa el histórico (snapshot, sin red).`,
    };
  }
  if (mode === "historico") {
    return { mode, requested, apiBaseUrl, configured: true, detalle: "Snapshots versionados del build; sin red." };
  }
  if (mode === "experimental") {
    return {
      mode,
      requested,
      apiBaseUrl,
      configured: true,
      detalle: "Modo experimental: solo fixture sintético; sin ranking real acreditado.",
    };
  }
  return apiBaseUrl
    ? { mode, requested, apiBaseUrl, configured: true, detalle: `Backend declarado en build: ${apiBaseUrl}. Sin verificación hasta consultar.` }
    : { mode, requested, apiBaseUrl: null, configured: false, detalle: "Modo conectado sin URL de API válida: no se llama a ningún servicio." };
}

// --------------------------------------------------------------- Procedencia

/** Identidad completa que la UI muestra junto a todo dato de ranking. */
export interface Provenance {
  mode: DataMode;
  providerId: string;
  /** Texto de procedencia (snapshot + ruta/@sha, o endpoint del backend). */
  source: string;
  clase: Clase | null;
  modelVersion: string | null;
  schemaVersion: string | null;
  forecastTime: string | null;
  /** Instante de la observación meteorológica usada (`weather_timestamp`). */
  weatherTimestamp: string | null;
  /** `weather_timestamp ?? forecast_time`: el instante que se rotula como observado. */
  observedAt: string | null;
  horizonHours: number | null;
  /** `false` = el contrato afirma sin validación científica; `null` = no informado. */
  scientificModelValidation: boolean | null;
  scoreSemantics: string | null;
  inputsFingerprint: string | null;
  stationId: string | null;
  stationName: string | null;
  freshness: string | null;
  ageHours: number | null;
  firmsStatus: string | null;
}

type RankingLike = {
  model_version?: unknown;
  schema_version?: unknown;
  forecast_time?: unknown;
  weather_timestamp?: unknown;
  horizon_hours?: unknown;
  scientific_model_validation?: unknown;
  score_semantics?: unknown;
  inputs_fingerprint?: unknown;
  station_id?: unknown;
  station_name?: unknown;
  freshness?: unknown;
  age_hours?: unknown;
  firms_status?: unknown;
};

function strOrNull(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}
function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Construye la procedencia desde un payload ya validado (o un snapshot histórico). */
export function provenanceFromRanking(
  base: Pick<Provenance, "mode" | "providerId" | "source" | "clase">,
  v: RankingLike,
): Provenance {
  const forecastTime = strOrNull(v.forecast_time);
  const weatherTimestamp = strOrNull(v.weather_timestamp);
  return {
    ...base,
    modelVersion: strOrNull(v.model_version),
    schemaVersion: strOrNull(v.schema_version),
    forecastTime,
    weatherTimestamp,
    observedAt: weatherTimestamp ?? forecastTime,
    horizonHours: numOrNull(v.horizon_hours),
    scientificModelValidation: typeof v.scientific_model_validation === "boolean" ? v.scientific_model_validation : null,
    scoreSemantics: strOrNull(v.score_semantics),
    inputsFingerprint: strOrNull(v.inputs_fingerprint),
    stationId: strOrNull(v.station_id),
    stationName: strOrNull(v.station_name),
    freshness: strOrNull(v.freshness),
    ageHours: numOrNull(v.age_hours),
    firmsStatus: strOrNull(v.firms_status),
  };
}

function emptyProvenance(
  base: Pick<Provenance, "mode" | "providerId" | "source" | "clase">,
): Provenance {
  return provenanceFromRanking(base, {});
}

// ------------------------------------------------------------- Estados result

export type ProviderResultKind =
  | "loading"
  | "ok"
  | "datos_desactualizados"
  | "datos_ausentes"
  | "servicio_no_disponible"
  | "error"
  | "no_configurado";

export type ProviderResult<T> =
  | { kind: "loading"; provenance: Provenance }
  | { kind: "ok"; data: T; provenance: Provenance }
  | { kind: "datos_desactualizados"; data: T; provenance: Provenance }
  | { kind: "datos_ausentes"; provenance: Provenance; errorType: string | null; message: string }
  | { kind: "servicio_no_disponible"; provenance: Provenance; errorType: string | null; httpStatus: number | null; message: string }
  | { kind: "error"; provenance: Provenance; errorType: string | null; httpStatus: number | null; message: string }
  | { kind: "no_configurado"; provenance: Provenance; message: string };

/** Datos que un proveedor de ranking puede entregar sin inventar campos. */
export type RankingData = Omit<RankingResult, "scientific_model_validation" | "schema_version" | "score_semantics"> & {
  // El snapshot histórico declara schema/semántica como texto (p. ej. el del relevo);
  // el remoto siempre trae los literales del contrato, también asignables a esto.
  schema_version: string;
  score_semantics: string;
  scientific_model_validation?: false;
};
export type RankingDataResult = ProviderResult<RankingData>;

/** `health()` tipado: degradado/DOWN viaja como dato, no como excepción. */
export type HealthDataResult =
  | { kind: "ok"; data: BackendHealth | MlHealth; provenance: Provenance }
  | { kind: "servicio_no_disponible"; data?: BackendHealth | MlHealth; provenance: Provenance; errorType: string | null; httpStatus: number | null; message: string }
  | { kind: "error"; provenance: Provenance; errorType: string | null; httpStatus: number | null; message: string }
  | { kind: "no_configurado"; provenance: Provenance; message: string };

export interface RankingProvider {
  id: string;
  mode: DataMode;
  ranking(forecastTime?: string): Promise<RankingDataResult>;
}

export interface HealthProvider {
  health(): Promise<HealthDataResult>;
}

/** Forma mínima de `fetch` que necesitan los adaptadores (inyectable en tests). */
export type Fetcher = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const defaultFetcher: Fetcher = (input, init) => fetch(input, init);

// -------------------------------------------------------- Proveedor histórico

export interface SnapshotRankingProviderOptions {
  /** Snapshot sintético inyectado solo en modo experimental (clase `simulado`). */
  experimental?: boolean;
}

export class SnapshotRankingProvider implements RankingProvider {
  readonly id = "snapshot";
  readonly mode: DataMode;
  private readonly snapshot: Snapshot<RankingContract> | null;
  constructor(
    snapshot: Snapshot<RankingContract> | null,
    options: SnapshotRankingProviderOptions = {},
  ) {
    this.snapshot = snapshot;
    this.mode = options.experimental ? "experimental" : "historico";
  }

  private provenance(): Provenance {
    if (!this.snapshot) {
      return emptyProvenance({ mode: this.mode, providerId: this.id, source: "snapshot (sin snapshot cargado)", clase: null });
    }
    const s = this.snapshot;
    const base = provenanceFromRanking(
      {
        mode: this.mode,
        providerId: this.id,
        source: `snapshot ${s.id} · ${s.fuente.ruta} @ ${s.fuente.sha_origen}`,
        clase: s.clase,
      },
      s.valor as unknown as RankingLike,
    );
    // El snapshot no trae `scientific_model_validation`: no se asume, queda null.
    return { ...base, scientificModelValidation: null };
  }

  async ranking(forecastTime?: string): Promise<RankingDataResult> {
    const provenance = this.provenance();
    if (!this.snapshot) {
      return {
        kind: "datos_ausentes",
        provenance,
        errorType: "data_unavailable",
        message: "No hay snapshot de ranking cargado en este build.",
      };
    }
    if (forecastTime && forecastTime !== this.snapshot.valor.forecast_time) {
      return {
        kind: "datos_ausentes",
        provenance,
        errorType: "prototype_unavailable",
        message: `El snapshot histórico es del ${this.snapshot.valor.forecast_time}; no se presenta como evaluación de ${forecastTime}.`,
      };
    }
    const cellErrors = validateCells(this.snapshot.valor.cells);
    if (cellErrors.length > 0) {
      return {
        kind: "error",
        provenance,
        errorType: "upstream_invalid_response",
        httpStatus: null,
        message: `Snapshot de ranking inválido: ${cellErrors[0]}`,
      };
    }
    const { scientific_model_validation: _ignored, ...rest } = this.snapshot.valor as RankingContract & {
      scientific_model_validation?: false;
    };
    return { kind: "ok", data: rest, provenance };
  }
}

/** Modo experimental sin snapshot sintético inyectado: ausencia honesta. */
export class ExperimentalRankingProvider implements RankingProvider {
  readonly id = "experimental";
  readonly mode: DataMode = "experimental";
  async ranking(_forecastTime?: string): Promise<RankingDataResult> {
    return {
      kind: "datos_ausentes",
      provenance: emptyProvenance({
        mode: "experimental",
        providerId: this.id,
        source: "fixture sintético Spread (pendiente ML-05); sin ranking real",
        clase: "simulado",
      }),
      errorType: "prototype_unavailable",
      message: "Modo experimental: no hay ranking experimental acreditado; el fixture sintético no se muestra como ranking.",
    };
  }
}

// -------------------------------------------------------- Adaptador backend

export interface BackendProviderOptions {
  baseUrl: string | null;
  fetcher?: Fetcher;
  timeoutMs?: number;
}

function mapHttpError(
  httpStatus: number,
  body: unknown,
  provenance: Provenance,
  fallbackMessage: string,
): Extract<RankingDataResult, { kind: "error" | "servicio_no_disponible" | "datos_ausentes" }> {
  const parsed = parseApiError(body);
  const errorType = parsed.ok ? parsed.value.error_type : null;
  const message = parsed.ok ? parsed.value.message : fallbackMessage;
  if (errorType === "prototype_unavailable" || errorType === "data_unavailable") {
    return { kind: "datos_ausentes", provenance, errorType, message };
  }
  if (errorType === "upstream_unavailable" || errorType === "upstream_timeout" || httpStatus === 503 || httpStatus === 504) {
    return {
      kind: "servicio_no_disponible",
      provenance: { ...provenance, modelVersion: provenance.modelVersion },
      errorType: errorType ?? (httpStatus === 504 ? "upstream_timeout" : "upstream_unavailable"),
      httpStatus,
      message,
    };
  }
  return { kind: "error", provenance, errorType, httpStatus, message };
}

async function fetchJson(
  fetcher: Fetcher,
  url: string,
  timeoutMs: number,
): Promise<{ status: number; body: unknown } | { thrown: unknown }> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetcher(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      ...(controller ? { signal: controller.signal } : {}),
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  } catch (thrown) {
    return { thrown };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isAbort(thrown: unknown): boolean {
  return thrown instanceof Error && (thrown.name === "AbortError" || thrown.name === "TimeoutError");
}

/**
 * Adaptador del backend público acreditado (Spring Boot v0):
 * `GET /api/v1/ranking` y `GET /health`. Solo se instancia con URL válida;
 * sin ella devuelve `no_configurado` y jamás llama a la red.
 */
export class BackendRankingProvider implements RankingProvider, HealthProvider {
  readonly id = "backend";
  readonly mode: DataMode = "conectado";
  private readonly baseUrl: string | null;
  private readonly fetcher: Fetcher;
  private readonly timeoutMs: number;

  constructor(options: BackendProviderOptions) {
    this.baseUrl = normalizeApiBaseUrl(options.baseUrl ?? undefined);
    this.fetcher = options.fetcher ?? defaultFetcher;
    this.timeoutMs = options.timeoutMs ?? 8000;
  }

  private provenance(source: string): Provenance {
    return emptyProvenance({ mode: "conectado", providerId: this.id, source, clase: null });
  }

  async ranking(forecastTime?: string): Promise<RankingDataResult> {
    const endpoint = "/api/v1/ranking";
    const provenance = this.provenance(this.baseUrl ? `backend ${this.baseUrl}${endpoint}` : `backend${endpoint} (sin URL)`);
    if (!this.baseUrl) {
      return {
        kind: "no_configurado",
        provenance,
        message: "Modo conectado sin URL de API válida (NEXT_PUBLIC_SAPI_API_BASE_URL): no se activó ningún servicio.",
      };
    }
    const qs = forecastTime ? `?forecast_time=${encodeURIComponent(forecastTime)}` : "";
    const out = await fetchJson(this.fetcher, `${this.baseUrl}${endpoint}${qs}`, this.timeoutMs);
    if ("thrown" in out) {
      return isAbort(out.thrown)
        ? { kind: "servicio_no_disponible", provenance, errorType: "upstream_timeout", httpStatus: 504, message: "El servicio no respondió a tiempo." }
        : { kind: "servicio_no_disponible", provenance, errorType: "upstream_unavailable", httpStatus: 503, message: "Servicio no disponible: no se pudo contactar el backend." };
    }
    if (out.status < 200 || out.status >= 300) {
      return mapHttpError(out.status, out.body, provenance, `HTTP ${out.status} sin cuerpo de error tipado.`);
    }
    const parsed = parseRankingResult(out.body);
    if (!parsed.ok) {
      return {
        kind: "error",
        provenance,
        errorType: "upstream_invalid_response",
        httpStatus: out.status,
        message: `Respuesta fuera del contrato sapi-ranking-v0: ${parsed.errors[0]}`,
      };
    }
    if (forecastTime && (Date.parse(parsed.value.forecast_time) !== Date.parse(forecastTime) ||
      parsed.value.horizon_hours !== 6)) {
      return {
        kind: "error", provenance, errorType: "upstream_invalid_response", httpStatus: out.status,
        message: "La respuesta no corresponde al instante solicitado y al horizonte H6.",
      };
    }
    const withProv = provenanceFromRanking(
      { mode: "conectado", providerId: this.id, source: provenance.source, clase: null },
      parsed.value,
    );
    return rankingIsStale(parsed.value)
      ? { kind: "datos_desactualizados", data: parsed.value, provenance: withProv }
      : { kind: "ok", data: parsed.value, provenance: withProv };
  }

  async health(): Promise<HealthDataResult> {
    const provenance = this.provenance(this.baseUrl ? `backend ${this.baseUrl}/health` : "backend/health (sin URL)");
    if (!this.baseUrl) {
      return { kind: "no_configurado", provenance, message: "Modo conectado sin URL de API válida: health no consultado." };
    }
    const out = await fetchJson(this.fetcher, `${this.baseUrl}/health`, this.timeoutMs);
    if ("thrown" in out) {
      return isAbort(out.thrown)
        ? { kind: "servicio_no_disponible", provenance, errorType: "upstream_timeout", httpStatus: 504, message: "El servicio no respondió a tiempo." }
        : { kind: "servicio_no_disponible", provenance, errorType: "upstream_unavailable", httpStatus: 503, message: "Servicio no disponible: no se pudo contactar el backend." };
    }
    if (out.status < 200 || out.status >= 300) {
      const mapped = mapHttpError(out.status, out.body, provenance, `HTTP ${out.status}.`);
      return mapped.kind === "datos_ausentes"
        ? { kind: "error", provenance, errorType: mapped.errorType, httpStatus: out.status, message: mapped.message }
        : mapped;
    }
    const parsed = parseBackendHealth(out.body);
    if (!parsed.ok) {
      return {
        kind: "error",
        provenance,
        errorType: "upstream_invalid_response",
        httpStatus: out.status,
        message: `Health fuera del contrato: ${parsed.errors[0]}`,
      };
    }
    if (parsed.value.status === "DOWN") {
      return {
        kind: "servicio_no_disponible",
        data: parsed.value,
        provenance,
        errorType: "upstream_unavailable",
        httpStatus: out.status,
        message: "El backend responde DOWN.",
      };
    }
    return { kind: "ok", data: parsed.value, provenance };
  }
}

// ------------------------------------------- Salud del servicio ML (servidor)

/**
 * Cliente de `GET /health` del servicio ML. Uso SOLO servidor/BFF: el
 * contrato acredita al backend como único cliente del ML y el navegador
 * nunca debe llamarlo directamente (ver CONTRATOS-SERVICIOS-REALES §2.1).
 */
export function createMlHealthClient(options: BackendProviderOptions): HealthProvider {
  const baseUrl = normalizeApiBaseUrl(options.baseUrl ?? undefined);
  const fetcher = options.fetcher ?? defaultFetcher;
  const timeoutMs = options.timeoutMs ?? 8000;
  return {
    async health(): Promise<HealthDataResult> {
      const provenance = emptyProvenance({
        mode: "conectado",
        providerId: "ml-service",
        source: baseUrl ? `ml-service ${baseUrl}/health (solo servidor/BFF)` : "ml-service/health (sin URL)",
        clase: null,
      });
      if (!baseUrl) {
        return { kind: "no_configurado", provenance, message: "Sin URL del servicio ML: health no consultado." };
      }
      const out = await fetchJson(fetcher, `${baseUrl}/health`, timeoutMs);
      if ("thrown" in out) {
        return isAbort(out.thrown)
          ? { kind: "servicio_no_disponible", provenance, errorType: "upstream_timeout", httpStatus: 504, message: "El servicio ML no respondió a tiempo." }
          : { kind: "servicio_no_disponible", provenance, errorType: "upstream_unavailable", httpStatus: 503, message: "Servicio ML no disponible." };
      }
      const parsed = parseMlHealth(out.body);
      if (!parsed.ok) {
        return {
          kind: "error",
          provenance,
          errorType: "upstream_invalid_response",
          httpStatus: out.status,
          message: `Health ML fuera del contrato: ${parsed.errors[0]}`,
        };
      }
      const prov: Provenance = { ...provenance, modelVersion: parsed.value.model_version };
      if (parsed.value.status === "degraded" || out.status >= 300) {
        return {
          kind: "servicio_no_disponible",
          data: parsed.value,
          provenance: prov,
          errorType: "prototype_unavailable",
          httpStatus: out.status,
          message: "Servicio ML degradado: no puede puntuar.",
        };
      }
      return { kind: "ok", data: parsed.value, provenance: prov };
    },
  };
}

// ------------------------------------------------------------------- Fábrica

export interface RankingProviderDeps {
  snapshot?: Snapshot<RankingContract> | null;
  experimentalSnapshot?: Snapshot<RankingContract> | null;
  fetcher?: Fetcher;
  timeoutMs?: number;
}

/**
 * Selecciona el proveedor según el modo resuelto. En `historico` y
 * `experimental` jamás se usa el fetcher. En `conectado` sin URL válida
 * devuelve el adaptador backend, que responde `no_configurado` sin red.
 */
export function createRankingProvider(
  env: PublicPlatformEnv = {},
  deps: RankingProviderDeps = {},
): RankingProvider {
  const resolved = resolveDataMode(env);
  if (resolved.mode === "conectado") {
    return new BackendRankingProvider({
      baseUrl: resolved.apiBaseUrl,
      ...(deps.fetcher ? { fetcher: deps.fetcher } : {}),
      ...(deps.timeoutMs !== undefined ? { timeoutMs: deps.timeoutMs } : {}),
    });
  }
  if (resolved.mode === "experimental") {
    const snap = deps.experimentalSnapshot ?? null;
    if (snap && snap.clase === "simulado") {
      return new SnapshotRankingProvider(snap, { experimental: true });
    }
    return new ExperimentalRankingProvider();
  }
  return new SnapshotRankingProvider(deps.snapshot ?? null);
}

// -------------------------------------------------- Inventario de plataforma

export type ProviderId = "snapshot" | "backend" | "fastapi" | "supabase" | "mongodb";
export type ProviderState = "activo" | "no_configurado" | "configurado_sin_verificar";

export interface ProviderInfo {
  id: ProviderId;
  nombre: string;
  rol: string;
  /** Dónde se consulta: nunca "navegador" para una base de datos ni para el ML interno. */
  consultaDesde: "build" | "servidor" | "navegador_via_backend";
  estado: ProviderState;
  detalle: string;
}

/** Estado declarado de cada proveedor a partir del entorno público. Pura, sin red. */
export function platformProviders(env: PublicPlatformEnv = {}): ProviderInfo[] {
  const resolved = resolveDataMode(env);
  const api = resolved.apiBaseUrl;
  const backendConfigured = resolved.mode === "conectado" && api !== null;
  return [
    {
      id: "snapshot",
      nombre: "Snapshots versionados",
      rol: "Datos congelados con fuente y sha256 (data/MANIFEST.json)",
      consultaDesde: "build",
      estado: "activo",
      detalle: "Empaquetados en el build; funcionan sin red (modo histórico).",
    },
    {
      id: "backend",
      nombre: "Backend (Spring Boot)",
      rol: "Fachada pública acreditada: GET /health, GET /api/v1/ranking",
      consultaDesde: "navegador_via_backend",
      estado: backendConfigured ? "configurado_sin_verificar" : "no_configurado",
      detalle: backendConfigured
        ? `URL declarada en build: ${api}. Sin verificación hasta consultar su health.`
        : "Sin modo conectado con URL válida: ningún servicio activado.",
    },
    {
      id: "fastapi",
      nombre: "Servicio ML (FastAPI)",
      rol: "Inferencia interna: GET /health, POST /predict (solo cliente: el backend)",
      consultaDesde: "servidor",
      estado: "no_configurado",
      detalle: "Servicio interno acreditado solo vía backend/BFF; el navegador no lo llama ni hay URL directa configurada.",
    },
    {
      id: "supabase",
      nombre: "Supabase · PostgreSQL/PostGIS",
      rol: "Autoridad de celdas, rankings, predicciones y experimentos",
      consultaDesde: "servidor",
      estado: "no_configurado",
      detalle: "Sin proyecto ni conexión acreditada (OC-DATABASE-01 §1). Se consultará solo desde el backend.",
    },
    {
      id: "mongodb",
      nombre: "MongoDB",
      rol: "Documentos crudos de adquisición (FIRMS, DMC) con id de procedencia",
      consultaDesde: "servidor",
      estado: "no_configurado",
      detalle: "Descartado en ADR-003; revisión pendiente de justificación arquitectónica.",
    },
  ];
}

/**
 * Adapta un `RankingData` del modo conectado a la forma `Snapshot` que
 * consume el dashboard. La procedencia real viaja aparte (`Provenance`);
 * los opcionales ausentes del contrato quedan vacíos en los campos
 * obligatorios de la forma histórica y la UI rotula desde la procedencia.
 * El `sha256` del snapshot adaptado es el `inputs_fingerprint` (identidad
 * de la evaluación), no un hash de archivo.
 */
export function rankingDataToSnapshot(data: RankingData, provenance: Provenance): Snapshot<RankingContract> {
  const valor: RankingContract = {
    schema_version: data.schema_version,
    model_version: data.model_version,
    forecast_time: data.forecast_time,
    inputs_fingerprint: data.inputs_fingerprint,
    score_semantics: data.score_semantics,
    horizon_hours: data.horizon_hours ?? 0,
    disclaimer: data.disclaimer ?? "",
    station_id: data.station_id ?? "",
    station_name: data.station_name ?? "",
    weather_timestamp: data.weather_timestamp ?? "",
    cells: data.cells.map((c) => ({ ...c })),
  };
  return {
    id: "ranking-conectado",
    titulo: `Ranking del backend (forecast_time ${data.forecast_time})`,
    clase: "real",
    fuente: {
      repo: "SAPI backend (Spring Boot)",
      ruta: "GET /api/v1/ranking",
      sha_origen: "no-versionado",
    },
    sha256: data.inputs_fingerprint,
    contrato: data.schema_version,
    rotulo: provenance.freshness ?? "Respuesta del servicio backend",
    valor,
  };
}

/** @deprecated Interfaz previa (sin estados ni procedencia). Usar `RankingProvider`. */
export interface LegacyRankingProvider {
  id: ProviderId;
  ranking(forecastTime?: string): Promise<RankingContract | null>;
}
